/**
 * 受限兼容站点列表。
 *
 * 仅包含已知存在严格 bot 检测/验证码挑战的高风险站点。
 * 注意：此列表不自动从 siteProfiles 派生——热门站点 profile
 * 用于资源识别和诊断提示，不代表站点存在风控限制。
 * 只在此列表中显式声明的域名才会触发 limited-compat UI 提醒。
 */
const LIMITED_COMPAT_HOSTS = [
	// Google 家族（搜索 + reCAPTCHA + CDN）
	"google.com",
	"gstatic.com",
	"googleapis.com",
	"googleusercontent.com",
	"googletagmanager.com",
	"recaptcha.net",
	"g.co",
	// YouTube（Google 旗下，共用风控体系）
	"youtube.com",
	"youtu.be",
	"googlevideo.com",
	"ytimg.com",
	"ggpht.com",
	// X / Twitter
	"twitter.com",
	"x.com",
	"twimg.com",
	// Meta 家族
	"facebook.com",
	"fbcdn.net",
	"instagram.com",
	"cdninstagram.com",
	// 字节跳动
	"tiktok.com",
	"tiktokcdn.com",
	"byteoversea.com",
	"ibytedtos.com",
	// 电商
	"amazon.com",
	"media-amazon.com",
	"ssl-images-amazon.com",
	// 流媒体 / 未建立独立 profile 的高风险站点
	"netflix.com",
	"spotify.com",
	// DuckDuckGo 完整版（JS 大量 bot 检测），Lite 版在 isLimitedCompatibilityUrl 中排除
	"duckduckgo.com",
	// 流媒体 / 未建立独立 profile 的高风险站点
	"netflix.com",
	"spotify.com",
	// CDN / WAF 供应商（自身域也可能触发挑战）
	"cloudflare.com",
	"akamai.com",
	// 新增：Neuvillette Analyzer 发现的高风险域名
	"temu.com",
	"shein.com",
	"wayfair.com",
	"coupang.com",
	"rakuten.co.jp",
	"binance.com",
	"kraken.com",
	"airbnb.com",
	"booking.com",
	"expedia.com",
	"chatgpt.com",
	"character.ai",
	"perplexity.ai",
	"wsj.com",
	"glassdoor.com",
	"monster.com",
	"careerbuilder.com",
	"zillow.com",
	"webmd.com",
	"mayoclinic.org",
	"bestbuy.com",
	"homedepot.com",
	"costco.com",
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

export const DEFAULT_PROXY_URL = "https://www.google.com/";
export const RAKKO_HOME_URL = "https://neuvillette.static.rakko.cn/";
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

export type SecurityBlockedNavigation = {
  url: string;
  hostname: string;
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
    return new URL(url, "https://lite.duckduckgo.com/lite/");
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

function normalizeHostPattern(pattern: string): string {
  return pattern.trim().replace(/\.$/, "").toLowerCase();
}

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[(.*)\]$/, "$1").replace(/\.$/, "").toLowerCase();
}

export function hostMatchesSecurityBlockedPattern(
  hostname: string,
  patterns: readonly string[]
): boolean {
  const host = normalizeHostname(hostname);
  return patterns.map(normalizeHostPattern).filter(Boolean).some((pattern) => {
    if (pattern === "*") return true;
    if (pattern.startsWith("*.")) {
      const suffix = pattern.slice(2);
      return host !== suffix && host.endsWith(`.${suffix}`);
    }
    return host === pattern;
  });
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
  const url = new URL("https://lite.duckduckgo.com/lite/");
  url.searchParams.set("q", query.trim());
  return url.href;
}

/** 根据用户设置的搜索引擎构造搜索 URL。 */
export function createSearchUrl(query: string): string {
  // 直接从 localStorage 读取，避免 React 状态线程传导
  let searchEngine = "google";
  try {
    const storage = globalThis.localStorage;
    if (storage) {
      const raw = storage.getItem("neuvillette:advanced-compatibility");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && (parsed as Record<string, unknown>).searchEngine) {
          searchEngine = String((parsed as Record<string, unknown>).searchEngine);
        }
      }
    }
  } catch {
    // 无法读取设置时回退到默认搜索引擎
  }

  const trimmed = query.trim();
  if (searchEngine === "ddg-lite" || searchEngine === "duckduckgo") {
    const url = new URL("https://lite.duckduckgo.com/lite/");
    url.searchParams.set("q", trimmed);
    return url.href;
  }
  // 默认 Google，避免没有设置时又回到 DuckDuckGo。
  const url = new URL("https://www.google.com/search");
  url.searchParams.set("q", trimmed);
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
  return isDuckDuckGoHomePath(parsed.pathname) ? "https://lite.duckduckgo.com/lite/" : parsed.href;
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

function readShellParamTarget(value: string): string | null {
  if (!value.startsWith("?")) return null;
  return new URLSearchParams(value).get(INITIAL_TARGET_PARAM);
}

function parseProxyPathNavigationTarget(value: string): URL | null {
  const parsed = parseUrl(value);
  const pathname = parsed?.pathname || value;
  const target = decodeProxyPathTarget(pathname);
  return parseHttpTargetUrl(target);
}

function parseNavigationCandidate(
  value: string,
  baseUrl?: string
): URL | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const shellTarget = readShellParamTarget(trimmed);
  const shellUrl = parseHttpTargetUrl(shellTarget);
  if (shellUrl) return shellUrl;

  const proxyPathTarget = parseProxyPathNavigationTarget(trimmed);
  if (proxyPathTarget) return proxyPathTarget;

  const direct = parseHttpTargetUrl(trimmed);
  if (direct) return direct;

  const base = parseHttpTargetUrl(baseUrl);
  if (base && trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    try {
      return new URL(trimmed, base);
    } catch {
      return null;
    }
  }

  // 对明确写成受限裸主机名的输入（如 dajiyuan）提前拦截；
  // 含空格的普通搜索词不在这里升级成 URL。
  if (/^[a-z0-9.-]+$/i.test(trimmed)) {
    return parseHttpTargetUrl(`https://${trimmed}/`);
  }

  return null;
}

export function getSecurityBlockedNavigation(
  value: string,
  patterns: readonly string[] | undefined,
  baseUrl?: string
): SecurityBlockedNavigation | null {
  if (!patterns || patterns.length === 0) return null;

  const parsed = parseNavigationCandidate(value, baseUrl);
  if (!parsed) return null;

  return hostMatchesSecurityBlockedPattern(parsed.hostname, patterns)
    ? { url: parsed.href, hostname: normalizeHostname(parsed.hostname) }
    : null;
}

export function createShellUrlForTarget(target: string, search = ""): string {
  const params = new URLSearchParams(search);
  params.set(INITIAL_TARGET_PARAM, target);
  return `/?${params.toString()}`;
}

/** 仅同步地址栏启动参数，不触发页面跳转；刷新/热更新时就不会回到旧目标。 */
export function replaceShellUrlTarget(targetUrl: string): void {
  if (window.location.pathname !== "/") return;
  if (getGoogleChallengeInfo(targetUrl).isChallenge) return;

  const nextShellUrl = createShellUrlForTarget(targetUrl, window.location.search);
  const currentShellUrl = `${window.location.pathname}${window.location.search}`;
  if (nextShellUrl === currentShellUrl) return;

  window.history.replaceState(null, "", nextShellUrl);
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
  if (!trimmed) return RAKKO_HOME_URL;

  if (URL_SCHEME_PATTERN.test(trimmed) || HOST_LIKE_PATTERN.test(trimmed)) {
    return canonicalizeProxyTargetUrl(trimmed);
  }

  return createSearchUrl(trimmed);
}

export function isLimitedCompatibilityUrl(url: string): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;

  const host = parsed.hostname.toLowerCase();
  // DuckDuckGo Lite 是代理默认首页，不应标记为受限兼容。
  if (host === "lite.duckduckgo.com") return false;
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

  const host = parsed.hostname.toLowerCase();
  if (host === "neuvillette.static.rakko.cn" && isRootPath(parsed.pathname)) {
    return true;
  }

  // Google 首页（无搜索词）
  if (host === "www.google.com" && isRootPath(parsed.pathname) && !parsed.searchParams.get("q")?.trim()) {
    return true;
  }

  // 首页仅覆盖 DuckDuckGo Lite 空白页，不接管真实搜索结果页。
  return (
    host === LITE_DUCKDUCKGO_HOST &&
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
    return "目标站点正在进行 Cloudflare/浏览器验证，代理内无法保证完成验证，请直接打开目标站点";
  }

  // Akamai Bot Manager
  if (
    server.includes("akamai") &&
    [403, 429].includes(status)
  ) {
    return "目标站点正在使用 Akamai 防护进行访问控制，代理内无法保证继续访问，请直接打开目标站点";
  }

  // Imperva/Incapsula
  if (
    server.includes("incapsula") ||
    /visid_incap_/i.test(setCookie)
  ) {
    return "目标站点正在使用 Imperva/Incapsula 安全防护，代理内无法保证继续访问，请直接打开目标站点";
  }

  // DataDome
  if (
    server.includes("datadome") ||
    readHeader(headers, "x-datadome").length > 0
  ) {
    return "目标站点正在使用 DataDome 访问控制，代理内无法保证完成验证，请直接打开目标站点";
  }

  // PerimeterX / HUMAN Security
  if (
    server.includes("perimeterx") ||
    server.includes("human") ||
    readHeader(headers, "x-px").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 PerimeterX/HUMAN 访问控制，代理内无法保证继续访问，请直接打开目标站点";
    }
  }

  // Shape Security / F5
  if (
    server.includes("shape") ||
    readHeader(headers, "x-shape").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Shape/F5 安全防护，代理内无法保证继续访问，请直接打开目标站点";
    }
  }

  // Varnish / CacheWall
  if (
    server.includes("varnish") &&
    [403, 429].includes(status)
  ) {
    return "目标站点正在使用 Varnish 缓存层进行访问控制，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (status === 429) {
    return "目标站点正在限流或进行访问控制，代理内无法保证继续访问，请直接打开目标站点或稍后再试";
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
      return "目标站点正在使用 AWS/CloudFront 防护，代理内无法保证继续访问，请直接打开目标站点";
    }
  }

  // Fastly WAF
  if (server.includes("fastly") || readHeader(headers, "x-served-by").includes("fastly")) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Fastly 防护，代理内无法保证继续访问，请直接打开目标站点";
    }
  }

  // Sucuri / CloudProxy WAF
  if (
    server.includes("sucuri") ||
    server.includes("cloudproxy") ||
    readHeader(headers, "x-sucuri-id").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Sucuri 安全防护，代理内无法保证继续访问，请直接打开目标站点";
    }
  }

  // Reblaze / F5 / Barracuda WAF
  if (
    server.includes("reblaze") ||
    server.includes("barracuda") ||
    readHeader(headers, "x-barracuda").length > 0
  ) {
    if ([403, 429].includes(status)) {
      return "目标站点正在使用 Web 应用防火墙，代理内无法保证继续访问，请直接打开目标站点";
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

/**
 * 判断 URL 是否为浏览器内部协议（about:/data:/blob: 等），
 * 这类 URL 不应覆盖标签页保存的真实地址。
 */
export function isInternalBrowserUrl(url: string): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (trimmed === "about:blank") return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "about:" || parsed.protocol === "data:" || parsed.protocol === "blob:";
  } catch {
    return trimmed.startsWith("about:") || trimmed.startsWith("data:") || trimmed.startsWith("blob:");
  }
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
