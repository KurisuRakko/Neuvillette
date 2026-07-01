import { PRODUCT_NAME } from "./branding";
import { domainLabel } from "./domainLabel";
import { isRakkoSearchHomeUrl } from "./proxyUi";

function isDuckDuckGoUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "duckduckgo.com" || host.endsWith(".duckduckgo.com");
  } catch {
    return false;
  }
}

function isProductTitle(title: string): boolean {
  return title.trim().toLowerCase() === PRODUCT_NAME.toLowerCase();
}

export function shouldShowProductTitleForUrl(url: string | undefined | null): boolean {
  const target = (url || "").trim();
  if (!target) return true;
  return isRakkoSearchHomeUrl(target) || isDuckDuckGoUrl(target);
}

export function normalizeReportedPageTitle(
  title: string | undefined | null,
  url: string | undefined | null
): string {
  const target = url || "";
  const trimmed = (title || "").trim();
  if (!trimmed) {
    return shouldShowProductTitleForUrl(target) ? PRODUCT_NAME : domainLabel(target);
  }

  // 代理壳层的品牌标题只属于起始页和 DuckDuckGo，不能污染真实站点标签。
  if (isProductTitle(trimmed) && !shouldShowProductTitleForUrl(target)) {
    return domainLabel(target);
  }

  return trimmed;
}

export function displayTitleForPage(
  title: string | undefined | null,
  url: string | undefined | null
): string {
  const target = url || "";
  if (shouldShowProductTitleForUrl(target)) return PRODUCT_NAME;
  return normalizeReportedPageTitle(title, target);
}
