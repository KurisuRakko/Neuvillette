import { describe, expect, it } from "vitest";
import {
  canonicalizeDuckDuckGoUrl,
  canonicalizeFrameReportedProxyUrl,
  canonicalizeProxyTargetUrl,
  createShellUrlForTarget,
  createCompatibilityWarning,
  DEFAULT_PROXY_PLACEHOLDER,
  DEFAULT_PROXY_URL,
  RAKKO_HOME_URL,
  PUBLIC_X_LANDING_URL,
  decodeProxyPathTarget,
  getCompatibilityWarningForResponse,
  getGoogleChallengeInfo,
  getSecurityBlockedNavigation,
  hostMatchesSecurityBlockedPattern,
  isDuckDuckGoLiteSearchUrl,
  isFullDuckDuckGoUrl,
  isRakkoSearchHomeUrl,
  isLimitedCompatibilityUrl,
  normalizeAddressInput,
  readCompatibilityWarning,
  readInitialTargetFromSearch,
  shouldRunNavigationPreflight,
  shouldSyncAddressFromFrame
} from "../src/proxyUi";

describe("proxy UI helpers", () => {
  it("detects Google and reCAPTCHA domains as limited compatibility targets", () => {
    expect(isLimitedCompatibilityUrl("https://accounts.google.com/")).toBe(true);
    expect(isLimitedCompatibilityUrl("https://www.youtube.com/watch?v=1")).toBe(
      true
    );
    expect(isLimitedCompatibilityUrl("https://www.recaptcha.net/")).toBe(true);
  });

  it("detects social media and commerce as high-risk limited targets", () => {
    expect(isLimitedCompatibilityUrl("https://x.com/")).toBe(true);
    expect(isLimitedCompatibilityUrl("https://twitter.com/")).toBe(true);
    expect(isLimitedCompatibilityUrl("https://www.instagram.com/")).toBe(true);
    expect(isLimitedCompatibilityUrl("https://www.facebook.com/")).toBe(true);
    expect(isLimitedCompatibilityUrl("https://www.tiktok.com/")).toBe(true);
    expect(isLimitedCompatibilityUrl("https://www.amazon.com/")).toBe(true);
  });

  it("does not flag low-risk popular sites as limited compatibility", () => {
    expect(isLimitedCompatibilityUrl("https://github.com/")).toBe(false);
    expect(isLimitedCompatibilityUrl("https://wikipedia.org/")).toBe(false);
    expect(isLimitedCompatibilityUrl("https://developer.mozilla.org/")).toBe(false);
    expect(isLimitedCompatibilityUrl("https://stackoverflow.com/")).toBe(false);
    expect(isLimitedCompatibilityUrl("https://www.npmjs.com/")).toBe(false);
    expect(isLimitedCompatibilityUrl("https://claude.ai/")).toBe(false);
    // chatgpt.com is now known high-risk (Cloudflare WAF), tested above
    expect(isLimitedCompatibilityUrl("https://developer.mozilla.org/")).toBe(false);
  });

  it("flags full DuckDuckGo as limited but excludes the proxy default Lite page", () => {
    // 完整版 DuckDuckGo 有严格 JS bot 检测
    expect(isLimitedCompatibilityUrl("https://duckduckgo.com/")).toBe(true);
    expect(isLimitedCompatibilityUrl("https://www.duckduckgo.com/")).toBe(true);
    // DuckDuckGo Lite 是代理默认首页，不应标记为受限
    expect(isLimitedCompatibilityUrl("https://lite.duckduckgo.com/lite/")).toBe(false);
    expect(isLimitedCompatibilityUrl("https://lite.duckduckgo.com/lite/?q=test")).toBe(false);
  });

  it("detects the full DuckDuckGo app separately from DuckDuckGo Lite", () => {
    expect(isFullDuckDuckGoUrl("https://duckduckgo.com/")).toBe(true);
    expect(isFullDuckDuckGoUrl("https://www.duckduckgo.com/?q=test")).toBe(
      true
    );
    expect(isFullDuckDuckGoUrl("https://lite.duckduckgo.com/lite/")).toBe(
      false
    );
  });

  it("detects DuckDuckGo Lite search URLs", () => {
    expect(
      isDuckDuckGoLiteSearchUrl("https://lite.duckduckgo.com/lite/?q=youtube")
    ).toBe(true);
    expect(isDuckDuckGoLiteSearchUrl("https://lite.duckduckgo.com/lite/")).toBe(
      false
    );
    expect(isDuckDuckGoLiteSearchUrl("https://duckduckgo.com/?q=youtube")).toBe(
      false
    );
  });

  it("marks compatibility warnings for app-level fallback UI", () => {
    const warning = createCompatibilityWarning("页面已加载但内容为空");

    expect(readCompatibilityWarning(warning)).toBe("页面已加载但内容为空");
    expect(readCompatibilityWarning("注册 Service Worker")).toBeNull();
  });

  it("keeps navigation preflight opt-in for diagnostics", () => {
    expect(shouldRunNavigationPreflight("")).toBe(false);
    expect(shouldRunNavigationPreflight("?q=youtube")).toBe(false);
    expect(shouldRunNavigationPreflight("?compat_preflight=1")).toBe(true);
  });

  it("reads only absolute http shell targets from the url query", () => {
    expect(
      readInitialTargetFromSearch(
        "?url=https%3A%2F%2Fys.mihoyo.com%2F%3Futm_source%3Dyuanshen_web"
      )
    ).toBe("https://ys.mihoyo.com/?utm_source=yuanshen_web");

    expect(readInitialTargetFromSearch("?url=example.com")).toBeNull();
    expect(readInitialTargetFromSearch("?url=javascript%3Aalert(1)")).toBeNull();
    expect(readInitialTargetFromSearch("?q=search")).toBeNull();
  });

  it("extracts the original target from top-level Scramjet proxy paths", () => {
    expect(
      decodeProxyPathTarget(
        "/proxy/17u095yz/gpwi1t3v/https%3A%2F%2Fys.mihoyo.com%2F%3Futm_source%3Dyuanshen_web"
      )
    ).toBe("https://ys.mihoyo.com/?utm_source=yuanshen_web");

    expect(decodeProxyPathTarget("/proxy/abc/not-a-url")).toBeNull();
    expect(
      decodeProxyPathTarget("/proxy/abc/javascript%3Aalert(1)")
    ).toBeNull();
    expect(decodeProxyPathTarget("/regular/path")).toBeNull();
  });

  it("detects security-blocked navigation targets before proxy API calls", () => {
    const blockedHosts = [
      "theepochtimes.com",
      "*.theepochtimes.com",
      "dajiyuan",
      "*.dajiyuan",
      "dajiyuan.com",
      "*.dajiyuan.com"
    ];

    expect(hostMatchesSecurityBlockedPattern("www.theepochtimes.com", blockedHosts)).toBe(true);
    expect(getSecurityBlockedNavigation("dajiyuan", blockedHosts)).toMatchObject({
      url: "https://dajiyuan/",
      hostname: "dajiyuan"
    });
    expect(
      getSecurityBlockedNavigation("https://sub.dajiyuan.com/path", blockedHosts)
    ).toMatchObject({ hostname: "sub.dajiyuan.com" });
    expect(
      getSecurityBlockedNavigation(
        "?url=https%3A%2F%2Fwww.theepochtimes.com%2F",
        blockedHosts
      )
    ).toMatchObject({ url: "https://www.theepochtimes.com/" });
    expect(
      getSecurityBlockedNavigation(
        "/proxy/abc/https%3A%2F%2Fwww.theepochtimes.com%2Fworld%2F",
        blockedHosts
      )
    ).toMatchObject({ hostname: "www.theepochtimes.com" });

    expect(getSecurityBlockedNavigation("dajiyuan news", blockedHosts)).toBeNull();
    expect(getSecurityBlockedNavigation("https://example.com/", blockedHosts)).toBeNull();
  });

  it("creates shell URLs that keep the topbar around shared targets", () => {
    expect(
      createShellUrlForTarget("https://example.com/a?b=1")
    ).toBe("/?url=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1");

    expect(
      createShellUrlForTarget(
        "https://archiveofourown.org/media",
        "?compat_preflight=1&url=https%3A%2F%2Fold.example%2F"
      )
    ).toBe(
      "/?compat_preflight=1&url=https%3A%2F%2Farchiveofourown.org%2Fmedia"
    );
  });

  it("detects response-level compatibility limits", () => {
    expect(
      getCompatibilityWarningForResponse({
        url: "https://example.com/",
        status: 503,
        headers: [
          ["server", "cloudflare"],
          ["cf-mitigated", "challenge"]
        ]
      })
    ).toContain("Cloudflare");

    expect(
      getCompatibilityWarningForResponse({
        url: "https://example.com/",
        status: 429,
        headers: [["content-type", "text/html"]]
      })
    ).toContain("限流");

    expect(
      getCompatibilityWarningForResponse({
        url: "https://example.com/",
        status: 200,
        headers: [
          ["content-type", "text/html"],
          ["x-frame-options", "SAMEORIGIN"]
        ]
      })
    ).toContain("iframe");

    expect(
      getCompatibilityWarningForResponse({
        url: "https://example.com/",
        status: 200,
        headers: [
          ["content-type", "text/html"],
          ["content-security-policy", "frame-ancestors 'self'"]
        ]
      })
    ).toContain("frame-ancestors");
  });

  it("uses Google as the default search engine", () => {
    expect(DEFAULT_PROXY_PLACEHOLDER).toBe(
      "Search with Neuvillette or enter a URL"
    );
    expect(normalizeAddressInput("")).toBe(RAKKO_HOME_URL);
    expect(normalizeAddressInput("youtube")).toBe(
      "https://www.google.com/search?q=youtube"
    );
    expect(normalizeAddressInput("example.com/path")).toBe("example.com/path");
    expect(normalizeAddressInput("https://example.com/path")).toBe(
      "https://example.com/path"
    );
  });

  it("shows the Neuvillette shell only on the default search home", () => {
    expect(isRakkoSearchHomeUrl("")).toBe(true);
    expect(isRakkoSearchHomeUrl(RAKKO_HOME_URL)).toBe(true);
    expect(isRakkoSearchHomeUrl(DEFAULT_PROXY_URL)).toBe(true);
    expect(isRakkoSearchHomeUrl("https://lite.duckduckgo.com/lite")).toBe(
      true
    );
    expect(isRakkoSearchHomeUrl("https://lite.duckduckgo.com/html/")).toBe(
      true
    );
    expect(
      isRakkoSearchHomeUrl("https://lite.duckduckgo.com/lite/?q=youtube")
    ).toBe(false);
    expect(
      isRakkoSearchHomeUrl("https://lite.duckduckgo.com/lite/?q=%20")
    ).toBe(true);
    expect(isRakkoSearchHomeUrl("https://example.com/")).toBe(false);
  });

  it("canonicalizes search queries to Google search by default", () => {
    expect(normalizeAddressInput("youtube")).toBe(
      "https://www.google.com/search?q=youtube"
    );
    expect(canonicalizeDuckDuckGoUrl("https://duckduckgo.com/")).toBe(
      "https://lite.duckduckgo.com/lite/"
    );
    expect(
      canonicalizeDuckDuckGoUrl("https://duckduckgo.com/?q=youtube&ia=web")
    ).toBe("https://lite.duckduckgo.com/lite/?q=youtube");
    expect(
      canonicalizeDuckDuckGoUrl("https://www.duckduckgo.com/html/?q=test")
    ).toBe("https://lite.duckduckgo.com/lite/?q=test");
    expect(
      canonicalizeDuckDuckGoUrl("https://lite.duckduckgo.com/lite/?q=youtube")
    ).toBe("https://lite.duckduckgo.com/lite/?q=youtube");
    expect(
      canonicalizeDuckDuckGoUrl(
        "/lite?q=youtube",
        "https://lite.duckduckgo.com/lite/?q=old"
      )
    ).toBe("https://lite.duckduckgo.com/lite/?q=youtube");
    expect(canonicalizeDuckDuckGoUrl("/lite?q=youtube")).toBe(
      "/lite?q=youtube"
    );
    expect(
      canonicalizeDuckDuckGoUrl(
        "https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.youtube.com%2F"
      )
    ).toBe("https://www.youtube.com/");
    expect(canonicalizeDuckDuckGoUrl("https://duckduckgo.com/settings")).toBe(
      "https://duckduckgo.com/settings"
    );
    expect(canonicalizeDuckDuckGoUrl("https://example.com/?q=youtube")).toBe(
      "https://example.com/?q=youtube"
    );
  });

  it("canonicalizes X/Twitter root entries to the main home route", () => {
    expect(normalizeAddressInput("x.com")).toBe(PUBLIC_X_LANDING_URL);
    expect(normalizeAddressInput("https://x.com/")).toBe(PUBLIC_X_LANDING_URL);
    expect(normalizeAddressInput("https://twitter.com/")).toBe(
      PUBLIC_X_LANDING_URL
    );
    expect(readInitialTargetFromSearch("?url=https%3A%2F%2Fx.com%2F")).toBe(
      PUBLIC_X_LANDING_URL
    );
  });

  it("keeps concrete X/Twitter content URLs untouched", () => {
    expect(canonicalizeProxyTargetUrl("https://x.com/explore")).toBe(
      "https://x.com/explore"
    );
    expect(canonicalizeProxyTargetUrl("https://x.com/X/status/1")).toBe(
      "https://x.com/X/status/1"
    );
    expect(canonicalizeProxyTargetUrl("https://twitter.com/X/status/1")).toBe(
      "https://twitter.com/X/status/1"
    );
  });

  it("does not recanonicalize X root URLs reported by the iframe", () => {
    expect(canonicalizeFrameReportedProxyUrl("https://x.com/")).toBe(
      "https://x.com/"
    );
    expect(
      canonicalizeFrameReportedProxyUrl("/", "https://x.com/home")
    ).toBe("https://x.com/");
    expect(canonicalizeFrameReportedProxyUrl("https://twitter.com/")).toBe(
      "https://twitter.com/"
    );
    expect(
      canonicalizeFrameReportedProxyUrl("https://duckduckgo.com/?q=youtube")
    ).toBe("https://lite.duckduckgo.com/lite/?q=youtube");
  });

  it("does not overwrite the address field while the user is editing", () => {
    expect(shouldSyncAddressFromFrame(false, "https://example.com/")).toBe(true);
    expect(shouldSyncAddressFromFrame(true, "https://example.com/")).toBe(false);
    expect(shouldSyncAddressFromFrame(false, "")).toBe(false);
  });

  it("does not sync Google challenge URLs into the address field", () => {
    const challengeUrl =
      "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dyoutube";

    expect(shouldSyncAddressFromFrame(false, challengeUrl)).toBe(false);
  });

  it("extracts Google challenge searches into DuckDuckGo fallback URLs", () => {
    const info = getGoogleChallengeInfo(
      "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dyoutube"
    );

    expect(info).toMatchObject({
      isChallenge: true,
      searchTerm: "youtube",
      duckDuckGoUrl: "https://lite.duckduckgo.com/lite/?q=youtube",
      originalUrl: "https://www.google.com/search?q=youtube"
    });
  });
});
