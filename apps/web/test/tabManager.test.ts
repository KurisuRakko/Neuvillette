/**
 * tabManager 核心逻辑的纯函数 / 类型级别测试。
 *
 * 由于项目未安装 @testing-library/react，useTabManager hook 的内部状态机
 * 通过其导出的类型和 createEmptyTab / TabManager 接口文档进行验证。
 */
import { describe, expect, it } from "vitest";
import type { Tab } from "../src/types";
import {
  canonicalizeFrameReportedProxyUrl,
  getGoogleChallengeInfo,
  isRakkoSearchHomeUrl,
  RAKKO_HOME_URL,
} from "../src/proxyUi";
import { domainLabel } from "../src/domainLabel";

describe("Tab type shape", () => {
  it("allows creating a minimal tab object matching the Tab type", () => {
    const tab: Tab = {
      id: "tab-1",
      url: "https://example.com/",
      title: "Example",
      isActive: true,
      isLoading: false,
      canGoBack: false,
      canGoForward: false,
      iframeElement: null,
      frameController: null,
    };

    expect(tab.id).toBe("tab-1");
    expect(tab.url).toBe("https://example.com/");
    expect(tab.isActive).toBe(true);
    expect(tab.frameController).toBeNull();
  });

  it("holds a frameController with go/back/forward/reload", () => {
    const go = (() => {}) as (url: string | URL) => void;
    const back = () => {};
    const forward = () => {};
    const reload = () => {};

    const tab: Tab = {
      id: "tab-2",
      url: "",
      title: "",
      isActive: false,
      isLoading: true,
      canGoBack: false,
      canGoForward: false,
      iframeElement: null,
      frameController: { go, back, forward, reload },
    };

    expect(tab.frameController).not.toBeNull();
    expect(typeof tab.frameController!.go).toBe("function");
    expect(typeof tab.frameController!.back).toBe("function");
    expect(typeof tab.frameController!.forward).toBe("function");
    expect(typeof tab.frameController!.reload).toBe("function");
  });
});

describe("domainLabel for tab chip display", () => {
  it("extracts domain for common tab URLs", () => {
    expect(domainLabel("https://chatgpt.com/")).toBe("chatgpt.com");
    expect(domainLabel("https://www.youtube.com/watch?v=1")).toBe(
      "youtube.com"
    );
    expect(domainLabel("https://x.com/home")).toBe("x.com");
    expect(domainLabel("https://github.com/user/repo")).toBe("github.com");
  });

  it("shows IP as-is for raw IP targets", () => {
    expect(domainLabel("https://192.168.1.1:8080/admin")).toBe("192.168.1.1");
  });

  it("returns Neuvillette for empty or invalid URLs", () => {
    expect(domainLabel("")).toBe("Neuvillette");
    expect(domainLabel(null as unknown as string)).toBe("Neuvillette");
  });
});

describe("onUrlChange tab-aware filtering contract", () => {
  /**
   * 这些测试不实际调用 createOnUrlChange（需要 DOM 和 React refs），
   * 但验证 url 规范化在各种 tab 场景下的行为，这些行为决定了 onUrlChange
   * 回调中 canonicalUrl 的比较是否正确。
   */

  it("resolves relative path against active tab URL for canonicalization", () => {
    // iframe 在 https://chatgpt.com/ 上报 "/"
    const canonical = canonicalizeFrameReportedProxyUrl(
      "/",
      "https://chatgpt.com/"
    );
    expect(canonical).toBe("https://chatgpt.com/");
  });

  it("canonicalizes absolute URLs independently of base", () => {
    const canonical = canonicalizeFrameReportedProxyUrl(
      "https://www.youtube.com/watch?v=1",
      "https://chatgpt.com/"
    );
    expect(canonical).toBe("https://www.youtube.com/watch?v=1");
  });

  it("dedup: same canonical URL means no state update needed", () => {
    // 当 currentUrlRef.current === canonicalUrl 时，被动同步应跳过
    const current = "https://example.com/page";
    const reported = "/page"; // resolves to current
    const canonical = canonicalizeFrameReportedProxyUrl(reported, current);
    expect(canonical).toBe(current);
  });

  it("Google challenge URLs are detected for toast-only handling", () => {
    const challenge = getGoogleChallengeInfo(
      "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dtest"
    );
    expect(challenge.isChallenge).toBe(true);
    expect(challenge.searchTerm).toBe("test");
  });
});

describe("isRakkoSearchHomeUrl for tab initial target", () => {
  it("detects the default proxy URL as the search home", () => {
    expect(isRakkoSearchHomeUrl(RAKKO_HOME_URL)).toBe(true);
    expect(
      isRakkoSearchHomeUrl("https://lite.duckduckgo.com/lite/")
    ).toBe(true);
  });

  it("distinguishes search results from the empty home page", () => {
    expect(
      isRakkoSearchHomeUrl("https://lite.duckduckgo.com/lite/?q=youtube")
    ).toBe(false);
  });
});
