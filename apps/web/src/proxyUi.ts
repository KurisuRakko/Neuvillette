import { getAllProfileHosts } from "./siteProfiles";

/**
 * 受限兼容站点列表，由 siteProfiles 中的配置自动生成，
 * 并追加非 profile 管理但已知受限的大型站点。
 */
const LIMITED_COMPAT_HOSTS = [
	...getAllProfileHosts(),
	// Google 家族服务（未独立建立 profile，但已知受限）
	"google.com",
	"gstatic.com",
	"googleusercontent.com",
	"googletagmanager.com",
	"googleapis.com",
	"recaptcha.net",
	"g.co",
	// 以下为已知存在严格 bot 检测的大型站点，暂未建立独立 profile
	"facebook.com",
	"instagram.com",
	"tiktok.com",
	"amazon.com",
	"netflix.com",
	"spotify.com",
	"cloudflare.com",
	"akamai.com",
];

const GOOGLE_HOSTS = ["google.com", "googleusercontent.com", "gstatic.com"];
const RECAPTCHA_HOSTS = ["recaptcha.net"];
const FULL_DUCKDUCKGO_HOSTS = ["duckduckgo.com", "www.duckduckgo.com"];
const LITE_DUCKDUCKGO_HOST = "lite.duckduckgo.com";
const X_LANDING_HOSTS = [
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
];
const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//;
const HOST_LIKE_PATTERN =
  /^(\[[^\]]+\]|localhost|\d{1,3}(?:\.\d{1,3}){3}|[^\s/]+\.[^\s/]+)(?::\d+)?(?:[/?#]|$)/i;

export const DEFAULT_PROXY_URL = "https://lite.duckduckgo.com/lite/";
export const PUBLIC_X_LANDING_URL = "https://x.com/home";
export const DEFAULT_PROXY_PLACEHOLDER = "Search with Neuvillette or enter a URL";
export const COMPATIBILITY_WARNING_PREFIX = "兼容提示：";
export const NAVIGATION_PREFLIGHT_PARAM = "compat_preflight";
export const INITIAL_TARGET_PARAM = "url";
export const PENDING_PROXY_TARGET_STORAGE_KEY =
  "neuvillette:pending-proxy-target";

export type GoogleChallengeInfo = {
  isChallenge: boolean;
  searchTerm: string | null;
  duckDuckGoUrl: string;
  originalUrl: string | null;
};

export type CompatibilityResponseInfo = {
  url: string;
  status: number;
  headers: [string, string][];
};

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

function parseHttpTargetUrl(url: string | null | undefined): URL | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;

  const parsed =
    parseUrl(trimmed) ||
    (HOST_LIKE_PATTERN.test(trimmed) ? parseUrl(`https://${trimmed}`) : null);
  if (!parsed) return null;

  return parsed.protocol === "http:" || parsed.protocol === "https:"
    ? parsed
    : null;
}

function parseDuckDuckGoRelativeTargetUrl(
  url: string,
  baseUrl?: string
): URL | null {
  if (!url.startsWith("/")) return null;

  const base = parseHttpTargetUrl(baseUrl);
  const baseHost = base?.hostname.toLowerCase();
  const isDuckDuckGoBase =
    baseHost === LITE_DUCKDUCKGO_HOST ||
    (baseHost ? FULL_DUCKDUCKGO_HOSTS.includes(baseHost) : false);
  if (!isDuckDuckGoBase) return null;

  try {
    return new URL(url, DEFAULT_PROXY_URL);
  } catch {
    return null;
  }
}

function parseAbsoluteHttpTargetUrl(url: string | null | undefined): URL | null {
  const parsed = parseUrl(url?.trim() || "");
  if (!parsed) return null;

  return parsed.protocol === "http:" || parsed.protocol === "https:"
    ? parsed
    : null;
}

function safeSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function hostMatches(host: string, domains: string[]): boolean {
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function readSearchTerm(url: URL): string | null {
  const query = url.searchParams.get("q")?.trim();
  if (query) return query;

  const textQuery = url.searchParams.get("text")?.trim();
  return textQuery || null;
}

function parseNestedUrl(value: string | null): URL | null {
  if (!value) return null;

  try {
    return new URL(value);
  } catch {
    try {
      return new URL(decodeURIComponent(value));
    } catch {
      return null;
    }
  }
}

function readDuckDuckGoRedirectTarget(url: URL): string | null {
  const nested = parseNestedUrl(url.searchParams.get("uddg"));
  if (!nested) return null;

  return nested.protocol === "http:" || nested.protocol === "https:"
    ? nested.href
    : null;
}

function isDuckDuckGoHomePath(pathname: string): boolean {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  return (
    normalizedPath === "/" ||
    normalizedPath === "/html" ||
    normalizedPath === "/lite"
  );
}

function isRootPath(pathname: string): boolean {
  return (pathname.replace(/\/+$/, "") || "/") === "/";
}

function canonicalizeXLandingUrl(url: string): string {
  const parsed = parseHttpTargetUrl(url);
  if (!parsed) return url;

  const host = parsed.hostname.toLowerCase();
  if (!X_LANDING_HOSTS.includes(host) || !isRootPath(parsed.pathname)) {
    return url;
  }

  // X/Twitter 的根路径容易在登录墙和首页间来回跳；默认入口直接指向主界面。
  return PUBLIC_X_LANDING_URL;
}

export function createDuckDuckGoSearchUrl(query: string): string {
  const url = new URL(DEFAULT_PROXY_URL);
  url.searchParams.set("q", query.trim());
  return url.href;
}

export function canonicalizeDuckDuckGoUrl(url: string, baseUrl?: string): string {
  const parsed =
    parseHttpTargetUrl(url) || parseDuckDuckGoRelativeTargetUrl(url, baseUrl);
  if (!parsed) return url;

  const host = parsed.hostname.toLowerCase();
  if (host === LITE_DUCKDUCKGO_HOST) {
    const query = readSearchTerm(parsed);
    if (query && isDuckDuckGoHomePath(parsed.pathname)) {
      return createDuckDuckGoSearchUrl(query);
    }
    return parsed.href;
  }

  if (!FULL_DUCKDUCKGO_HOSTS.includes(host)) {
    return url;
  }

  const redirectTarget = readDuckDuckGoRedirectTarget(parsed);
  if (redirectTarget) return redirectTarget;

  const query = readSearchTerm(parsed);
  if (query) return createDuckDuckGoSearchUrl(query);

  // 只把 DuckDuckGo 首页/搜索入口收敛到 Lite，避免误伤 /l/?uddg=... 等结果跳转路径。
  return isDuckDuckGoHomePath(parsed.pathname) ? DEFAULT_PROXY_URL : parsed.href;
}

export function canonicalizeProxyTargetUrl(
  url: string,
  baseUrl?: string
): string {
  const duckDuckGoUrl = canonicalizeDuckDuckGoUrl(url, baseUrl);
  return canonicalizeXLandingUrl(duckDuckGoUrl);
}

export function canonicalizeFrameReportedProxyUrl(
  url: string,
  baseUrl?: string
): string {
  const base = parseHttpTargetUrl(baseUrl);
  const trimmed = url.trim();
  const resolvedUrl =
    base && trimmed.startsWith("/") && !trimmed.startsWith("//")
      ? new URL(trimmed, base).href
      : url;

  // iframe 内部 SPA 自己上报的地址只能轻量规范化，不能把 X/Twitter 根路径
  // 再强行导航到 /home，否则目标站自己的 / <-> /home 路由会和壳层打架。
  return canonicalizeDuckDuckGoUrl(resolvedUrl, baseUrl);
}

export function readInitialTargetFromSearch(search: string): string | null {
  const target = new URLSearchParams(search).get(INITIAL_TARGET_PARAM);
  const parsed = parseAbsoluteHttpTargetUrl(target);
  return parsed ? canonicalizeProxyTargetUrl(parsed.href) : null;
}

export function decodeProxyPathTarget(pathname: string): string | null {
  if (!pathname.startsWith("/proxy/")) return null;

  for (const segment of pathname.split("/")) {
    const candidates = [segment];
    try {
      candidates.push(decodeURIComponent(segment));
    } catch {
      // URL 片段异常时跳过即可，后续片段仍可能包含真实目标。
    }

    for (const candidate of candidates) {
      const parsed = parseHttpTargetUrl(candidate);
      if (parsed) return parsed.href;
    }
  }

  return null;
}

export function createShellUrlForTarget(target: string, search = ""): string {
  const params = new URLSearchParams(search);
  params.set(INITIAL_TARGET_PARAM, target);
  return `/?${params.toString()}`;
}

export function writePendingProxyTarget(target: string): void {
  const storage = safeSessionStorage();
  if (!storage) return;

  const parsed = parseHttpTargetUrl(target);
  if (!parsed) {
    storage.removeItem(PENDING_PROXY_TARGET_STORAGE_KEY);
    return;
  }

  storage.setItem(PENDING_PROXY_TARGET_STORAGE_KEY, parsed.href);
}

export function readPendingProxyTarget(): string | null {
  const storage = safeSessionStorage();
  if (!storage) return null;

  const parsed = parseHttpTargetUrl(
    storage.getItem(PENDING_PROXY_TARGET_STORAGE_KEY)
  );
  if (!parsed) {
    storage.removeItem(PENDING_PROXY_TARGET_STORAGE_KEY);
    return null;
  }

  return parsed.href;
}

export function consumePendingProxyTarget(): string | null {
  const target = readPendingProxyTarget();
  safeSessionStorage()?.removeItem(PENDING_PROXY_TARGET_STORAGE_KEY);
  return target;
}

export function normalizeAddressInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return DEFAULT_PROXY_URL;

  if (URL_SCHEME_PATTERN.test(trimmed) || HOST_LIKE_PATTERN.test(trimmed)) {
    return canonicalizeProxyTargetUrl(trimmed);
  }

  return createDuckDuckGoSearchUrl(trimmed);
}

export function isLimitedCompatibilityUrl(url: string): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;

  const host = parsed.hostname.toLowerCase();
  return LIMITED_COMPAT_HOSTS.some(
    (limitedHost) => host === limitedHost || host.endsWith(`.${limitedHost}`)
  );
}

export function isFullDuckDuckGoUrl(url: string): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;

  const host = parsed.hostname.toLowerCase();
  return host === "duckduckgo.com" || host === "www.duckduckgo.com";
}

export function isDuckDuckGoLiteSearchUrl(url: string): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;

  return (
    parsed.hostname.toLowerCase() === "lite.duckduckgo.com" &&
    parsed.pathname.startsWith("/lite") &&
    Boolean(parsed.searchParams.get("q")?.trim())
  );
}

export function isRakkoSearchHomeUrl(url: string): boolean {
  const parsed = parseHttpTargetUrl(url);
  if (!parsed) return !url.trim();

  // 首页仅覆盖 DuckDuckGo Lite 空白页，不接管真实搜索结果页。
  return (
    parsed.hostname.toLowerCase() === LITE_DUCKDUCKGO_HOST &&
    isDuckDuckGoHomePath(parsed.pathname) &&
    !parsed.searchParams.get("q")?.trim()
  );
}

/**
 * @deprecated Use formatCompatibilityMessage from compatibility.ts instead.
 * 保留此函数以维持测试和旧代码兼容。
 */
export function createCompatibilityWarning(message: string): string {
  return `${COMPATIBILITY_WARNING_PREFIX}${message}`;
}

/**
 * @deprecated Use readCompatibilityMessage from compatibility.ts instead.
 */
export function readCompatibilityWarning(message: string): string | null {
  return message.startsWith(COMPATIBILITY_WARNING_PREFIX)
    ? message.slice(COMPATIBILITY_WARNING_PREFIX.length)
    : null;
}

export function shouldRunNavigationPreflight(search: string): boolean {
  // 正常浏览不主动预检，避免同一目标多一次请求而触发站点风控；需要诊断时显式打开。
  return new URLSearchParams(search).get(NAVIGATION_PREFLIGHT_PARAM) === "1";
}

function readHeader(headers: [string, string][], name: string): string {
  const normalizedName = name.toLowerCase();
  return headers
    .filter(([key]) => key.toLowerCase() === normalizedName)
    .map(([, value]) => value)
    .join(", ");
}

function isHtmlResponse(headers: [string, string][], status: number): boolean {
  const contentType = readHeader(headers, "content-type").toLowerCase();
  return (
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml") ||
    (!contentType && status >= 400)
  );
}

export function getCompatibilityWarningForResponse(
  response: CompatibilityResponseInfo
): string | null {
  const headers = response.headers;
  const status = response.status;
  const server = readHeader(headers, "server").toLowerCase();
  const cfMitigated = readHeader(headers, "cf-mitigated").toLowerCase();
  const xFrameOptions = readHeader(headers, "x-frame-options").toLowerCase();
  const csp = readHeader(headers, "content-security-policy").toLowerCase();
  const htmlResponse = isHtmlResponse(headers, status);
  const setCookie = readHeader(headers, "set-cookie").toLowerCase();

  if (
    cfMitigated.includes("challenge") ||
    (server.includes("cloudflare") && [403, 429, 503].includes(status))
  ) {
    return "目标站点正在进行 Cloudflare/浏览器验证，代理内可能无法通过，可尝试直接打开";
  }

  // Akamai Bot Manager
  if (
    server.includes("akamai") &&
    [403, 429].includes(status)
  ) {
    return "目标站点正在使用 Akamai 防护进行访问控制，代理内可能受限";
  }

  // Imperva/Incapsula
  if (
    server.includes("incapsula") ||
    /visid_incap_/i.test(setCookie)
  ) {
    return "目标站点正在使用 Imperva/Incapsula 安全防护，代理内可能被拦截";
  }

  // DataDome
  if (
    server.includes("datadome") ||
    readHeader(headers, "x-datadome").length > 0
  ) {
    return "目标站点正在使用 DataDome 反机器人防护，代理内可能被检测";
  }

  // PerimeterX / HUMAN Security
  if (
    server.includes("perimeterx") ||
    server.includes("human") ||
    readHeader(headers, "x-px").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 PerimeterX/HUMAN 反自动化防护，代理内可能受限";
    }
  }

  // Shape Security / F5
  if (
    server.includes("shape") ||
    readHeader(headers, "x-shape").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Shape/F5 安全防护，代理内可能被拦截";
    }
  }

  // Varnish / CacheWall
  if (
    server.includes("varnish") &&
    [403, 429].includes(status)
  ) {
    return "目标站点正在使用 Varnish 缓存层进行访问控制，代理内可能受限";
  }

  if (status === 429) {
    return "目标站点正在限流或怀疑自动化访问，代理内可能暂时不可用";
  }

  if (status === 401 || status === 403) {
    return "目标站点拒绝了代理请求，可能需要登录、地区/IP 验证或禁止代理访问";
  }

  if (status === 451) {
    return "目标站点因法律或地区限制拒绝访问，代理无法保证可用";
  }

  if ([500, 502, 503, 520, 521, 522, 523, 524].includes(status)) {
    return "目标站点或上游防护返回错误，代理内可能无法稳定打开";
  }

  // Amazon CloudFront / AWS WAF
  if (
    server.includes("cloudfront") ||
    readHeader(headers, "x-amz-cf-id").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 AWS/CloudFront 防护，代理内可能受限";
    }
  }

  // Fastly WAF
  if (server.includes("fastly") || readHeader(headers, "x-served-by").includes("fastly")) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Fastly 防护，代理内可能受限";
    }
  }

  // Sucuri / CloudProxy WAF
  if (
    server.includes("sucuri") ||
    server.includes("cloudproxy") ||
    readHeader(headers, "x-sucuri-id").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Sucuri 安全防护，代理内可能被拦截";
    }
  }

  // Reblaze / F5 / Barracuda WAF
  if (
    server.includes("reblaze") ||
    server.includes("barracuda") ||
    readHeader(headers, "x-barracuda").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Web 应用防火墙，代理内可能受限";
    }
  }

  if (htmlResponse && xFrameOptions) {
    return "目标站点声明限制 iframe 嵌入，若页面空白请使用直接打开";
  }

  if (htmlResponse && /\bframe-ancestors\b/.test(csp)) {
    return "目标站点设置了 frame-ancestors 嵌入策略，代理内可能显示不完整";
  }

  return null;
}

export function shouldSyncAddressFromFrame(
  isAddressEditing: boolean,
  frameUrl: string
): boolean {
  return (
    Boolean(frameUrl) &&
    !isAddressEditing &&
    !getGoogleChallengeInfo(frameUrl).isChallenge
  );
}

export function getGoogleChallengeInfo(url: string): GoogleChallengeInfo {
  const parsed = parseUrl(url);
  const fallback = {
    isChallenge: false,
    searchTerm: null,
    duckDuckGoUrl: DEFAULT_PROXY_URL,
    originalUrl: null
  };

  if (!parsed) return fallback;

  const host = parsed.hostname.toLowerCase();
  const isGoogleHost = hostMatches(host, GOOGLE_HOSTS);
  const isRecaptchaHost = hostMatches(host, RECAPTCHA_HOSTS);
  const pathAndQuery = `${parsed.pathname}${parsed.search}`.toLowerCase();
  const continueUrl = parseNestedUrl(parsed.searchParams.get("continue"));
  const searchTerm =
    readSearchTerm(continueUrl || parsed) || readSearchTerm(parsed);
  const isGoogleSorry = isGoogleHost && parsed.pathname.startsWith("/sorry");
  const isRecaptchaChallenge =
    (isGoogleHost || isRecaptchaHost) && pathAndQuery.includes("recaptcha");
  const isChallenge = isGoogleSorry || isRecaptchaChallenge;

  return {
    isChallenge,
    searchTerm,
    duckDuckGoUrl: searchTerm
      ? createDuckDuckGoSearchUrl(searchTerm)
      : DEFAULT_PROXY_URL,
    originalUrl: continueUrl?.href || null
  };
}
