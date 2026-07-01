/**
 * domainLabel — 从 URL 提取适合胶囊显示的简短域名标签。
 *
 * 规则：
 * - 非法 / 空 URL 降级为 "Neuvillette"
 * - IP 地址、localhost 原样返回
 * - 先计算可注册域名段数（普通 TLD 取 2 段，已知多段 TLD 取 3 段）
 * - 仅当 hostname 段数超过可注册段数时，才剥离前导 www. / m.
 * - 这样 m.com、www.com、m.co.uk 等不会误剥离
 */

const MULTI_SEGMENT_TLDS = new Set([
  // United Kingdom
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "me.uk",
  "net.uk",
  "sch.uk",
  // Australia
  "com.au",
  "net.au",
  "org.au",
  "gov.au",
  // Japan
  "co.jp",
  "or.jp",
  "ne.jp",
  "ac.jp",
  "go.jp",
  // New Zealand
  "co.nz",
  "net.nz",
  "org.nz",
  // South Africa
  "co.za",
  "web.za",
  // Brazil
  "com.br",
  "org.br",
  "net.br",
  "gov.br",
  // India
  "co.in",
  "net.in",
  "org.in",
  "gov.in",
  // Israel
  "co.il",
  "org.il",
  // Singapore
  "com.sg",
  "org.sg",
  "net.sg",
  "gov.sg",
  // South Korea
  "co.kr",
  "or.kr",
  "ne.kr",
  "go.kr",
  // Hong Kong
  "com.hk",
  "org.hk",
  "net.hk",
  "gov.hk",
  // Taiwan
  "com.tw",
  "org.tw",
  "net.tw",
  "gov.tw",
  // China
  "com.cn",
  "org.cn",
  "net.cn",
  "gov.cn",
  // Mexico
  "com.mx",
  "org.mx",
  // Austria
  "co.at",
  "or.at",
  // Norway
  "co.no",
  // Poland
  "com.pl",
  // Thailand
  "co.th",
  "or.th",
  // Indonesia
  "co.id",
  "or.id",
]);

const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
const IPV6_RE = /^\[?([0-9a-f:]+)\]?$/i;
const KNOWN_PREFIX_RE = /^(www|m)\./i;

function isIpAddress(hostname: string): boolean {
  return IPV4_RE.test(hostname) || IPV6_RE.test(hostname);
}

/** 根据 TLD 确定可注册域名的段数（普通 TLD 2，多段 TLD 3）。 */
function registrableDomainSegments(hostname: string): number {
  const segments = hostname.split(".");
  if (segments.length < 2) return segments.length;
  const lastTwo = segments.slice(-2).join(".");
  return MULTI_SEGMENT_TLDS.has(lastTwo) ? 3 : 2;
}

export function domainLabel(url: string | undefined | null): string {
  if (!url) return "Neuvillette";

  let hostname: string;
  try {
    const parsed = new URL(url);
    hostname = parsed.hostname;
  } catch {
    return "Neuvillette";
  }

  if (!hostname) return "Neuvillette";
  if (hostname === "neuvillette.static.rakko.cn") return "Neuvillette";

  // IP 地址或 localhost 原样返回
  if (hostname === "localhost" || isIpAddress(hostname)) {
    return hostname;
  }

  // 计算可注册域名的段数，仅剥离超出部分的 www. / m. 前缀。
  const keepCount = registrableDomainSegments(hostname);
  let segments = hostname.split(".");

  // 只有当段数多于可注册段数时，才考虑剥离前导 www / m
  while (segments.length > keepCount && KNOWN_PREFIX_RE.test(segments[0])) {
    segments = segments.slice(1);
  }

  // 取最后 keepCount 段（但不少于已剥离后的段数）
  const takeCount = Math.min(keepCount, segments.length);
  return segments.slice(-takeCount).join(".");
}
