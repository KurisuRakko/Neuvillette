import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import type { AppConfig, DiagnosticInfo } from "./types.js";
import {
  assertProxyUrlAllowed,
  createSafeLookup,
  formatProxyValidationError,
  isProxySecurityBlockedError,
  SECURITY_LEVEL_UNSUPPORTED_CODE,
  resolveAndValidateHostname,
  validateProxyInput
} from "./security/urlGuard.js";

export type ProxyPreflightRisk = {
  code:
    | "cloudflare_challenge"
    | "cloudflare_ssl_handshake_failed"
    | "akamai_bot_manager"
    | "imperva_incapsula"
    | "datadome_challenge"
    | "hcaptcha_challenge"
    | "rate_limited"
    | "access_denied"
    | "legal_or_region_block"
    | "upstream_error"
    | "frame_blocked"
    | "csp_frame_ancestors"
    | "security_level_unsupported"
    | "media_limit"
    | "login_required"
    | "empty_page"
    | "preflight_failed";
  message: string;
};

export type ProxyResponseHeaderDiagnostics = {
  contentType?: string;
  contentLength?: string;
  server?: string;
  location?: string;
  contentSecurityPolicy?: string;
  xFrameOptions?: string;
  cfMitigated?: string;
  cfRay?: string;
  retryAfter?: string;
  cacheControl?: string;
  wwwAuthenticate?: string;
  setCookieCount?: number;
};

export type ProxyDocumentDiagnostic = {
  checked: boolean;
  status?: number | null;
  finalUrl?: string;
  headers?: ProxyResponseHeaderDiagnostics;
  bytesRead?: number;
  textLength?: number;
  empty?: boolean;
  emptyReason?: string;
  skippedReason?: string;
};

export type ProxyResourceDiagnostic = {
  url: string;
  kind: "stylesheet" | "script" | "image" | "icon";
  status: number | null;
  ok: boolean;
  contentType?: string;
  error?: string;
};

export type ProxyResourceDiagnostics = {
  checked: boolean;
  total: number;
  failed: number;
  samples: ProxyResourceDiagnostic[];
  skippedReason?: string;
};

export type Ao3DiagnosticScope = "home" | "public_work" | "login" | "search" | "other";

export type ProxyTargetDiagnostics = {
  site: "ao3";
  scope: Ao3DiagnosticScope;
  policy: "preflight_only" | "safe_document_probe";
  document: ProxyDocumentDiagnostic;
  resources: ProxyResourceDiagnostics;
};

export type ProxyPreflightResult =
  | {
      ok: true;
      normalizedUrl: string;
      finalUrl: string;
      status: number | null;
      responseHeaders?: ProxyResponseHeaderDiagnostics;
      risks: ProxyPreflightRisk[];
      diagnostics?: DiagnosticInfo;
    }
  | { ok: false; error: string };

type HeaderMap = Record<string, string | string[] | undefined>;

const preflightTimeoutMs = 5_000;
const documentProbeTimeoutMs = 6_000;
const documentSampleLimitBytes = 96 * 1024;
const staticResourceProbeLimit = 6;
const maxRedirects = 3;
const browserLikeUserAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function headerValue(headers: HeaderMap, name: string): string {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value.join(", ") : value || "";
}

function headerCount(headers: HeaderMap, name: string): number | undefined {
  const value = headers[name.toLowerCase()];
  if (!value) return undefined;
  return Array.isArray(value) ? value.length : 1;
}

function optionalHeader(headers: HeaderMap, name: string): string | undefined {
  const value = headerValue(headers, name);
  return value || undefined;
}

export function summarizeDiagnosticHeaders(
  headers: HeaderMap
): ProxyResponseHeaderDiagnostics {
  return {
    contentType: optionalHeader(headers, "content-type"),
    contentLength: optionalHeader(headers, "content-length"),
    server: optionalHeader(headers, "server"),
    location: optionalHeader(headers, "location"),
    contentSecurityPolicy: optionalHeader(headers, "content-security-policy"),
    xFrameOptions: optionalHeader(headers, "x-frame-options"),
    cfMitigated: optionalHeader(headers, "cf-mitigated"),
    cfRay: optionalHeader(headers, "cf-ray"),
    retryAfter: optionalHeader(headers, "retry-after"),
    cacheControl: optionalHeader(headers, "cache-control"),
    wwwAuthenticate: optionalHeader(headers, "www-authenticate"),
    setCookieCount: headerCount(headers, "set-cookie")
  };
}

function isHtmlLike(headers: HeaderMap, status: number): boolean {
  const contentType = headerValue(headers, "content-type").toLowerCase();
  return (
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml") ||
    (!contentType && status >= 400)
  );
}

export function describeProxyPreflightRisks(
  status: number,
  headers: HeaderMap,
  options: { includeEmbedPolicyRisks?: boolean } = {}
): ProxyPreflightRisk[] {
  const risks: ProxyPreflightRisk[] = [];
  const server = headerValue(headers, "server").toLowerCase();
  const cfMitigated = headerValue(headers, "cf-mitigated").toLowerCase();
  const xFrameOptions = headerValue(headers, "x-frame-options").toLowerCase();
  const csp = headerValue(headers, "content-security-policy").toLowerCase();
  const htmlLike = isHtmlLike(headers, status);
  const setCookie = headerValue(headers, "set-cookie").toLowerCase();
  const cloudflareSslHandshakeFailed =
    status === 525 && server.includes("cloudflare");

  if (cloudflareSslHandshakeFailed) {
    risks.push({
      code: "cloudflare_ssl_handshake_failed",
      message:
        "Cloudflare 与目标源站 SSL 握手失败，目标站点上游可能暂时不可用，请稍后重试"
    });
  }

  if (
    cfMitigated.includes("challenge") ||
    (server.includes("cloudflare") && [403, 429, 503].includes(status))
  ) {
    risks.push({
      code: "cloudflare_challenge",
      message:
        "目标站点正在进行 Cloudflare/浏览器验证，代理内可能无法通过，可尝试直接打开"
    });
  }

  // Akamai Bot Manager / Akamai CDN 风控挑战
  if (
    server.includes("akamai") ||
    headerValue(headers, "x-akamai-request-id").length > 0
  ) {
    if ([403, 429].includes(status)) {
      risks.push({
        code: "akamai_bot_manager",
        message:
          "目标站点正在使用 Akamai 防护进行访问控制，代理内可能受限"
      });
    }
  }

  // Imperva/Incapsula 反自动化
  if (
    server.includes("incapsula") ||
    /visid_incap_/i.test(setCookie) ||
    headerValue(headers, "x-iinfo").length > 0
  ) {
    risks.push({
      code: "imperva_incapsula",
      message:
        "目标站点正在使用 Imperva/Incapsula 安全防护，代理内可能被拦截"
    });
  }

  // DataDome 反机器人
  if (
    server.includes("datadome") ||
    headerValue(headers, "x-datadome").length > 0
  ) {
    risks.push({
      code: "datadome_challenge",
      message:
        "目标站点正在使用 DataDome 反机器人防护，代理内可能被检测"
    });
  }

  if (status === 429) {
    risks.push({
      code: "rate_limited",
      message: "目标站点正在限流或怀疑自动化访问，代理内可能暂时不可用"
    });
  }

  // 401 → 目标站点要求身份验证（登录墙）
  if (status === 401) {
    const wwwAuth = headerValue(headers, "www-authenticate");
    if (wwwAuth) {
      risks.push({
        code: "login_required",
        message: "目标站点要求登录认证，代理内登录后可继续浏览"
      });
    } else {
      risks.push({
        code: "access_denied",
        message: "目标站点拒绝了代理请求，可能需要登录、地区/IP 验证或禁止代理访问"
      });
    }
  }

  if (status === 403) {
    // 检查响应是否为媒体资源被 DRM/区域限制阻断
    const ct = headerValue(headers, "content-type").toLowerCase();
    if (ct.includes("video/") || ct.includes("audio/") || ct.includes("application/vnd.apple.mpegurl")) {
      risks.push({
        code: "media_limit",
        message: "目标站点的媒体资源可能受 DRM 保护或存在地区限制，代理内无法播放"
      });
    } else {
      risks.push({
        code: "access_denied",
        message: "目标站点拒绝了代理请求，可能需要登录、地区/IP 验证或禁止代理访问"
      });
    }
  }

  if (status === 451) {
    risks.push({
      code: "legal_or_region_block",
      message: "目标站点因法律或地区限制拒绝访问，代理无法保证可用"
    });
  }

  if (
    [500, 502, 503, 520, 521, 522, 523, 524].includes(status) ||
    (status === 525 && !cloudflareSslHandshakeFailed)
  ) {
    risks.push({
      code: "upstream_error",
      message: "目标站点或上游防护返回错误，代理内可能无法稳定打开"
    });
  }

  // hCaptcha 检测（set-cookie 或 server 中出现 hcaptcha）
  if (/hcaptcha/i.test(setCookie) || /hcaptcha/i.test(server)) {
    risks.push({
      code: "hcaptcha_challenge",
      message: "目标站点正在使用 hCaptcha 人机验证，代理内无法完成"
    });
  }

  if (options.includeEmbedPolicyRisks && htmlLike && xFrameOptions) {
    risks.push({
      code: "frame_blocked",
      message: "目标站点声明限制 iframe 嵌入，若页面空白请使用直接打开"
    });
  }

  if (options.includeEmbedPolicyRisks && htmlLike && /\bframe-ancestors\b/.test(csp)) {
    risks.push({
      code: "csp_frame_ancestors",
      message: "目标站点设置了 frame-ancestors 嵌入策略，代理内可能显示不完整"
    });
  }

  return risks;
}

type PreflightMethod = "HEAD" | "GET";

function requestProbe(
  url: URL,
  config: AppConfig,
  method: PreflightMethod
): Promise<{ status: number; headers: HeaderMap; finalUrl: string }> {
  const client = url.protocol === "https:" ? https : http;
  const safeLookup = createSafeLookup(config) as LookupFunction;
  const headers: Record<string, string> = {
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    // 使用标准浏览器 UA 而非可识别的代理 UA，减少误触发反自动化逻辑。
    "User-Agent": browserLikeUserAgent
  };

  if (method === "GET") {
    headers.Range = "bytes=0-0";
  }

  return new Promise((resolve, reject) => {
    const request = client.request(
      url,
      {
        method,
        timeout: preflightTimeoutMs,
        lookup: safeLookup,
        headers
      },
      (response) => {
        const result = {
          status: response.statusCode || 0,
          headers: response.headers,
          finalUrl: url.href
        };

        resolve(result);
        response.destroy();
      }
    );

    request.on("timeout", () => {
      request.destroy(new Error("Preflight request timed out"));
    });
    request.on("error", reject);
    request.end();
  });
}

async function requestTarget(
  url: URL,
  config: AppConfig
): Promise<{ status: number; headers: HeaderMap; finalUrl: string }> {
  const headResponse = await requestProbe(url, config, "HEAD");

  if ([400, 405, 501].includes(headResponse.status)) {
    return requestProbe(url, config, "GET");
  }

  return headResponse;
}

function resolveRedirect(currentUrl: URL, location: string | undefined): URL | null {
  if (!location) return null;

  try {
    return new URL(location, currentUrl);
  } catch {
    return null;
  }
}

async function requestHeadFollowingRedirects(
  initialUrl: URL,
  config: AppConfig
): Promise<{ status: number; headers: HeaderMap; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let index = 0; index <= maxRedirects; index += 1) {
    const response = await requestTarget(currentUrl, config);
    const location = headerValue(response.headers, "location");
    const nextUrl = resolveRedirect(currentUrl, location);

    if (
      !nextUrl ||
      response.status < 300 ||
      response.status >= 400 ||
      index === maxRedirects
    ) {
      return { ...response, finalUrl: currentUrl.href };
    }

    assertProxyUrlAllowed(nextUrl, config);
    await resolveAndValidateHostname(nextUrl.hostname);
    currentUrl = nextUrl;
  }

  throw new Error("Too many redirects");
}

type DocumentSampleResponse = {
  status: number;
  headers: HeaderMap;
  finalUrl: string;
  body: string;
  bytesRead: number;
};

function shouldRedirect(status: number, headers: HeaderMap): boolean {
  return status >= 300 && status < 400 && Boolean(headerValue(headers, "location"));
}

function requestDocumentSampleOnce(
  url: URL,
  config: AppConfig
): Promise<Omit<DocumentSampleResponse, "finalUrl"> & { location?: string }> {
  const client = url.protocol === "https:" ? https : http;
  const safeLookup = createSafeLookup(config) as LookupFunction;
  const headers: Record<string, string> = {
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "identity",
    "User-Agent": browserLikeUserAgent
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (
      response: http.IncomingMessage,
      chunks: Buffer[],
      bytesRead: number
    ) => {
      if (settled) return;
      settled = true;
      resolve({
        status: response.statusCode || 0,
        headers: response.headers,
        location: headerValue(response.headers, "location"),
        body: Buffer.concat(chunks, Math.min(bytesRead, documentSampleLimitBytes)).toString("utf8"),
        bytesRead: Math.min(bytesRead, documentSampleLimitBytes)
      });
      response.destroy();
      request.destroy();
    };

    const request = client.request(
      url,
      {
        method: "GET",
        timeout: documentProbeTimeoutMs,
        lookup: safeLookup,
        headers
      },
      (response) => {
        const chunks: Buffer[] = [];
        let bytesRead = 0;

        if (shouldRedirect(response.statusCode || 0, response.headers)) {
          finish(response, chunks, bytesRead);
          return;
        }

        response.on("data", (chunk: Buffer) => {
          if (settled) return;
          const remaining = documentSampleLimitBytes - bytesRead;
          if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
          bytesRead += chunk.byteLength;
          if (bytesRead >= documentSampleLimitBytes) {
            finish(response, chunks, bytesRead);
          }
        });
        response.on("end", () => finish(response, chunks, bytesRead));
      }
    );

    request.on("timeout", () => {
      request.destroy(new Error("Document probe timed out"));
    });
    request.on("error", (error) => {
      if (!settled) reject(error);
    });
    request.end();
  });
}

async function requestDocumentSampleFollowingRedirects(
  initialUrl: URL,
  config: AppConfig
): Promise<DocumentSampleResponse> {
  let currentUrl = initialUrl;

  for (let index = 0; index <= maxRedirects; index += 1) {
    const response = await requestDocumentSampleOnce(currentUrl, config);
    const nextUrl = resolveRedirect(currentUrl, response.location);

    if (!nextUrl || !shouldRedirect(response.status, response.headers)) {
      return { ...response, finalUrl: currentUrl.href };
    }

    if (index === maxRedirects) break;
    assertProxyUrlAllowed(nextUrl, config);
    await resolveAndValidateHostname(nextUrl.hostname);
    currentUrl = nextUrl;
  }

  throw new Error("Too many redirects");
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function describeDocumentSample(
  status: number,
  headers: HeaderMap,
  body: string
): Pick<ProxyDocumentDiagnostic, "textLength" | "empty" | "emptyReason"> {
  const contentType = headerValue(headers, "content-type").toLowerCase();
  const htmlLike =
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml") ||
    (!contentType && status >= 200 && status < 400);
  const text = stripHtmlToText(body);
  const hasContentLandmark =
    /<(main|article|form|section|nav|ol|ul)\b/i.test(body) ||
    /\bid=["'](?:main|workskin|dashboard|chapters|login|tos_prompt|inner)["']/i.test(body);
  const hasAo3Identity = /archive of our own|ao3|works|bookmarks/i.test(text);

  if (!htmlLike) {
    return { textLength: text.length, empty: false };
  }

  if (status === 204 || status === 205 || body.length === 0) {
    return {
      textLength: text.length,
      empty: true,
      emptyReason: "目标站点返回了空 HTML 文档"
    };
  }

  if (status >= 200 && status < 400 && text.length < 80 && !hasContentLandmark && !hasAo3Identity) {
    return {
      textLength: text.length,
      empty: true,
      emptyReason: "目标站点返回的 HTML 文本过少，可能被静默拦截"
    };
  }

  return { textLength: text.length, empty: false };
}

function readTagAttribute(tag: string, name: string): string | undefined {
  const pattern = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = tag.match(pattern);
  return match?.[1] || match?.[2] || match?.[3] || undefined;
}

function isAo3StaticResource(url: URL, documentUrl: URL): boolean {
  if (url.origin !== documentUrl.origin) return false;
  return [
    "/assets/",
    "/images/",
    "/javascripts/",
    "/stylesheets/",
    "/packs/",
    "/favicon"
  ].some((prefix) => url.pathname.startsWith(prefix));
}

export function extractStaticResourceCandidates(
  html: string,
  documentUrl: URL
): Array<{ url: string; kind: ProxyResourceDiagnostic["kind"] }> {
  const candidates: Array<{ url: string; kind: ProxyResourceDiagnostic["kind"] }> = [];
  const seen = new Set<string>();
  const tagPattern = /<(link|script|img)\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(html)) !== null) {
    const tagName = match[1].toLowerCase();
    const tag = match[0];
    const rel = readTagAttribute(tag, "rel")?.toLowerCase() || "";
    const rawUrl = tagName === "link" ? readTagAttribute(tag, "href") : readTagAttribute(tag, "src");
    if (!rawUrl) continue;

    let kind: ProxyResourceDiagnostic["kind"] | null = null;
    if (tagName === "script") kind = "script";
    if (tagName === "img") kind = "image";
    if (tagName === "link" && rel.includes("stylesheet")) kind = "stylesheet";
    if (tagName === "link" && rel.includes("icon")) kind = "icon";
    if (!kind) continue;

    try {
      const resourceUrl = new URL(rawUrl, documentUrl);
      if (!isAo3StaticResource(resourceUrl, documentUrl)) continue;
      if (seen.has(resourceUrl.href)) continue;
      seen.add(resourceUrl.href);
      candidates.push({ url: resourceUrl.href, kind });
      if (candidates.length >= staticResourceProbeLimit) break;
    } catch {
      // 无效资源 URL 不参与诊断，避免把页面内容当成网络目标。
    }
  }

  return candidates;
}

async function probeStaticResource(
  candidate: { url: string; kind: ProxyResourceDiagnostic["kind"] },
  config: AppConfig
): Promise<ProxyResourceDiagnostic> {
  try {
    const response = await requestProbe(new URL(candidate.url), config, "HEAD");
    const contentType = optionalHeader(response.headers, "content-type");
    return {
      ...candidate,
      status: response.status,
      ok: response.status >= 200 && response.status < 400,
      contentType
    };
  } catch {
    return {
      ...candidate,
      status: null,
      ok: false,
      error: "静态资源 HEAD 探测失败"
    };
  }
}

async function probeStaticResources(
  candidates: Array<{ url: string; kind: ProxyResourceDiagnostic["kind"] }>,
  config: AppConfig
): Promise<ProxyResourceDiagnostics> {
  if (candidates.length === 0) {
    return {
      checked: false,
      total: 0,
      failed: 0,
      samples: [],
      skippedReason: "页面样本中没有发现可安全探测的 AO3 静态资源"
    };
  }

  const samples: ProxyResourceDiagnostic[] = [];
  for (const candidate of candidates) {
    samples.push(await probeStaticResource(candidate, config));
  }

  return {
    checked: true,
    total: samples.length,
    failed: samples.filter((sample) => !sample.ok).length,
    samples
  };
}

function isAo3Host(hostname: string): boolean {
  return /(^|\.)(archiveofourown\.org|ao3\.org)$/i.test(hostname);
}

export function classifyAo3DiagnosticScope(url: URL): Ao3DiagnosticScope {
  if (!isAo3Host(url.hostname)) return "other";
  const pathname = url.pathname.replace(/\/+$/, "") || "/";

  if (pathname === "/") return "home";
  if (pathname === "/users/login" || pathname === "/users/confirm") return "login";
  if (
    pathname === "/works/search" ||
    pathname === "/bookmarks/search" ||
    pathname === "/people/search" ||
    pathname === "/tags/search"
  ) {
    return "search";
  }
  if (/^\/works\/\d+(?:\/chapters\/\d+)?$/.test(pathname)) return "public_work";

  return "other";
}

function shouldProbeAo3Document(url: URL, scope: Ao3DiagnosticScope): boolean {
  if (!isAo3Host(url.hostname)) return false;
  if (url.search) return false;
  return scope === "home" || scope === "public_work" || scope === "login";
}

function skippedDocumentReason(scope: Ao3DiagnosticScope, url: URL): string {
  if (scope === "search") {
    return "AO3 搜索页只做显式预检，不自动抓取页面正文";
  }
  if (url.search) {
    return "AO3 带查询参数的页面只做预检，避免触碰搜索/筛选抓取边界";
  }
  return "当前 AO3 路径未列入安全浅探测范围";
}

export async function diagnoseAo3Target(
  rawUrl: string,
  config: AppConfig
): Promise<ProxyTargetDiagnostics | undefined> {
  const url = new URL(rawUrl);
  if (!isAo3Host(url.hostname)) return undefined;

  const scope = classifyAo3DiagnosticScope(url);
  if (!shouldProbeAo3Document(url, scope)) {
    return {
      site: "ao3",
      scope,
      policy: "preflight_only",
      document: {
        checked: false,
        skippedReason: skippedDocumentReason(scope, url)
      },
      resources: {
        checked: false,
        total: 0,
        failed: 0,
        samples: [],
        skippedReason: "未进行文档浅探测，因此跳过静态资源检查"
      }
    };
  }

  try {
    const sample = await requestDocumentSampleFollowingRedirects(url, config);
    const documentDescription = describeDocumentSample(
      sample.status,
      sample.headers,
      sample.body
    );
    const documentUrl = new URL(sample.finalUrl);
    const resourceCandidates = extractStaticResourceCandidates(sample.body, documentUrl);

    return {
      site: "ao3",
      scope,
      policy: "safe_document_probe",
      document: {
        checked: true,
        status: sample.status,
        finalUrl: sample.finalUrl,
        headers: summarizeDiagnosticHeaders(sample.headers),
        bytesRead: sample.bytesRead,
        ...documentDescription
      },
      resources: await probeStaticResources(resourceCandidates, config)
    };
  } catch {
    return {
      site: "ao3",
      scope,
      policy: "safe_document_probe",
      document: {
        checked: false,
        skippedReason: "AO3 文档浅探测失败，仍保留预检结果供判断"
      },
      resources: {
        checked: false,
        total: 0,
        failed: 0,
        samples: [],
        skippedReason: "文档浅探测失败，因此跳过静态资源检查"
      }
    };
  }
}

function buildPreflightDiagnostics(risks: ProxyPreflightRisk[]): DiagnosticInfo {
  const riskKind = risks.length > 0 ? risks[0].code : undefined;
  const stage = risks.length > 0 ? "risk" : "done";
  const blocking = riskKind === SECURITY_LEVEL_UNSUPPORTED_CODE;

  let suggestedAction: DiagnosticInfo["suggestedAction"];
  if (!riskKind) {
    suggestedAction = undefined;
  } else if (blocking) {
    suggestedAction = undefined;
  } else if (
    riskKind === "cloudflare_challenge" ||
    riskKind === "akamai_bot_manager" ||
    riskKind === "imperva_incapsula" ||
    riskKind === "datadome_challenge" ||
    riskKind === "hcaptcha_challenge"
  ) {
    suggestedAction = "use_rakko_connect_plus";
  } else if (riskKind === "media_limit") {
    // DRM/区域限制 → 建议 Rakko Connect+（真实浏览器环境可绕过部分限制）
    suggestedAction = "use_rakko_connect_plus";
  } else if (riskKind === "login_required") {
    // 登录要求 → 提示用户登录后刷新
    suggestedAction = "retry";
  } else if (riskKind === "empty_page") {
    suggestedAction = "retry";
  } else if (riskKind === "access_denied" || riskKind === "legal_or_region_block" ||
             riskKind === "frame_blocked" || riskKind === "csp_frame_ancestors") {
    suggestedAction = "open_direct";
  } else {
    suggestedAction = "retry";
  }

  return {
    stage,
    riskKind,
    blocking,
    retryable:
      riskKind === "preflight_failed" ||
      riskKind === "rate_limited" ||
      riskKind === "upstream_error" ||
      riskKind === "cloudflare_ssl_handshake_failed" ||
      riskKind === "empty_page",
    suggestedAction
  };
}

function buildSecurityBlockedRisk(): ProxyPreflightRisk {
  return {
    code: SECURITY_LEVEL_UNSUPPORTED_CODE,
    message: "该站点不支持在当前安全级别下通过代理访问"
  };
}

function buildSecurityBlockedPreflightResult(
  rawUrl: string,
  risks: ProxyPreflightRisk[]
): ProxyPreflightResult {
  return {
    ok: true,
    normalizedUrl: rawUrl,
    finalUrl: rawUrl,
    status: null,
    risks,
    diagnostics: buildPreflightDiagnostics(risks)
  };
}

export async function preflightProxyTarget(
  rawUrl: string,
  config: AppConfig,
  options: { includeEmbedPolicyRisks?: boolean } = {}
): Promise<ProxyPreflightResult> {
  let url: URL | undefined;
  try {
    url = validateProxyInput(rawUrl, config);
    await resolveAndValidateHostname(url.hostname);
  } catch (error) {
    if (isProxySecurityBlockedError(error)) {
      return buildSecurityBlockedPreflightResult(rawUrl, [
        buildSecurityBlockedRisk()
      ]);
    }

    return {
      ok: false,
      error: formatProxyValidationError(error, url?.hostname)
    };
  }

  try {
    const response = await requestHeadFollowingRedirects(url, config);
    const risks = describeProxyPreflightRisks(response.status, response.headers, {
      includeEmbedPolicyRisks: options.includeEmbedPolicyRisks
    });
    return {
      ok: true,
      normalizedUrl: url.href,
      finalUrl: response.finalUrl,
      status: response.status,
      responseHeaders: summarizeDiagnosticHeaders(response.headers),
      risks,
      diagnostics: buildPreflightDiagnostics(risks)
    };
  } catch {
    const risks: ProxyPreflightRisk[] = [
      {
        code: "preflight_failed",
        message: "导航前兼容预检失败，仍会尝试代理加载目标页面"
      }
    ];
    return {
      ok: true,
      normalizedUrl: url.href,
      finalUrl: url.href,
      status: null,
      risks,
      diagnostics: buildPreflightDiagnostics(risks)
    };
  }
}
