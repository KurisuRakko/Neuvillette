/**
 * scramjetTransport — 代理传输层入口。
 *
 * BareSessionTransport 实现 ProxyTransport 接口，负责：
 *   1. HTTP 请求通过 Bare 服务器代理到目标站点
 *   2. WebSocket 连接通过 Bare 服务器升级
 *   3. 响应头清理 + 兼容性警告生成
 *
 * 请求头处理和错误响应生成已拆分到 transportHeaders.ts / transportError.ts。
 */
import type BareClient from "@mercuryworkshop/bare-as-module3";
import type {
  ProxyTransport,
  RawHeaders,
  TransferrableResponse,
  WebSocketDataType,
} from "@mercuryworkshop/proxy-transports";
import { fetchTransportToken } from "./api";
import {
  type CompatibilityIssue,
  classifyResponseStatus,
} from "./compatibility";
import { createTransportErrorResponse } from "./transportError";
import {
  readFirstRawHeader,
  sanitizeProxyResponseHeaders,
  toBareHeaders,
  toRawHeaders,
  withBrowserCompatibilityHeaders,
} from "./transportHeaders";
import { getWafCookieStore } from "./wafCookieStore";
import { isMediaResourceUrl } from "./mediaResource";
import { matchSiteProfile } from "./siteProfiles";
import { detectWafFromHeaders } from "./wafDetection";
import {
  DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
  type AdvancedCompatibilityPreferences,
} from "./uiPreferences";

// 向后兼容：测试和旧代码可能直接从 scramjetTransport 导入这些函数
export { createTransportErrorResponse } from "./transportError";
export {
  sanitizeProxyResponseHeaders,
  withBrowserCompatibilityHeaders,
  readFirstRawHeader,
  toBareHeaders,
  toRawHeaders,
} from "./transportHeaders";

type BareClientConstructor = typeof BareClient;
type BareClientResponse = Omit<TransferrableResponse, "headers"> & {
  headers: unknown;
};
export type TransportCompatibilityPreferences = Pick<
  AdvancedCompatibilityPreferences,
  | "originRefererRewrite"
  | "userAgentMode"
  | "clientHints"
  | "secFetchHeaders"
  | "acceptLanguage"
  | "mediaRangeHeaders"
  | "webSocketProxy"
  | "cloudflareRetry"
>;

const defaultTransportCompatibility: TransportCompatibilityPreferences = {
  originRefererRewrite:
    DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.originRefererRewrite,
  userAgentMode: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.userAgentMode,
  clientHints: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.clientHints,
  secFetchHeaders: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.secFetchHeaders,
  acceptLanguage: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.acceptLanguage,
  mediaRangeHeaders: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.mediaRangeHeaders,
  webSocketProxy: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.webSocketProxy,
  cloudflareRetry: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.cloudflareRetry,
};

// ============ 响应内容类型检测 ============

const STREAM_CONTENT_PREFIXES = [
  "text/event-stream",
  "application/x-ndjson",
  "multipart/x-mixed-replace",
  "application/x-protobuf", // gRPC-web 流
  "text/event-stream+json", // 非标准但部分站点使用
];

const BINARY_CONTENT_PREFIXES = [
  "application/pdf",
  "application/zip",
  "application/gzip",
  "application/x-rar-compressed",
  "application/x-7z-compressed",
  "application/x-tar",
  "application/vnd.",
  "application/x-",
  "application/octet-stream",
  "application/wasm",
  "application/protobuf",
  "application/msgpack",
  "application/x-font-", // woff/woff2/eot
  "font/",
  "image/",
  "audio/",
  "video/",
  "model/",
];

/** WASM + 流式 JSON + manifest 等应保持最小处理的资源类型 */
const MINIMAL_PROCESS_CONTENT_PREFIXES = [
  "application/wasm",
  "application/json",
  "application/manifest+json",
  "application/x-ndjson",
  "application/protobuf",
  "application/msgpack",
];

const STREAM_BODY_BUFFER_LIMIT_BYTES = 2 * 1024 * 1024;
const CLOUDFLARE_SSL_HANDSHAKE_STATUS = 525;
const CLOUDFLARE_SSL_RETRY_DELAY_MS = 120;
const CLOUDFLARE_CHALLENGE_PLATFORM_PATH = "/cdn-cgi/challenge-platform/";
const YOUTUBE_COOKIE_HOST_PATTERN =
  /(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|ytimg\.com|ggpht\.com|google\.com)$/;
const YOUTUBE_DEFAULT_COOKIE_HEADER =
  "CONSENT=YES+; SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg; PREF=hl=en&gl=US&f6=40000000";

// ─── 反机器人系统传感器数据端点 ──────────────────────────────
// 这些端点是各 WAF/反机器人系统的后台遥测收集 API。
// 在代理环境中，这些请求无法正常传递传感器数据，
// 且长期挂起的 POST 请求会消耗连接池资源。
// 直接返回空响应以节省带宽和连接。

/** Akamai Bot Manager 传感器收集端点 */
const AKAMAI_SENSOR_PATHS = ["/akamai/", "/akamaih/", "/_bm/", "/bm/"];
/** DataDome 传感器端点 */
const DATADOME_SENSOR_PATHS = ["/dd/", "/ddapi/"];
/** PerimeterX 传感器端点 */
const PERIMETERX_SENSOR_PATHS = ["/px.js", "/px/", "/api/v1/px/", "/px/api/"];
/** HUMAN/PerimeterX CAPTCHA 端点 */
const HUMAN_CAPTCHA_PATHS = ["/px/captcha/", "/human/"];

// ─── 网络错误重试（弱网线路优化）─────────────────────────────────────

/** 最大重试次数；仅对幂等方法（GET/HEAD）生效，避免重复提交表单。
 *  弱网环境下增至 3 次，给 TCP 重传和路由收敛留更多窗口。 */
const NETWORK_RETRY_MAX = 3;
/** 基础退避延迟（ms），每次重试翻倍：base * 2^attempt。
 *  弱网 RTT 更高，400ms 起退才能有效错开拥塞窗口。 */
const NETWORK_RETRY_BASE_DELAY_MS = 400;
/** 总重试超时上限（ms）；超过此上限即使未达 max 也不再重试。
 *  弱网放宽至 16s，覆盖卫星链路和高延迟移动网络场景。 */
const NETWORK_RETRY_TOTAL_TIMEOUT_MS = 16_000;

// ─── 请求对冲（Request Hedging）─────────────────────────────────────

/**
 * 对冲延迟（ms）：首请求发出后等待此时间，若未完成则发出第二个并发请求。
 * 两个独立 TCP 连接同时丢包的概率远低于单个，可显著降低弱网尾部延迟。
 * 设置为略高于正常 LAN 延迟（避免局域网内不必要的对冲），
 * 同时远低于弱网 RTT（确保弱网下对冲请求及时发出）。
 */
const HEDGE_DELAY_MS = 600;

// ─── 单请求超时保护 ─────────────────────────────────────────────

/**
 * 单次请求超时（ms）：防止弱网下半开 TCP 连接无限挂起，阻塞重试/对冲链路。
 * 设置为 10s——足够覆盖弱网下正常 HTTP 请求（2-8s），同时在上限处及时熔断，
 * 让对冲和重试机制有机会介入。与 NETWORK_RETRY_TOTAL_TIMEOUT_MS（16s）配合：
 * 首个 hedged 尝试最多占用 ~10.4s，剩余预算留给后续重试。
 */
const REQUEST_TIMEOUT_MS = 10_000;

/** 是否为服务器端错误状态码（5xx），短暂重试可能成功。 */
function isServerErrorStatus(status: number): boolean {
  return status >= 500 && status <= 599;
}

/** 判断是否为可重试的网络错误（非 HTTP 状态码错误，而是传输层失败）。 */
function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) {
    // fetch() 在网络不通、DNS 失败、连接拒绝时抛出 TypeError
    const msg = error.message.toLowerCase();
    return (
      msg.includes("fetch") ||
      msg.includes("network") ||
      msg.includes("timeout") ||
      msg.includes("abort") ||
      msg.includes("econnrefused") ||
      msg.includes("enotfound") ||
      msg.includes("econnreset") ||
      msg.includes("etimedout") ||
      msg.includes("socket")
    );
  }
  if (error instanceof DOMException) {
    return error.name === "AbortError" || error.name === "TimeoutError";
  }
  return false;
}

function isCloudflareChallengePlatformScript(remote: URL): boolean {
  return remote.pathname.startsWith(CLOUDFLARE_CHALLENGE_PLATFORM_PATH);
}

function mergeCookieHeader(
  headers: RawHeaders,
  cookieHeader: string
): RawHeaders {
  const existingCookie = headers.find(([key]) => key.toLowerCase() === "cookie");
  if (!existingCookie) return [...headers, ["Cookie", cookieHeader]];

  const existingValue = existingCookie[1] || "";
  const knownNames = new Set(
    existingValue
      .split(";")
      .map((part) => part.trim().split("=")[0]?.toLowerCase())
      .filter(Boolean)
  );
  const missingCookies = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      const name = part.split("=")[0]?.toLowerCase();
      return name && !knownNames.has(name);
    });

  if (missingCookies.length === 0) return headers;
  existingCookie[1] = existingValue
    ? `${existingValue}; ${missingCookies.join("; ")}`
    : missingCookies.join("; ");
  return headers;
}

export function withYouTubeDefaultCookies(
  headers: RawHeaders,
  remote: URL
): RawHeaders {
  if (!YOUTUBE_COOKIE_HOST_PATTERN.test(remote.hostname.toLowerCase())) {
    return headers;
  }
  return mergeCookieHeader(headers, YOUTUBE_DEFAULT_COOKIE_HEADER);
}

function isBotSensorEndpoint(remote: URL): boolean {
  const path = remote.pathname.toLowerCase();
  return (
    AKAMAI_SENSOR_PATHS.some((p) => path.startsWith(p)) ||
    DATADOME_SENSOR_PATHS.some((p) => path.startsWith(p)) ||
    PERIMETERX_SENSOR_PATHS.some((p) => path.startsWith(p)) ||
    HUMAN_CAPTCHA_PATHS.some((p) => path.startsWith(p))
  );
}

function botSensorEndpointStub(): TransferrableResponse {
  return {
    body: "",
    headers: [
      ["content-type", "text/plain; charset=utf-8"],
      ["cache-control", "no-store, no-cache, must-revalidate"],
      ["x-content-flag-compat", "bot-sensor-stub"],
    ],
    status: 204,
    statusText: "No Content",
  };
}

function cloudflareChallengePlatformStub(remote: URL): TransferrableResponse {
  const onload = remote.searchParams.get("onload") || "";
  const callbackScript = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(onload)
    ? `try { var callback = ${onload}; if (typeof callback === "function") callback(); } catch (_) {}\n`
    : "";

  return {
    body: `${callbackScript}/* Neuvillette: skipped Cloudflare challenge platform script. */\n`,
    headers: [
      ["content-type", "application/javascript; charset=utf-8"],
      ["cache-control", "no-store"],
      ["x-content-flag-compat", "cloudflare-challenge-platform-stub"],
    ],
    status: 200,
    statusText: "OK",
  };
}

function isReadableStreamBody(body: BodyInit | null): body is ReadableStream {
  return typeof ReadableStream !== "undefined" && body instanceof ReadableStream;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 组合多个 AbortSignal，任一取消即触发合并后的 signal。
 * 优先使用原生 AbortSignal.any()，不可用时回退到手动事件转发。
 */
function anySignal(...signals: (AbortSignal | undefined)[]): AbortSignal {
  const defined = signals.filter((s): s is AbortSignal => s != null);
  if (defined.length === 0) return new AbortController().signal;
  if (defined.length === 1) return defined[0];

  if (typeof (AbortSignal as any).any === "function") {
    return (AbortSignal as any).any(defined);
  }

  const controller = new AbortController();
  for (const sig of defined) {
    if (sig.aborted) {
      controller.abort(sig.reason);
      break;
    }
    sig.addEventListener("abort", () => controller.abort(sig.reason), {
      once: true,
    });
  }
  return controller.signal;
}

function streamChunkSize(chunk: unknown): number {
  if (typeof chunk === "string") return new TextEncoder().encode(chunk).byteLength;
  if (chunk instanceof ArrayBuffer) return chunk.byteLength;
  if (ArrayBuffer.isView(chunk)) return chunk.byteLength;
  return new TextEncoder().encode(String(chunk)).byteLength;
}

function streamChunkToBlobPart(chunk: unknown): BlobPart {
  if (typeof chunk === "string") return chunk;
  if (chunk instanceof ArrayBuffer) return chunk;
  if (ArrayBuffer.isView(chunk)) {
    return new Uint8Array(
      new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    );
  }
  return String(chunk);
}

async function stabilizeRequestBody(body: BodyInit | null): Promise<BodyInit | null> {
  if (!isReadableStreamBody(body) || typeof body.tee !== "function") return body;

  const [probe, passthrough] = body.tee();
  const reader = probe.getReader();
  const chunks: BlobPart[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += streamChunkSize(value);
      if (totalBytes > STREAM_BODY_BUFFER_LIMIT_BYTES) {
        // 小型媒体配置流缓冲成 Blob 更稳定；大上传继续走原始流，避免内存膨胀。
        await reader.cancel().catch(() => undefined);
        return passthrough;
      }
      chunks.push(streamChunkToBlobPart(value));
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return passthrough;
  }

  await passthrough.cancel().catch(() => undefined);
  return new Blob(chunks);
}

function detectContentFlags(headers: RawHeaders): void {
  const contentType = readFirstRawHeader(headers, "content-type") || "";
  const contentDisposition = readFirstRawHeader(headers, "content-disposition") || "";
  const transferEncoding = readFirstRawHeader(headers, "transfer-encoding") || "";
  const upgrade = readFirstRawHeader(headers, "upgrade") || "";
  const cacheControl = readFirstRawHeader(headers, "cache-control") || "";
  const acceptRanges = readFirstRawHeader(headers, "accept-ranges") || "";

  if (
    STREAM_CONTENT_PREFIXES.some((p) => contentType.includes(p)) ||
    transferEncoding.includes("chunked")
  ) {
    headers.push(["x-content-flag-stream", "sse"]);
  }

  if (contentDisposition.includes("attachment") || contentDisposition.includes("inline")) {
    headers.push(["x-content-flag-download", "1"]);
  }

  if (BINARY_CONTENT_PREFIXES.some((p) => contentType.includes(p))) {
    headers.push(["x-content-flag-binary", "1"]);
  }

  if (MINIMAL_PROCESS_CONTENT_PREFIXES.some((p) => contentType.includes(p))) {
    headers.push(["x-content-flag-minimal-process", "1"]);
  }

  if (upgrade.toLowerCase() === "websocket") {
    headers.push(["x-content-flag-websocket", "1"]);
  }

  // 标记接受范围请求的资源（视频分段、部分下载）
  if (acceptRanges.includes("bytes")) {
    headers.push(["x-content-flag-range-request", "1"]);
  }

  // 标记 HLS/DASH 流媒体清单
  if (contentType.includes("application/vnd.apple.mpegurl") ||
      contentType.includes("application/dash+xml") ||
      contentType.includes("video/mp2t")) {
    headers.push(["x-content-flag-media-manifest", "1"]);
  }

  // 标记配置清单类资源
  if (contentType.includes("application/json") &&
      (contentDisposition.includes("attachment") || /\.(?:json|map)$/i.test(contentType))) {
    headers.push(["x-content-flag-config", "1"]);
  }
}

// ============ 基于响应头的兼容诊断 ============

function isCloudflareSslHandshakeFailure(
  status: number,
  headers: RawHeaders,
): boolean {
  const server = readFirstRawHeader(headers, "server")?.toLowerCase() || "";
  return status === CLOUDFLARE_SSL_HANDSHAKE_STATUS && server.includes("cloudflare");
}

function isDocumentLikeRequest(headers: RawHeaders): boolean {
  const destination = readFirstRawHeader(headers, "sec-fetch-dest")?.toLowerCase() || "";
  const accept = readFirstRawHeader(headers, "accept")?.toLowerCase() || "";
  return (
    destination === "document" ||
    accept.includes("text/html") ||
    accept.includes("application/xhtml")
  );
}

function shouldRetryCloudflareSslHandshake(
  method: string,
  body: BodyInit | null,
  requestHeaders: RawHeaders,
): boolean {
  const normalizedMethod = method.toUpperCase();
  return (
    (normalizedMethod === "GET" || normalizedMethod === "HEAD") &&
    body === null &&
    isDocumentLikeRequest(requestHeaders)
  );
}

function cloudflareSslHandshakeError(remote: URL): Error & {
  status: number;
  body: { code: string; message: string };
} {
  const error = new Error("Cloudflare 与目标源站 SSL 握手失败，请稍后重试。") as Error & {
    status: number;
    body: { code: string; message: string };
  };
  error.status = CLOUDFLARE_SSL_HANDSHAKE_STATUS;
  error.body = {
    code: "CLOUDFLARE_SSL_HANDSHAKE_FAILED",
    message: `${remote.hostname} 的 Cloudflare 与目标源站 SSL 握手失败，目标站点上游可能暂时不可用，请稍后重试。`,
  };
  return error;
}

function diagnoseResponseCompatibility(
  url: string,
  status: number,
  headers: RawHeaders,
): CompatibilityIssue[] {
  const issues: CompatibilityIssue[] = [];
  const server = readFirstRawHeader(headers, "server")?.toLowerCase() || "";
  const cfMitigated = readFirstRawHeader(headers, "cf-mitigated")?.toLowerCase() || "";
  const setCookie = readFirstRawHeader(headers, "set-cookie")?.toLowerCase() || "";
  const contentLength = readFirstRawHeader(headers, "content-length");
  const contentType = readFirstRawHeader(headers, "content-type")?.toLowerCase() || "";

  if (isCloudflareSslHandshakeFailure(status, headers)) {
    issues.push({
      kind: "server_error",
      message: "Cloudflare 与目标源站 SSL 握手失败，目标站点上游可能暂时不可用，请稍后重试",
      url,
      source: "response_headers",
    });
    return issues;
  }

  // Cloudflare
  if (
    cfMitigated.includes("challenge") ||
    (server.includes("cloudflare") && [403, 429, 503].includes(status))
  ) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在进行 Cloudflare 验证，代理内无法保证完成验证，请直接打开目标站点",
      url,
      source: "response_headers",
    });
    return issues; // Cloudflare 是最高优先级诊断
  }

  // Akamai
  if (server.includes("akamai") && [403, 429].includes(status)) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 Akamai 防护进行访问控制，代理内无法保证继续访问，请直接打开目标站点",
      url,
      source: "response_headers",
    });
  }

  // Imperva / Incapsula
  if (server.includes("incapsula") || /visid_incap_/i.test(setCookie)) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 Imperva/Incapsula 安全防护，代理内无法保证继续访问，请直接打开目标站点",
      url,
      source: "response_headers",
    });
  }

  // DataDome
  if (server.includes("datadome") || (readFirstRawHeader(headers, "x-datadome")?.length || 0) > 0) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 DataDome 访问控制，代理内无法保证完成验证，请直接打开目标站点",
      url,
      source: "response_headers",
    });
  }

  // PerimeterX / HUMAN
  if (
    (server.includes("perimeterx") || server.includes("human") || (readFirstRawHeader(headers, "x-px")?.length || 0) > 0) &&
    [403, 429].includes(status)
  ) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 PerimeterX/HUMAN 访问控制，代理内无法保证继续访问，请直接打开目标站点",
      url,
      source: "response_headers",
    });
  }

  // Shape / F5
  if (server.includes("shape") && [403, 429].includes(status)) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 Shape/F5 安全防护，代理内无法保证继续访问，请直接打开目标站点",
      url,
      source: "response_headers",
    });
  }

  // 延展 WAF 检测 — 使用 wafDetection.ts 中的规则表
  const wafIssues = detectWafFromHeaders(url, status, headers);
  issues.push(...wafIssues);

  // 媒体资源 403 → 可能是 DRM 保护或区域限制
  if ((status === 403 || status === 451) && isMediaResourceUrl(url)) {
    issues.push({
      kind: "media_limit",
      message: "目标站点的媒体资源可能受 DRM 保护或存在地区限制，代理内无法播放",
      url,
      source: "response_headers",
    });
    return issues;
  }

  // 登录墙检测：401/403 + login 路径特征
  const profile = matchSiteProfile(tryParseHostname(url));
  const loginPaths = profile?.diagnosticHints?.loginPaths;
  if ((status === 401 || status === 403) && loginPaths?.length) {
    const pathname = tryParsePathname(url);
    const isLoginPath = loginPaths.some((lp) => pathname.includes(lp));
    if (isLoginPath) {
      issues.push({
        kind: "login_required",
        message: `目标站点（${profile?.id || "当前站点"}）要求登录才能访问此内容，代理内可尝试登录后刷新`,
        url,
        source: "response_headers",
      });
      return issues;
    }
  }

  // 空页面检测：status 200 但 Content-Length 为 0 或极小
  if (status === 200 && contentLength !== null) {
    const length = Number(contentLength);
    if (length === 0) {
      // Content-Length: 0 且是 HTML 页面 → 目标站返回了空页面
      const isDocument = contentType.includes("text/html") || !contentType;
      if (isDocument) {
        issues.push({
          kind: "empty_page",
          message: "目标站点返回了空页面，可能被反自动化策略静默拦截",
          url,
          source: "response_headers",
        });
        return issues;
      }
    }
  }

  // 通用 HTTP 状态分类
  const statusKind = classifyResponseStatus(status);
  if (statusKind !== "unknown" && issues.length === 0) {
    let message = "";
    // 结合 site profile 增强 401/403 的诊断精度
    if (statusKind === "access_denied" && (status === 401 || status === 403)) {
      const siteProfile = matchSiteProfile(tryParseHostname(url));
      if (siteProfile) {
        message = `目标站点（${siteProfile.id}）拒绝了代理请求，可能需要登录、地区/IP 验证或禁止代理访问`;
      } else {
        message = "目标站点拒绝了代理请求，可能需要登录、地区/IP 验证或禁止代理访问";
      }
    } else {
      switch (statusKind) {
        case "rate_limited":
          message = "目标站点正在限流或进行访问控制，代理内无法保证继续访问，请直接打开目标站点或稍后再试";
          break;
        case "access_denied":
          message = "目标站点拒绝了代理请求，可能需要登录或禁止代理访问";
          break;
        case "legal_block":
          message = "目标站点因法律或地区限制拒绝访问";
          break;
        case "server_error":
          message = "目标站点或上游防护返回错误";
          break;
      }
    }
    if (message) {
      issues.push({ kind: statusKind, message, url, source: "response_headers" });
    }
  }

  // hCaptcha 检测（set-cookie 或 server 中出现 hcaptcha）
  if (/hcaptcha/i.test(setCookie) || /hcaptcha/i.test(server)) {
    issues.push({
      kind: "captcha",
      message: "目标站点正在使用 hCaptcha 人机验证，代理内无法保证完成验证，请直接打开目标站点",
      url,
      source: "response_headers",
    });
  }

  return issues;
}

/** 安全地从 URL 字符串中提取 hostname */
function tryParseHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return "";
  }
}

/** 安全地从 URL 字符串中提取 pathname */
function tryParsePathname(rawUrl: string): string {
  try {
    return new URL(rawUrl).pathname.toLowerCase();
  } catch {
    return "";
  }
}

// ============ BareSessionTransport ============

export class BareSessionTransport implements ProxyTransport {
  private client: BareClient;
  private lastWarningKey = "";
  ready = true;

  constructor(
    BareClientClass: BareClientConstructor,
    bareBaseUrl: URL,
    private onCompatibilityIssue?: (issue: CompatibilityIssue) => void,
    private compatibility: TransportCompatibilityPreferences =
      defaultTransportCompatibility,
  ) {
    this.client = new BareClientClass(bareBaseUrl);
    this.compatibility = {
      ...defaultTransportCompatibility,
      ...compatibility,
    };
  }

  async init(): Promise<void> {
    this.ready = true;
  }

  connect(
    url: URL,
    protocols: string[],
    requestHeaders: RawHeaders,
    onopen: (protocol: string, extensions: string) => void,
    onmessage: (data: WebSocketDataType) => void,
    onclose: (code: number, reason: string) => void,
    onerror: (error: string) => void,
  ): [
    (data: WebSocketDataType) => void,
    (code: number, reason: string) => void,
  ] {
    if (!this.compatibility.webSocketProxy) {
      // 兼容排障时允许关闭 WebSocket，避免长连接把页面卡在等待状态。
      queueMicrotask(() => {
        onerror("WebSocket 代理已在高级兼容设置中关闭");
        onclose(1000, "WebSocket proxy disabled");
      });
      return [
        () => undefined,
        () => undefined,
      ];
    }

    return this.client.connect(
      url,
      protocols,
      toBareHeaders(
        withBrowserCompatibilityHeaders(requestHeaders, undefined, {
          remote: url,
          webSocket: true,
          ...this.compatibility,
        })
      ),
      (protocol) => onopen(protocol, ""),
      onmessage,
      (code, reason) => onclose(code || 1000, reason || "WebSocket connection closed"),
      (err) => {
        console.warn("[Neuvillette] WebSocket transport error:", { url: url.href, protocols, error: err });
        onerror(err);
      },
    );
  }

  /**
   * 带退避重试 + 请求对冲的请求包装。
   * - 文档型 GET/HEAD 首次尝试启用对冲（两个并发请求，先到先得）
   * - 仅对网络层错误重试；HTTP 状态码错误（4xx/5xx）直接返回不重试
   */
  private async requestWithRetry(
    remote: URL,
    method: string,
    body: BodyInit | null,
    requestHeaders: RawHeaders,
    signal: AbortSignal | undefined,
    retryable: boolean,
  ): Promise<{
    response: TransferrableResponse;
    diagnosticHeaders: RawHeaders;
  }> {
    let lastError: unknown;
    let lastResponseStatus = 0;
    const startTime = Date.now();

    // 仅对文档型幂等请求启用对冲，避免对子资源造成不必要的重复请求
    const canHedge =
      retryable && body === null && isDocumentLikeRequest(requestHeaders);

    for (let attempt = 0; attempt <= (retryable ? NETWORK_RETRY_MAX : 0); attempt++) {
      // 检查是否超过总超时
      if (attempt > 0 && Date.now() - startTime > NETWORK_RETRY_TOTAL_TIMEOUT_MS) {
        break;
      }

      try {
        if (canHedge && attempt === 0) {
          // 首轮：对冲请求——两个并发 TCP 连接，取先成功的响应
          return await this.hedgedRequestOnce(
            remote, method, body, requestHeaders, signal,
          );
        }
        const result = await this.requestOnce(remote, method, body, requestHeaders, signal);
        // 对文档型幂等请求重试 5xx（源站抖动或代理 IP 临时受限）
        if (
          retryable &&
          isServerErrorStatus(result.response.status) &&
          attempt < NETWORK_RETRY_MAX &&
          !signal?.aborted
        ) {
          lastResponseStatus = result.response.status;
          const delay = NETWORK_RETRY_BASE_DELAY_MS * Math.pow(2, attempt) * 1.5;
          await sleep(delay);
          continue;
        }
        return result;
      } catch (error) {
        lastError = error;
        if (!retryable || !isNetworkError(error)) throw error;

        if (attempt >= NETWORK_RETRY_MAX || signal?.aborted) {
          throw error;
        }

        const delay = NETWORK_RETRY_BASE_DELAY_MS * Math.pow(2, attempt);
        await sleep(delay);
      }
    }

    throw lastError || new Error(`Server error (${lastResponseStatus}) after retries`);
  }

  /**
   * 请求对冲（Request Hedging）：对文档型请求同时在两个独立 TCP 连接上
   * 发出相同请求，取先成功的响应。弱网下两个连接同时丢包的概率远低于单个，
   * 可有效降低页面加载的尾部延迟。
   *
   * 首请求立即发出，对冲请求延迟 HEDGE_DELAY_MS 后发出。
   * 若首请求在对冲延迟内完成，对冲请求不会被发出。
   */
  private async hedgedRequestOnce(
    remote: URL,
    method: string,
    body: BodyInit | null,
    requestHeaders: RawHeaders,
    signal: AbortSignal | undefined,
  ): Promise<{
    response: TransferrableResponse;
    diagnosticHeaders: RawHeaders;
  }> {
    const primaryController = new AbortController();
    const hedgeController = new AbortController();
    // 主请求和对冲请求必须使用独立取消信号；响应头先返回不代表 body 已读完。
    // 只取消输掉的请求，避免把赢下来的响应体流一起 abort 成 500。
    const primarySignal = signal
      ? anySignal(signal, primaryController.signal)
      : primaryController.signal;
    const hedgeSignal = signal
      ? anySignal(signal, hedgeController.signal)
      : hedgeController.signal;

    const abortOtherRequest = (winner: "primary" | "hedge") => {
      if (winner === "primary") {
        hedgeController.abort();
      } else {
        primaryController.abort();
      }
    };

    type Safe =
      | { ok: true; res: { response: TransferrableResponse; diagnosticHeaders: RawHeaders }; which: "primary" | "hedge" }
      | { ok: false; err: unknown; which: "primary" | "hedge" };

    const safePrimary: Promise<Safe> = this.requestOnce(
      remote, method, body, requestHeaders, primarySignal,
    )
      .then((res) => ({ ok: true as const, res, which: "primary" as const }))
      .catch((err) => ({ ok: false as const, err, which: "primary" as const }));

    // 对冲请求：延迟 HEDGE_DELAY_MS 后发出，给首请求一个先完成的机会
    const safeHedged: Promise<Safe> = sleep(HEDGE_DELAY_MS).then(async () => {
      if (hedgeSignal.aborted) {
        throw new DOMException("Hedged request cancelled", "AbortError");
      }
      return this.requestOnce(
        remote, method, body, requestHeaders, hedgeSignal,
      );
    })
      .then((res) => ({ ok: true as const, res, which: "hedge" as const }))
      .catch((err) => ({ ok: false as const, err, which: "hedge" as const }));

    const first = await Promise.race([safePrimary, safeHedged]);

    if (first.ok) {
      abortOtherRequest(first.which);
      return first.res;
    }

    // 首个完成的以错误结束，等待另一个请求
    const second = first.which === "primary" ? await safeHedged : await safePrimary;

    if (second.ok) {
      abortOtherRequest(second.which);
      return second.res;
    }

    // 两个请求都失败，抛出首个错误（更接近真实原因）
    throw first.err;
  }

  private async requestOnce(
    remote: URL,
    method: string,
    body: BodyInit | null,
    requestHeaders: RawHeaders,
    signal: AbortSignal | undefined,
  ): Promise<{
    response: TransferrableResponse;
    diagnosticHeaders: RawHeaders;
  }> {
    // 单请求超时熔断：防止弱网下半开连接无限挂起
    const timeoutController = new AbortController();
    const timeoutId = setTimeout(
      () => timeoutController.abort(
        new DOMException(`Request timeout after ${REQUEST_TIMEOUT_MS}ms`, "TimeoutError")
      ),
      REQUEST_TIMEOUT_MS,
    );

    // 外部 signal 取消时同步清理 timer，避免泄漏
    if (signal) {
      signal.addEventListener("abort", () => clearTimeout(timeoutId), { once: true });
    }

    const linkedSignal = signal
      ? anySignal(signal, timeoutController.signal)
      : timeoutController.signal;

    try {
      const bareResponse = (await this.client.request(
        remote,
        method,
        body,
        toBareHeaders(requestHeaders),
        linkedSignal,
      )) as BareClientResponse;
      const rawHeaders = toRawHeaders(bareResponse.headers);
      const profile = matchSiteProfile(remote.hostname);
      const isMedia = isMediaResourceUrl(remote, profile);
      const response = {
        ...bareResponse,
        headers: sanitizeProxyResponseHeaders(rawHeaders, {
          isMedia,
          mediaRangeHeaders: this.compatibility.mediaRangeHeaders,
        }),
      };
      detectContentFlags(response.headers);

      return {
        response,
        diagnosticHeaders: rawHeaders,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async request(
    remote: URL,
    method: string,
    body: BodyInit | null,
    headers: RawHeaders,
    signal: AbortSignal | undefined,
  ): Promise<TransferrableResponse> {
    if (isCloudflareChallengePlatformScript(remote)) {
      return cloudflareChallengePlatformStub(remote);
    }

    // 对 Akamai/DataDome/PerimeterX 等反机器人系统的传感器数据收集请求
    // 直接返回 204 空响应，避免长期挂起的 POST 请求消耗连接池。
    if (isBotSensorEndpoint(remote)) {
      return botSensorEndpointStub();
    }

    let response: TransferrableResponse;
    let diagnosticHeaders: RawHeaders;
    const siteProfile = matchSiteProfile(remote.hostname);
    let requestHeaders = withBrowserCompatibilityHeaders(headers, undefined, {
      remote,
      method,
      ...this.compatibility,
      headerProfile: siteProfile?.headerProfile || null,
    });
    requestHeaders = withYouTubeDefaultCookies(requestHeaders, remote);

    // 注入 WAF 挑战 Cookie（Cloudflare __cf_bm, Akamai ak_bmsc 等）
    // 这些 Cookie 在之前的请求中通过挑战获得，需要在后续请求中携带
    const wafStore = getWafCookieStore();
    const storedWafCookies = await wafStore.getCookieHeader(remote.hostname);
    if (storedWafCookies) {
      // 合并到现有 Cookie 头（不覆盖目标站点原本的 Cookie）
      const existingCookie = requestHeaders.find(
        ([k]) => k.toLowerCase() === "cookie"
      );
      if (existingCookie) {
        existingCookie[1] = `${existingCookie[1]}; ${storedWafCookies}`;
      } else {
        requestHeaders.push(["Cookie", storedWafCookies]);
      }
    }

    const stableBody = await stabilizeRequestBody(body);

    // 弱网重试：仅对幂等方法在传输层失败时自动重试。
    const retryableMethod =
      method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD";

    try {
      let result = await this.requestWithRetry(
        remote,
        method,
        stableBody,
        requestHeaders,
        signal,
        retryableMethod,
      );

      if (
        this.compatibility.cloudflareRetry &&
        isCloudflareSslHandshakeFailure(
          result.response.status,
          result.diagnosticHeaders,
        ) &&
        shouldRetryCloudflareSslHandshake(method, stableBody, requestHeaders)
      ) {
        // 525 常是上游短时握手波动；只对文档级安全方法短重试一次，避免重复提交。
        await sleep(CLOUDFLARE_SSL_RETRY_DELAY_MS);
        result = await this.requestOnce(
          remote,
          method,
          stableBody,
          requestHeaders,
          signal,
        );
      }

      response = result.response;
      diagnosticHeaders = result.diagnosticHeaders;

      if (
        isCloudflareSslHandshakeFailure(response.status, diagnosticHeaders)
      ) {
        response = createTransportErrorResponse(
          cloudflareSslHandshakeError(remote),
          requestHeaders,
        );
      }
    } catch (error) {
      response = createTransportErrorResponse(error, requestHeaders);
      diagnosticHeaders = response.headers;
    }

    // 持久化 WAF 挑战 Cookie，避免下次导航重新触发挑战
    const setCookieHeaders: string[] = [];
    for (const [key, value] of diagnosticHeaders) {
      if (key.toLowerCase() === "set-cookie") {
        setCookieHeaders.push(value);
      }
    }
    if (setCookieHeaders.length > 0) {
      wafStore.absorbResponse(remote.hostname, setCookieHeaders).catch(() => {
        // 静默失败：Cookie 持久化失败不影响功能
      });
    }

    // 统一兼容性诊断
    const issues = diagnoseResponseCompatibility(
      remote.href,
      response.status,
      diagnosticHeaders,
    );

    for (const issue of issues) {
      const warningKey = `${remote.origin}:${issue.kind}`;
      if (warningKey !== this.lastWarningKey) {
        this.lastWarningKey = warningKey;
        this.onCompatibilityIssue?.(issue);
      }
    }

    return response;
  }
}

// ============ 工厂函数 ============

/**
 * 缓存 /api/session 下发的 transport token，省去代理启动时的额外请求往返。
 * 由 useProxyInit hook 在 session 响应返回时调用 setCachedTransportToken。
 */
let cachedTransportToken: string | null = null;

/** 从 session 响应预填充 transport token */
export function setCachedTransportToken(token: string): void {
  cachedTransportToken = token;
}

export async function createAuthenticatedTransport(
  onCompatibilityIssue?: (issue: CompatibilityIssue) => void,
  compatibility?: TransportCompatibilityPreferences,
): Promise<ProxyTransport> {
  const token = cachedTransportToken || await fetchTransportToken();
  // 用后即清，后续续期仍走 /api/proxy/transport-token
  cachedTransportToken = null;
  const bareBaseUrl = new URL(
    `/bare-session/${encodeURIComponent(token)}/`,
    window.location.origin,
  );
  const { default: BareClientClass } = await import(
    "@mercuryworkshop/bare-as-module3"
  );
  return new BareSessionTransport(
    BareClientClass,
    bareBaseUrl,
    onCompatibilityIssue,
    compatibility,
  );
}
