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
import { isMediaResourceUrl } from "./mediaResource";
import { matchSiteProfile } from "./siteProfiles";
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
  "font/",
  "image/",
  "audio/",
  "video/",
  "model/",
];

const STREAM_BODY_BUFFER_LIMIT_BYTES = 2 * 1024 * 1024;
const CLOUDFLARE_SSL_HANDSHAKE_STATUS = 525;
const CLOUDFLARE_SSL_RETRY_DELAY_MS = 120;
const CLOUDFLARE_CHALLENGE_PLATFORM_PATH = "/cdn-cgi/challenge-platform/";

function isXHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "x.com" ||
    host.endsWith(".x.com") ||
    host === "twitter.com" ||
    host.endsWith(".twitter.com")
  );
}

function isCloudflareChallengePlatformScript(remote: URL): boolean {
  return (
    isXHost(remote.hostname) &&
    remote.pathname.startsWith(CLOUDFLARE_CHALLENGE_PLATFORM_PATH)
  );
}

function cloudflareChallengePlatformStub(remote: URL): TransferrableResponse {
  const onload = remote.searchParams.get("onload") || "";
  const callbackScript = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(onload)
    ? `try { var callback = ${onload}; if (typeof callback === "function") callback(); } catch (_) {}\n`
    : "";

  return {
    body: `${callbackScript}/* Neuvillette: skipped X Cloudflare challenge platform script. */\n`,
    headers: [
      ["content-type", "application/javascript; charset=utf-8"],
      ["cache-control", "no-store"],
      ["x-neuvillette-compat", "cloudflare-challenge-platform-stub"],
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

  if (
    STREAM_CONTENT_PREFIXES.some((p) => contentType.includes(p)) ||
    transferEncoding.includes("chunked")
  ) {
    headers.push(["x-neuvillette-stream", "sse"]);
  }

  if (contentDisposition.includes("attachment") || contentDisposition.includes("inline")) {
    headers.push(["x-neuvillette-download", "1"]);
  }

  if (BINARY_CONTENT_PREFIXES.some((p) => contentType.includes(p))) {
    headers.push(["x-neuvillette-binary", "1"]);
  }

  if (upgrade.toLowerCase() === "websocket") {
    headers.push(["x-neuvillette-websocket", "1"]);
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
      message: "目标站点正在进行 Cloudflare 验证，代理内无法通过，可尝试直接打开",
      url,
      source: "response_headers",
    });
    return issues; // Cloudflare 是最高优先级诊断
  }

  // Akamai
  if (server.includes("akamai") && [403, 429].includes(status)) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 Akamai 防护进行访问控制，代理内可能受限",
      url,
      source: "response_headers",
    });
  }

  // Imperva / Incapsula
  if (server.includes("incapsula") || /visid_incap_/i.test(setCookie)) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 Imperva/Incapsula 安全防护，代理内可能被拦截",
      url,
      source: "response_headers",
    });
  }

  // DataDome
  if (server.includes("datadome") || (readFirstRawHeader(headers, "x-datadome")?.length || 0) > 0) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 DataDome 反机器人防护，代理内可能被检测",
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
      message: "目标站点正在使用 PerimeterX/HUMAN 反自动化防护，代理内可能受限",
      url,
      source: "response_headers",
    });
  }

  // Shape / F5
  if (server.includes("shape") && [403, 429].includes(status)) {
    issues.push({
      kind: "bot_protection",
      message: "目标站点正在使用 Shape/F5 安全防护，代理内可能被拦截",
      url,
      source: "response_headers",
    });
  }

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
          message = "目标站点正在限流，代理内可能暂时不可用";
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
      message: "目标站点正在使用 hCaptcha 人机验证，代理内无法完成",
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
    const bareResponse = (await this.client.request(
      remote,
      method,
      body,
      toBareHeaders(requestHeaders),
      signal,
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

    let response: TransferrableResponse;
    let diagnosticHeaders: RawHeaders;
    const requestHeaders = withBrowserCompatibilityHeaders(headers, undefined, {
      remote,
      method,
      ...this.compatibility,
    });
    const stableBody = await stabilizeRequestBody(body);

    try {
      let result = await this.requestOnce(
        remote,
        method,
        stableBody,
        requestHeaders,
        signal,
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
