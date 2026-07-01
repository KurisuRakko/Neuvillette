/**
 * transportHeaders — 代理传输层的请求/响应头处理。
 *
 * 从 scramjetTransport.ts 拆分出来（原文件接近 1000 行限制）。
 * 包含：
 *   - 响应头清理策略（sanitizeProxyResponseHeaders）
 *   - 请求头浏览器兼容补齐（withBrowserCompatibilityHeaders）
 *   - Bare 协议格式转换（toBareHeaders / toRawHeaders）
 *   - 资源类型推断与默认 Accept / Priority 生成
 *
 * 媒体资源头保留：
 *   sanitizeProxyResponseHeaders 接受可选的 isMedia 参数；
 *   对音视频资源保留 Content-Length 等分段下载必需的头，
 *   对 HTML/文本资源继续原有剥离策略。
 */
import type { RawHeaders } from "@mercuryworkshop/proxy-transports";
import { isMediaResourceUrl } from "./mediaResource";
import { matchSiteProfile } from "./siteProfiles";
import type { SiteHeaderProfile } from "./siteProfileTypes";
import {
  customUserAgentForMode,
  type AcceptLanguageMode,
  type UserAgentMode,
} from "./uiPreferences";

type BareHeaderRecord = Record<string, string | string[]>;
type BrowserUaBrand = {
  brand: string;
  version: string;
};
type BrowserUserAgentData = {
  brands?: readonly BrowserUaBrand[];
  mobile?: boolean;
  platform?: string;
};
type BrowserHeaderSource = {
  userAgent?: string;
  userAgentData?: BrowserUserAgentData;
  languages?: readonly string[];
  language?: string;
};
export type BrowserCompatibilityHeaderOptions = {
  remote?: URL;
  method?: string;
  webSocket?: boolean;
  appOrigin?: string;
  originRefererRewrite?: boolean;
  clientHints?: boolean;
  secFetchHeaders?: boolean;
  acceptLanguage?: AcceptLanguageMode;
  userAgentMode?: UserAgentMode;
  mediaRangeHeaders?: boolean;
  /** 站点级请求头配置文件 */
  headerProfile?: SiteHeaderProfile | null;
};

const fallbackUserAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

/**
 * 响应头分类处理策略：
 *
 * 【必须剥离】阻止 Scramjet 注入或 iframe 嵌入的头：
 *   CSP 系列、X-Frame-Options — 否则代理页面无法运行。
 *
 * 【必须剥离】传输层头（经过代理后语义不再适用）：
 *   Connection, Content-Encoding, Content-Length, Keep-Alive, TE, Trailer,
 *   Transfer-Encoding, Upgrade, Proxy-Authenticate, Proxy-Authorization。
 *
 * 【必须剥离】全源策略头（多站点共享代理源，一个站点的策略会污染所有站点）：
 *   COEP, COOP, CORP, Clear-Site-Data, Strict-Transport-Security,
 *   Origin-Agent-Cluster, NEL, Report-To, Reporting-Endpoints。
 *
 * 【放行】资源级头（不影响跨站点隔离，对功能和性能有益）：
 *   ETag, Last-Modified, Content-Digest, Digest, Content-MD5,
 *   Permissions-Policy, Feature-Policy。
 *
 * 【媒体资源特殊处理】Content-Length 等传输层头在媒体分段请求中
 *   属于单次响应级别，不存在跨站污染问题，且音视频 seeking/分段下载必需。
 */
const proxyBlockedResponseHeaders = new Set([
  // -- 阻止注入/嵌入（必须剥离）--
  "content-security-policy",
  "content-security-policy-report-only",
  "x-content-security-policy",
  "x-webkit-csp",
  "x-frame-options",
  "allow-csp-from", // 替代 X-Frame-Options 的机制，代理场景下不适用

  // -- 传输层（经过代理后无意义）--
  "connection",
  // Bare 客户端读取的 body 已经过浏览器 fetch 解码，最终响应不可再声明上游编码。
  "content-encoding",
  "content-length",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "proxy-authenticate",
  "proxy-authorization",

  // -- 全源策略（多站点共享代理源，会互相污染）--
  "clear-site-data",
  "cross-origin-embedder-policy",
  "cross-origin-embedder-policy-report-only",
  "cross-origin-opener-policy",
  "cross-origin-opener-policy-report-only",
  "cross-origin-resource-policy",
  "strict-transport-security",
  "origin-agent-cluster",
  "nel",
  "report-to",
  "reporting-endpoints",
  "expect-ct",
  "public-key-pins",
  "public-key-pins-report-only",

  // -- 跨源资源策略（可能干扰代理页面的子资源加载）--
  "referrer-policy",
  "permissions-policy",
  "feature-policy",
  "x-content-type-options",
  "timing-allow-origin",
  "x-download-options",
  "x-permitted-cross-domain-policies",
  "x-dns-prefetch-control",

  // -- 旧版安全头（代理环境中语义不再适用，可能错误拦截资源）--
  "x-xss-protection",
  "x-robots-tag",
  "critical-ch", // 导致浏览器重试请求以获取关键 Client Hints，代理中可能死循环
  "accept-ch", // 服务端请求的 Client Hints，代理层已统一发送

  // -- CORS 响应头（目标源设置的 CORS 策略对代理源无意义）--
  "access-control-allow-origin",
  "access-control-allow-credentials",
  "access-control-allow-methods",
  "access-control-allow-headers",
  "access-control-expose-headers",
  "access-control-max-age",
]);

const refererSubresourceDestinations = new Set([
  "audio", "embed", "font", "image", "manifest", "object",
  "script", "serviceworker", "sharedworker", "style",
  "track", "video", "worker", "xslt",
]);

/** if-range 仅在无 Range 请求头时才剥离（保留媒体 seeking 功能）。 */
const rangeConditionalHeaders = new Set(["if-range"]);
const mediaRangeResponseHeaders = new Set([
  "accept-ranges",
  "content-length",
  "content-range",
]);

const proxyOwnedRequestHeaders = new Set([
  "accept-encoding", "connection", "content-length",
  "forwarded", "host", "keep-alive",
  "proxy-authenticate", "proxy-authorization", "proxy-connection",
  "sec-websocket-accept", "sec-websocket-extensions",
  "sec-websocket-key", "sec-websocket-protocol", "sec-websocket-version",
  "te", "trailer", "transfer-encoding", "upgrade", "via",
  "x-forwarded-for", "x-forwarded-host",
  "x-forwarded-port", "x-forwarded-proto",
]);

// ============ 格式转换 ============

export function toBareHeaders(headers: RawHeaders): BareHeaderRecord {
  const output: BareHeaderRecord = {};
  for (const [key, value] of headers) {
    const existing = output[key];
    if (Array.isArray(existing)) {
      existing.push(value);
    } else if (typeof existing === "string") {
      output[key] = [existing, value];
    } else {
      output[key] = value;
    }
  }
  return output;
}

export function toRawHeaders(headers: unknown): RawHeaders {
  if (Array.isArray(headers)) {
    return headers.flatMap(([key, value]) =>
      Array.isArray(value)
        ? value.map((item) => [String(key), String(item)] as [string, string])
        : [[String(key), String(value)] as [string, string]]
    );
  }
  if (!headers || typeof headers !== "object") return [];
  return Object.entries(headers as BareHeaderRecord).flatMap(([key, value]) =>
    Array.isArray(value)
      ? value.map((item) => [key, String(item)] as [string, string])
      : [[key, String(value)] as [string, string]]
  );
}

// ============ 响应头清理 ============

export type SanitizeOptions = {
  /** 是否为音视频媒体资源（保留 Content-Length 等分段下载必需的头） */
  isMedia?: boolean;
  /** 关闭后媒体响应也按普通页面剥离传输层头，便于排查少数异常站点。 */
  mediaRangeHeaders?: boolean;
};

/**
 * 清理代理响应头。
 * 对 HTML/文本响应剥离所有策略头；
 * 对媒体资源保留 Content-Length 等分段下载必需的头。
 */
export function sanitizeProxyResponseHeaders(
  headers: RawHeaders,
  options: SanitizeOptions = {},
): RawHeaders {
  const { isMedia = false, mediaRangeHeaders = true } = options;
  return headers.filter(([key]) => {
    const normalizedKey = key.toLowerCase();
    if (isMedia && !mediaRangeHeaders && mediaRangeResponseHeaders.has(normalizedKey)) {
      return false;
    }
    if (!proxyBlockedResponseHeaders.has(normalizedKey)) return true;
    // 媒体资源：保留 Content-Length（音视频分段下载/seeking 必需）
    if (isMedia && mediaRangeHeaders && normalizedKey === "content-length") {
      return true;
    }
    return false;
  });
}

// ============ 请求头工具 ============

export function hasHeader(headers: RawHeaders, name: string): boolean {
  const normalizedName = name.toLowerCase();
  return headers.some(([key]) => key.toLowerCase() === normalizedName);
}

export function readRawHeader(headers: RawHeaders, name: string): string {
  const normalizedName = name.toLowerCase();
  return headers
    .filter(([key]) => key.toLowerCase() === normalizedName)
    .map(([, value]) => value)
    .join(", ");
}

export function readFirstRawHeader(headers: RawHeaders, name: string): string | null {
  const normalizedName = name.toLowerCase();
  return headers.find(([key]) => key.toLowerCase() === normalizedName)?.[1] || null;
}

function replaceRawHeader(headers: RawHeaders, name: string, value: string): void {
  const normalizedName = name.toLowerCase();
  let replaced = false;
  for (let index = 0; index < headers.length; index += 1) {
    if (headers[index][0].toLowerCase() !== normalizedName) continue;
    if (!replaced) {
      headers[index] = [headers[index][0], value];
      replaced = true;
      continue;
    }
    headers.splice(index, 1);
    index -= 1;
  }
}

// ============ 浏览器特征读取 ============

function currentBrowserHeaderSource(): BrowserHeaderSource {
  const navigatorWithUaData = globalThis.navigator as
    | (Navigator & { userAgentData?: BrowserUserAgentData })
    | undefined;
  return {
    userAgent: globalThis.navigator?.userAgent,
    userAgentData: navigatorWithUaData?.userAgentData,
    languages: globalThis.navigator?.languages,
    language: globalThis.navigator?.language,
  };
}

function currentAppOrigin(): string | null {
  return globalThis.location?.origin || null;
}

function browserHeaderSourceForMode(
  source: BrowserHeaderSource,
  mode: UserAgentMode | undefined
): BrowserHeaderSource {
  const customUserAgent = customUserAgentForMode(mode || "browser");
  if (!customUserAgent) return source;

  return {
    ...source,
    userAgent: customUserAgent,
    // Firefox 预设不应继续暴露 Chromium 的 Sec-CH-UA 数据。
    userAgentData: undefined,
  };
}

// ============ Accept-Language / Client Hints ============

function formatAcceptLanguage(source: BrowserHeaderSource): string {
  const languages =
    source.languages && source.languages.length > 0
      ? source.languages
      : source.language
        ? [source.language]
        : ["en-US", "en"];
  return languages.slice(0, 8).map((language, index) => {
    if (index === 0) return language;
    const q = Math.max(0.1, 1.0 - index * 0.1);
    return `${language};q=${q.toFixed(1)}`;
  }).join(",");
}

function acceptLanguageForMode(
  mode: AcceptLanguageMode,
  source: BrowserHeaderSource
): string | null {
  switch (mode) {
    case "zh-CN":
      return "zh-CN,zh;q=0.9,en;q=0.8";
    case "en-US":
      return "en-US,en;q=0.9";
    case "none":
      return null;
    case "browser":
      return formatAcceptLanguage(source);
  }
}

function escapeClientHintValue(value: string): string {
  return value.replace(/["\\]/g, "");
}

function chromeMajorVersion(userAgent: string): string | null {
  return userAgent.match(/\b(?:Chrome|Chromium|Edg)\/(\d+)/)?.[1] || null;
}

function inferClientHintPlatform(userAgent: string): string {
  if (/Mac OS X|Macintosh/i.test(userAgent)) return "macOS";
  if (/Windows/i.test(userAgent)) return "Windows";
  if (/Android/i.test(userAgent)) return "Android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iOS";
  if (/Linux/i.test(userAgent)) return "Linux";
  return "Unknown";
}

function formatSecChUa(source: BrowserHeaderSource): string | null {
  const brands = source.userAgentData?.brands?.filter(
    (brand) => brand.brand && brand.version
  );
  if (brands?.length) {
    return brands
      .map((brand) =>
        `"${escapeClientHintValue(brand.brand)}";v="${escapeClientHintValue(brand.version)}"`)
      .join(", ");
  }
  const version = chromeMajorVersion(source.userAgent || fallbackUserAgent);
  if (!version) return null;
  return `"Chromium";v="${version}", "Google Chrome";v="${version}", "Not-A.Brand";v="99"`;
}

// ============ 资源目标推断 ============

function isGenericAcceptHeader(accept: string): boolean {
  const values = accept.split(",").map((part) => part.split(";")[0]?.trim()).filter(Boolean);
  return values.length === 0 || values.every((value) => value === "*/*");
}

function inferRequestDestinationFromUrl(remote: URL | undefined): string {
  const path = remote?.pathname.toLowerCase() || "";
  if (/\.(?:css)$/.test(path)) return "style";
  if (/(^|\/)(?:sw|service-worker)\.js$/.test(path)) return "serviceworker";
  if (/(^|\/|\.)(?:worker|worklet)\.(?:js|mjs)$/.test(path)) return "worker";
  if (/\.(?:js|mjs|cjs)$/.test(path)) return "script";
  if (/\.(?:avif|bmp|gif|ico|jpeg|jpg|png|svg|tif|tiff|webp)$/.test(path)) return "image";
  if (/\.(?:eot|otf|ttf|woff|woff2)$/.test(path)) return "font";
  if (/\.(?:aac|flac|m4a|mp3|oga|ogg|opus|wav|weba)$/.test(path)) return "audio";
  if (/\.(?:vtt)$/.test(path)) return "track";
  if (/\.(?:webmanifest)$/.test(path)) return "manifest";
  if (/\.(?:wasm)$/.test(path)) return "empty";
  if (/\.(?:json|map)$/.test(path)) return "empty";
  if (remote && isMediaResourceUrl(remote, matchSiteProfile(remote.hostname))) {
    return "video";
  }
  if (/\.(?:3g2|3gp|f4v|flv|m3u8|m4v|mkv|mov|mp4|ogv|webm|mpd|m4s|ts)$/.test(path)) return "video";
  return "";
}

function inferRequestDestination(headers: RawHeaders, remote?: URL): string {
  const destination = readRawHeader(headers, "sec-fetch-dest").toLowerCase();
  const accept = readRawHeader(headers, "accept").toLowerCase();
  if (destination) return destination;
  if (accept.includes("text/html") || accept.includes("application/xhtml")) return "document";
  if (accept.includes("text/css")) return "style";
  if (accept.includes("text/javascript") || accept.includes("application/javascript")) return "script";
  if (accept.includes("image/")) return "image";
  if (accept.includes("font/")) return "font";
  if (accept.includes("audio/")) return "audio";
  if (accept.includes("video/")) return "video";
  if (accept.includes("text/vtt")) return "track";
  if (accept.includes("application/manifest+json")) return "manifest";
  if (
    accept.includes("application/json") ||
    accept.includes("application/problem+json") ||
    accept.includes("application/wasm") ||
    accept.includes("text/event-stream") ||
    accept.includes("application/x-ndjson")
  ) return "empty";
  if (!accept || isGenericAcceptHeader(accept)) return inferRequestDestinationFromUrl(remote);
  return "";
}

function isYouTubeSabrFetch(remote: URL | undefined, method: string | undefined): boolean {
  if (!remote) return false;
  const normalizedMethod = (method || "GET").toUpperCase();
  if (normalizedMethod === "GET" || normalizedMethod === "HEAD") return false;
  const hostname = remote.hostname.toLowerCase();
  return hostname.endsWith(".googlevideo.com") &&
    remote.pathname.toLowerCase().includes("videoplayback") &&
    (remote.searchParams.get("sabr") === "1" || remote.searchParams.get("rqh") === "1");
}

/** 检测是否为 YouTube 视频流请求（包括常规 GET videoplayback 和 SABR POST）。
 *  googlevideo.com 要求 Referer 为 https://www.youtube.com/，否则返回 403。 */
function isYouTubeVideoFetch(remote: URL | undefined): boolean {
  if (!remote) return false;
  const hostname = remote.hostname.toLowerCase();
  return hostname.endsWith(".googlevideo.com") &&
    remote.pathname.toLowerCase().includes("videoplayback");
}

function defaultAcceptForDestination(destination: string): string {
  switch (destination) {
    case "document":
      return "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7";
    case "style": return "text/css,*/*;q=0.1";
    case "image": return "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
    case "font": return "application/font-woff2,application/font-woff,*/*;q=0.1";
    case "serviceworker":
    case "worker":
      return "*/*";
    case "audio": case "video": return "*/*";
    case "track": return "text/vtt,*/*;q=0.1";
    case "manifest": return "application/manifest+json,*/*;q=0.1";
    default: return "*/*";
  }
}

function defaultFetchModeForDestination(destination: string): string {
  switch (destination) {
    case "serviceworker": case "worker": return "same-origin";
    case "empty": case "font": case "manifest": return "cors";
    default: return "no-cors";
  }
}

function defaultPriorityForDestination(destination: string): string {
  switch (destination) {
    case "document": return "u=0, i";
    case "empty": case "font": case "manifest": case "script": case "style": return "u=1, i";
    case "image": return "u=2, i";
    case "audio": case "track": case "video": return "u=4, i";
    default: return "u=1, i";
  }
}

// ============ Referer / Origin 计算 ============

function originReferer(remote: URL | undefined): string | null {
  if (!remote || !["http:", "https:"].includes(remote.protocol)) return null;
  return `${remote.origin}/`;
}

function targetOrigin(remote: URL | undefined): string | null {
  if (!remote) return null;
  if (remote.protocol === "http:" || remote.protocol === "https:") return remote.origin;
  if (remote.protocol === "ws:") return `http://${remote.host}`;
  if (remote.protocol === "wss:") return `https://${remote.host}`;
  return null;
}

function headerValueOrigin(value: string): string | null {
  try { return new URL(value).origin; } catch { return null; }
}

function shouldRewriteAppOriginHeader(
  headers: RawHeaders, name: string, appOrigin: string | null
): boolean {
  if (!appOrigin) return false;
  const value = readFirstRawHeader(headers, name);
  return value ? headerValueOrigin(value) === appOrigin : false;
}

function shouldAddOrigin(method: string | undefined, webSocket: boolean | undefined): boolean {
  if (webSocket) return true;
  return (method || "GET").toUpperCase() !== "GET" && (method || "GET").toUpperCase() !== "HEAD";
}

// ============ 主入口：补全浏览器兼容请求头 ============

export function withBrowserCompatibilityHeaders(
  headers: RawHeaders,
  source: BrowserHeaderSource = currentBrowserHeaderSource(),
  options: BrowserCompatibilityHeaderOptions = {}
): RawHeaders {
  const headerSource = browserHeaderSourceForMode(
    source,
    options.userAgentMode
  );
  const mediaRangeHeaders = options.mediaRangeHeaders ?? true;
  const hasRangeHeader = hasHeader(headers, "range");
  const nextHeaders = headers.filter(([key]) => {
    const normalizedKey = key.toLowerCase();
    if (!mediaRangeHeaders && normalizedKey === "range") return false;
    if (!mediaRangeHeaders && rangeConditionalHeaders.has(normalizedKey)) {
      return false;
    }
    if (proxyOwnedRequestHeaders.has(normalizedKey)) return false;
    if (rangeConditionalHeaders.has(normalizedKey) && !hasRangeHeader) return false;
    return true;
  });

  const youtubeSabrFetch = isYouTubeSabrFetch(options.remote, options.method);
  /** YouTube 视频流请求（包括常规 GET 和 SABR POST），Referer/Origin 需指向 youtube.com */
  const youtubeVideoFetch = isYouTubeVideoFetch(options.remote);
  const destination = youtubeSabrFetch
    ? "empty"
    : inferRequestDestination(nextHeaders, options.remote);
  const documentLike = destination === "document";
  const appOrigin = options.appOrigin || currentAppOrigin();

  if (!hasHeader(nextHeaders, "user-agent")) {
    nextHeaders.push(["User-Agent", headerSource.userAgent || fallbackUserAgent]);
  }
  if (!hasHeader(nextHeaders, "accept")) {
    nextHeaders.push(["Accept", defaultAcceptForDestination(destination)]);
  }
  const acceptLanguageMode = options.acceptLanguage ?? "browser";
  const acceptLanguage = acceptLanguageForMode(acceptLanguageMode, headerSource);
  if (acceptLanguage && !hasHeader(nextHeaders, "accept-language")) {
    nextHeaders.push(["Accept-Language", acceptLanguage]);
  }
  if (!options.webSocket && !hasHeader(nextHeaders, "priority")) {
    nextHeaders.push(["Priority", defaultPriorityForDestination(destination)]);
  }

  // Client Hints
  const secChUa = formatSecChUa(headerSource);
  if (options.clientHints ?? true) {
    if (secChUa && !hasHeader(nextHeaders, "sec-ch-ua")) {
      nextHeaders.push(["Sec-CH-UA", secChUa]);
    }
    if ((secChUa || hasHeader(nextHeaders, "sec-ch-ua")) && !hasHeader(nextHeaders, "sec-ch-ua-mobile")) {
      // userAgentData 不可用时（非 Chrome 浏览器），从 UA 字符串嗅探移动端标识
      const isMobile = headerSource.userAgentData?.mobile
        ?? /Mobi|Android|iPhone|iPad|iPod/i.test(headerSource.userAgent || "");
      nextHeaders.push(["Sec-CH-UA-Mobile", isMobile ? "?1" : "?0"]);
    }
    if ((secChUa || hasHeader(nextHeaders, "sec-ch-ua")) && !hasHeader(nextHeaders, "sec-ch-ua-platform")) {
      nextHeaders.push(["Sec-CH-UA-Platform", `"${escapeClientHintValue(
        headerSource.userAgentData?.platform || inferClientHintPlatform(headerSource.userAgent || fallbackUserAgent))}"`]);
    }
    if (secChUa && !hasHeader(nextHeaders, "sec-ch-ua-arch")) {
      const ua = (headerSource.userAgent || fallbackUserAgent).toLowerCase();
      nextHeaders.push(["Sec-CH-UA-Arch", `"${/arm|aarch64|android/i.test(ua) ? "arm" : "x86"}"`]);
    }
    if (secChUa && !hasHeader(nextHeaders, "sec-ch-ua-bitness")) {
      nextHeaders.push(["Sec-CH-UA-Bitness", "\"64\""]);
    }
    // === 补充 Client Hints（完整 Chrome 兼容） ===

    // Sec-CH-UA-Full-Version-List — 新版格式，提供完整的版本号而非 major-only
    if (secChUa && !hasHeader(nextHeaders, "sec-ch-ua-full-version-list")) {
      const fullVersion = headerSource.userAgent?.match(/\b(?:Chrome|Chromium|Edg)\/(\d+\.\d+\.\d+\.\d+)/)?.[1] || "134.0.6998.0";
      const escapedFull = escapeClientHintValue(fullVersion);
      nextHeaders.push(["Sec-CH-UA-Full-Version-List", `"Chromium";v="${escapedFull}", "Google Chrome";v="${escapedFull}", "Not-A.Brand";v="99.0.0.0"`]);
    }

    // Sec-CH-UA-Platform-Version — 提供操作系统版本
    if ((secChUa || hasHeader(nextHeaders, "sec-ch-ua")) && !hasHeader(nextHeaders, "sec-ch-ua-platform-version")) {
      const ua = (headerSource.userAgent || fallbackUserAgent).toLowerCase();
      let platformVersion = '"10.0.0"'; // Windows 默认
      if (/mac os x|macintosh/i.test(ua)) platformVersion = '"10.15.7"';
      else if (/linux/i.test(ua) && !/android/i.test(ua)) platformVersion = '"6.1.0"';
      else if (/android/i.test(ua)) {
        const androidVer = ua.match(/android (\d+)/)?.[1] || "13";
        platformVersion = `"${androidVer}.0.0"`;
      } else if (/iphone|ipad|ipod/i.test(ua)) platformVersion = '"16.0.0"';
      nextHeaders.push(["Sec-CH-UA-Platform-Version", platformVersion]);
    }

    // Sec-CH-UA-Model — 非移动设备时为空
    if ((secChUa || hasHeader(nextHeaders, "sec-ch-ua")) && !hasHeader(nextHeaders, "sec-ch-ua-model")) {
      const isMobile = headerSource.userAgentData?.mobile
        ?? /Mobi|Android|iPhone|iPad|iPod/i.test(headerSource.userAgent || "");
      nextHeaders.push(["Sec-CH-UA-Model", isMobile ? '""' : '""']);
    }

    // Sec-CH-UA-WoW64 — Windows on Windows64 标识（x86 仿真）
    if (secChUa && !hasHeader(nextHeaders, "sec-ch-ua-wow64")) {
      nextHeaders.push(["Sec-CH-UA-WoW64", "?0"]);
    }

    // Device-Memory — 与 navigator.deviceMemory 一致
    if (secChUa && !hasHeader(nextHeaders, "device-memory")) {
      nextHeaders.push(["Device-Memory", "8"]);
    }

    // Sec-CH-Prefers-Color-Scheme — 随系统主题
    if (secChUa && !hasHeader(nextHeaders, "sec-ch-prefers-color-scheme")) {
      const prefersDark = typeof globalThis.matchMedia === "function"
        && globalThis.matchMedia("(prefers-color-scheme: dark)").matches;
      nextHeaders.push(["Sec-CH-Prefers-Color-Scheme", prefersDark ? '"dark"' : '"light"']);
    }

    // Sec-CH-Prefers-Reduced-Motion
    if (
      (secChUa || hasHeader(nextHeaders, "sec-ch-ua")) &&
      !hasHeader(nextHeaders, "sec-ch-prefers-reduced-motion")
    ) {
      nextHeaders.push(["Sec-CH-Prefers-Reduced-Motion", '"reduce"']);
    }

    // Sec-CH-Viewport-Height — 以 CSS 像素为单位
    if (secChUa && !hasHeader(nextHeaders, "sec-ch-viewport-height")) {
      const vh = typeof globalThis.innerHeight === "number" ? String(globalThis.innerHeight) : "720";
      nextHeaders.push(["Sec-CH-Viewport-Height", vh]);
    }

    // Save-Data — 通常为关闭
    if (secChUa && !hasHeader(nextHeaders, "save-data")) {
      nextHeaders.push(["Save-Data", "off"]);
    }
  }

  // Referer — YouTube 视频流请求需要指向 youtube.com，否则 googlevideo CDN 返回 403
  const referer = youtubeVideoFetch
    ? "https://www.youtube.com/"
    : originReferer(options.remote);
  if (options.originRefererRewrite ?? true) {
    if (referer && shouldRewriteAppOriginHeader(nextHeaders, "referer", appOrigin)) {
      replaceRawHeader(nextHeaders, "referer", referer);
    }
    if (
      referer &&
      (refererSubresourceDestinations.has(destination) || youtubeVideoFetch) &&
      !hasHeader(nextHeaders, "referer")
    ) {
      nextHeaders.push(["Referer", referer]);
    }

    // Origin — YouTube 视频流请求需要指向 youtube.com
    const origin = youtubeVideoFetch
      ? "https://www.youtube.com"
      : targetOrigin(options.remote);
    if (origin && shouldRewriteAppOriginHeader(nextHeaders, "origin", appOrigin)) {
      replaceRawHeader(nextHeaders, "origin", origin);
    }
    if (origin && shouldAddOrigin(options.method, options.webSocket) && !hasHeader(nextHeaders, "origin")) {
      nextHeaders.push(["Origin", origin]);
    }
  }

  // Sec-Fetch-* 头
  if (!(options.secFetchHeaders ?? true)) {
    return nextHeaders;
  }

  if (options.webSocket) {
    if (!hasHeader(nextHeaders, "sec-fetch-dest")) nextHeaders.push(["Sec-Fetch-Dest", "websocket"]);
    if (!hasHeader(nextHeaders, "sec-fetch-mode")) nextHeaders.push(["Sec-Fetch-Mode", "websocket"]);
    if (!hasHeader(nextHeaders, "sec-fetch-site")) nextHeaders.push(["Sec-Fetch-Site", "same-origin"]);
  } else if (!documentLike) {
    const fetchDestination = destination || "empty";
    if (!hasHeader(nextHeaders, "sec-fetch-dest")) nextHeaders.push(["Sec-Fetch-Dest", fetchDestination]);
    if (!hasHeader(nextHeaders, "sec-fetch-mode")) nextHeaders.push(["Sec-Fetch-Mode", defaultFetchModeForDestination(fetchDestination)]);
    if (!hasHeader(nextHeaders, "sec-fetch-site")) nextHeaders.push(["Sec-Fetch-Site", "same-origin"]);
  }

  if (documentLike) {
    if (!hasHeader(nextHeaders, "upgrade-insecure-requests")) nextHeaders.push(["Upgrade-Insecure-Requests", "1"]);
    if (!hasHeader(nextHeaders, "sec-fetch-dest")) nextHeaders.push(["Sec-Fetch-Dest", "document"]);
    if (!hasHeader(nextHeaders, "sec-fetch-mode")) nextHeaders.push(["Sec-Fetch-Mode", "navigate"]);
    if (!hasHeader(nextHeaders, "sec-fetch-site")) nextHeaders.push(["Sec-Fetch-Site", "cross-site"]);
    if (!hasHeader(nextHeaders, "sec-fetch-user")) nextHeaders.push(["Sec-Fetch-User", "?1"]);
  }

  // ── 站点级请求头微调 ──
  const profile = options.headerProfile || null;
  if (profile) {
    // DataDome/PerimeterX 有时会检测 Client Hints 头来判断是否是真实 Chrome
    if (profile.disableClientHints) {
      for (let i = nextHeaders.length - 1; i >= 0; i--) {
        if (/^sec-ch-ua/i.test(nextHeaders[i][0])) {
          nextHeaders.splice(i, 1);
        }
      }
    }

    // 站点特定的 Accept-Language
    if (profile.acceptLanguage) {
      const newAL = acceptLanguageForMode(profile.acceptLanguage, headerSource);
      if (newAL) {
        // 替换现有的 Accept-Language
        let found = false;
        for (const h of nextHeaders) {
          if (h[0].toLowerCase() === "accept-language") {
            h[1] = newAL;
            found = true;
            break;
          }
        }
        if (!found) {
          nextHeaders.push(["Accept-Language", newAL]);
        }
      }
    }

    // 站点特定的 Accept
    if (profile.acceptOverride) {
      for (const h of nextHeaders) {
        if (h[0].toLowerCase() === "accept") {
          h[1] = profile.acceptOverride;
          break;
        }
      }
    }

    // 禁用 Sec-Fetch 头
    if (profile.disableSecFetch) {
      for (let i = nextHeaders.length - 1; i >= 0; i--) {
        if (/^sec-fetch-/i.test(nextHeaders[i][0])) {
          nextHeaders.splice(i, 1);
        }
      }
    }

    // 强制 Origin
    if (profile.forceOrigin) {
      const origin = targetOrigin(options.remote);
      if (origin && !hasHeader(nextHeaders, "origin")) {
        nextHeaders.push(["Origin", origin]);
      }
    }

    // 特定 Referer
    if (profile.refererOverride) {
      replaceRawHeader(nextHeaders, "referer", profile.refererOverride);
    }
  }

  return nextHeaders;
}
