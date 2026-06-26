import http, { Agent as HttpAgent } from "node:http";
import https, { Agent as HttpsAgent } from "node:https";
import type { LookupFunction } from "node:net";
import type { AppConfig, DiagnosticInfo } from "./types.js";

// 专用 HTTP Agent，开启 keepAlive 以避免每次预检/DNS 探测都重新建立 TCP+TLS 连接
// 使用 Chrome-like TLS 密码套件顺序降低指纹可识别性
const preflightHttpAgent = new HttpAgent({ keepAlive: true });
const preflightHttpsAgent = new HttpsAgent({
  keepAlive: true,
  ciphers: [
    "TLS_AES_128_GCM_SHA256",
    "TLS_AES_256_GCM_SHA384",
    "TLS_CHACHA20_POLY1305_SHA256",
    "ECDHE-ECDSA-AES128-GCM-SHA256",
    "ECDHE-RSA-AES128-GCM-SHA256",
    "ECDHE-ECDSA-AES256-GCM-SHA384",
    "ECDHE-RSA-AES256-GCM-SHA384",
    "ECDHE-ECDSA-CHACHA20-POLY1305",
    "ECDHE-RSA-CHACHA20-POLY1305",
    "ECDHE-RSA-AES128-SHA",
    "ECDHE-RSA-AES256-SHA",
    "AES128-GCM-SHA256",
    "AES256-GCM-SHA384",
    "AES128-SHA",
    "AES256-SHA",
  ].join(":"),
  honorCipherOrder: true,
});

/** 关闭预检 Agent 的连接池，在服务关闭时调用 */
export function closePreflightAgents(): void {
  preflightHttpAgent.destroy();
  preflightHttpsAgent.destroy();
}
import {
  assertProxyUrlAllowed,
  createSafeLookup,
  formatProxyValidationError,
  isProxySecurityBlockedError,
  resolveAndValidateHostname,
  validateProxyInput
} from "./security/urlGuard.js";
import {
  buildPreflightDiagnostics,
  buildSecurityBlockedRisk,
  describeProxyPreflightRisks,
  type ProxyPreflightRisk
} from "./proxyRiskClassifiers.js";

export type { ProxyPreflightRisk } from "./proxyRiskClassifiers.js";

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
  xNwsLogUuid?: string;
  xAzureRef?: string;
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

const preflightTimeoutMs = 12_000;
const preflightRetryTimeoutMs = 18_000;
const documentProbeTimeoutMs = 15_000;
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
    setCookieCount: headerCount(headers, "set-cookie"),
    xNwsLogUuid: optionalHeader(headers, "x-nws-log-uuid"),
    xAzureRef: optionalHeader(headers, "x-azure-ref"),
  };
}

type PreflightMethod = "HEAD" | "GET";

function requestProbe(
  url: URL,
  config: AppConfig,
  method: PreflightMethod,
  timeoutMs?: number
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

  const effectiveTimeout = timeoutMs ?? preflightTimeoutMs;

  return new Promise((resolve, reject) => {
    const request = client.request(
      url,
      {
        method,
        timeout: effectiveTimeout,
        lookup: safeLookup,
        headers,
        agent: url.protocol === "https:" ? preflightHttpsAgent : preflightHttpAgent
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
  config: AppConfig,
  timeoutMs?: number
): Promise<{ status: number; headers: HeaderMap; finalUrl: string }> {
  const headResponse = await requestProbe(url, config, "HEAD", timeoutMs);

  if ([400, 403, 404, 405, 501].includes(headResponse.status)) {
    return requestProbe(url, config, "GET", timeoutMs);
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
  config: AppConfig,
  timeoutMs?: number
): Promise<{ status: number; headers: HeaderMap; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let index = 0; index <= maxRedirects; index += 1) {
    const response = await requestTarget(currentUrl, config, timeoutMs);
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
        headers,
        agent: url.protocol === "https:" ? preflightHttpsAgent : preflightHttpAgent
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

  // 并行探测所有候选静态资源，避免串行等待
  const samples = await Promise.all(
    candidates.map((candidate) => probeStaticResource(candidate, config))
  );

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
  } catch (error) {
    const classifyError = (err: unknown) => {
      const errMsg = err instanceof Error ? err.message : String(err);
      const errCode =
        err instanceof Error && "code" in err
          ? (err as NodeJS.ErrnoException).code
          : undefined;
      return {
        isTimeout:
          /timed?\s*out|timeout/i.test(errMsg) ||
          errCode === "ETIMEDOUT",
        isDns:
          /ENOTFOUND|EAI_AGAIN|getaddrinfo|dns/i.test(errMsg) ||
          errCode === "ENOTFOUND",
        isTls:
          errCode === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
          errCode === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
          errCode === "CERT_HAS_EXPIRED" ||
          errCode === "ERR_SSL_VERSION_OR_CIPHER_MISMATCH" ||
          errCode === "ERR_SSL_PINNED_PUBKEY_NOT_IN_CERT_CHAIN" ||
          errCode === "ERR_TLS_CERT_ALTNAME_INVALID" ||
          errCode === "CERT_REVOKED" ||
          errCode === "CERT_UNTRUSTED" ||
          /ssl|tls|certificate|unable to verify/i.test(errMsg),
        errMsg,
        errCode,
      };
    };

    const firstClassification = classifyError(error);

    // 超时自动重试（使用更长的超时时间，处理跨国慢速站点）
    if (firstClassification.isTimeout) {
      try {
        const retryResponse = await requestHeadFollowingRedirects(url, config, preflightRetryTimeoutMs);
        const risks = describeProxyPreflightRisks(retryResponse.status, retryResponse.headers, {
          includeEmbedPolicyRisks: options.includeEmbedPolicyRisks
        });
        return {
          ok: true,
          normalizedUrl: url.href,
          finalUrl: retryResponse.finalUrl,
          status: retryResponse.status,
          responseHeaders: summarizeDiagnosticHeaders(retryResponse.headers),
          risks,
          diagnostics: buildPreflightDiagnostics(risks)
        };
      } catch (_retryError) {
        // 重试也失败了，继续使用原来的错误分类
      }
    }

    const { isTimeout, isDns, isTls, errMsg } = firstClassification;

    const riskCode = isTimeout
      ? "timeout"
      : isDns
        ? "dns_failure"
        : isTls
          ? "tls_error"
          : "preflight_failed";

    const riskMessage = isTimeout
      ? "预检请求超时，目标站点可能暂时不可用，请稍后重试"
      : isDns
        ? "目标站点 DNS 解析失败，请检查地址是否正确或稍后重试"
        : isTls
          ? "目标站点的 TLS/SSL 证书验证失败，代理无法建立安全连接，建议直接打开目标站点"
          : "导航前兼容预检失败，仍会尝试代理加载目标页面";

    const risks: ProxyPreflightRisk[] = [
      {
        code: riskCode,
        message: riskMessage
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
