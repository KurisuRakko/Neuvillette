import { describe, expect, it, vi, beforeEach } from "vitest";
import { createOnUrlChange } from "../src/onUrlChange";
import type { ToastTrigger } from "../src/CompatibilityToast";

// replaceShellUrlTarget 访问 window.location.pathname，在 Node 测试环境中不可用；
// 此处 mock proxyUi 模块的 replaceShellUrlTarget，让被测函数调用我们的 spy。
const mockReplaceShellUrlTarget = vi.fn();

vi.mock("../src/proxyUi", async () => {
  const actual = await vi.importActual<typeof import("../src/proxyUi")>(
    "../src/proxyUi"
  );
  return {
    ...actual,
    replaceShellUrlTarget: (targetUrl: string) =>
      mockReplaceShellUrlTarget(targetUrl),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * 构造 createOnUrlChange 所需的依赖，全部使用 vi.fn() 以便断言调用情况。
 */
function setupOnUrlChange(overrides: {
  currentUrl?: string;
  address?: string;
  starterHomeActive?: boolean;
  addressEditing?: boolean;
} = {}) {
  const currentUrlRef = { current: overrides.currentUrl ?? "" };
  const starterHomeActiveRef = {
    current: overrides.starterHomeActive ?? false,
  };
  const addressEditingRef = { current: overrides.addressEditing ?? false };

  const finishTopProgress = vi.fn();
  const setCurrentUrl = vi.fn();
  const setAddress = vi.fn();
  const setMessage = vi.fn();
  const clearRecoveredFailureNotice = vi.fn();

  const toastTriggerRef: { current: ToastTrigger } = {
    current: {
      dismiss: vi.fn(),
      show: vi.fn(),
    },
  };

  // frame.go 是关键的断言目标：被动同步永远不应调用它。
  const frameGo = vi.fn();

  const onUrlChange = createOnUrlChange({
    finishTopProgress,
    currentUrlRef,
    address: overrides.address ?? overrides.currentUrl ?? "",
    starterHomeActiveRef,
    setCurrentUrl,
    setAddress,
    setMessage,
    clearRecoveredFailureNotice,
    toastTriggerRef,
    addressEditingRef,
  });

  return {
    onUrlChange,
    currentUrlRef,
    starterHomeActiveRef,
    addressEditingRef,
    finishTopProgress,
    setCurrentUrl,
    setAddress,
    setMessage,
    clearRecoveredFailureNotice,
    frameGo,
    toastTriggerRef,
  };
}

describe("onUrlChange", () => {
  it("does not call frame.go() when a relative path is resolved to an absolute URL", () => {
    // 当前 iframe 在 https://chatgpt.com/，站点 SPA 首次上报 "/"；
    // currentUrlRef 还是空（刚完成初始化），地址栏显示目标 URL。
    const { onUrlChange, frameGo, setCurrentUrl, setAddress, finishTopProgress } =
      setupOnUrlChange({
        currentUrl: "",
        address: "https://chatgpt.com/",
      });

    onUrlChange("/");

    // 核心断言：被动同步不应触发 iframe 导航。
    expect(frameGo).not.toHaveBeenCalled();

    // 应更新壳层状态为规范化后的绝对 URL。
    expect(finishTopProgress).toHaveBeenCalled();
    expect(setCurrentUrl).toHaveBeenCalledWith("https://chatgpt.com/");
    expect(setAddress).toHaveBeenCalledWith("https://chatgpt.com/");
    expect(mockReplaceShellUrlTarget).toHaveBeenCalledWith(
      "https://chatgpt.com/"
    );
  });

  it("skips state updates when the canonicalized URL matches the current URL", () => {
    // 已经同步过的 URL 再次上报，不应重复写 state。
    const { onUrlChange, setCurrentUrl, setAddress, setMessage } =
      setupOnUrlChange({
        currentUrl: "https://example.com/page",
        address: "https://example.com/page",
      });

    onUrlChange("https://example.com/page");

    // 不应重复写 state（去重）。
    expect(setCurrentUrl).not.toHaveBeenCalled();
    expect(setAddress).not.toHaveBeenCalled();
    // 也不应设置任何消息（非 challenge URL）。
    expect(setMessage).not.toHaveBeenCalled();
  });

  it("does not call frame.go() for any passive URL sync", () => {
    // 站点导航到新的绝对 URL（e.g., 点击链接后 iframe onload），
    // iframe 已经在新页面了，壳层只需同步地址。
    const { onUrlChange, frameGo, setCurrentUrl, setAddress } =
      setupOnUrlChange({
        currentUrl: "https://example.com/",
        address: "https://example.com/",
      });

    onUrlChange("https://example.com/about");

    // 不应触发 iframe 导航。
    expect(frameGo).not.toHaveBeenCalled();

    // 应同步壳层状态。
    expect(setCurrentUrl).toHaveBeenCalledWith("https://example.com/about");
    expect(setAddress).toHaveBeenCalledWith("https://example.com/about");
    expect(mockReplaceShellUrlTarget).toHaveBeenCalledWith(
      "https://example.com/about"
    );
  });

  it("syncs DuckDuckGo canonicalization without triggering iframe reload", () => {
    // iframe 内的完整版 DuckDuckGo 上报了搜索 URL，规范化到 Lite 版后
    // 只应更新壳层地址栏，不应重新加载 iframe。
    const { onUrlChange, frameGo, setCurrentUrl, setAddress } =
      setupOnUrlChange({
        currentUrl: "https://lite.duckduckgo.com/lite/?q=old",
        address: "https://lite.duckduckgo.com/lite/?q=old",
      });

    onUrlChange("https://duckduckgo.com/?q=youtube");

    // 不应触发 iframe 导航。
    expect(frameGo).not.toHaveBeenCalled();

    // 壳层状态应更新为规范化后的 Lite URL。
    expect(setCurrentUrl).toHaveBeenCalledWith(
      "https://lite.duckduckgo.com/lite/?q=youtube"
    );
    expect(setAddress).toHaveBeenCalledWith(
      "https://lite.duckduckgo.com/lite/?q=youtube"
    );
    expect(mockReplaceShellUrlTarget).toHaveBeenCalledWith(
      "https://lite.duckduckgo.com/lite/?q=youtube"
    );
  });

  it("handles Google challenge URL without triggering iframe reload", () => {
    // replaceShellUrlTarget 内部会检查 getGoogleChallengeInfo 并跳过写入；
    // 此处验证 onUrlChange 对 challenge URL 仍触发 toast 和消息。
    const challengeUrl =
      "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dtest";

    const { onUrlChange, setMessage, toastTriggerRef, frameGo } =
      setupOnUrlChange({
        currentUrl: "https://lite.duckduckgo.com/lite/?q=old",
        address: "https://lite.duckduckgo.com/lite/?q=old",
      });

    const showSpy = vi.spyOn(toastTriggerRef.current, "show");

    onUrlChange(challengeUrl);

    // 不应触发 iframe 导航。
    expect(frameGo).not.toHaveBeenCalled();

    // 应设置 challenge 消息。
    expect(setMessage).toHaveBeenCalledWith(
      expect.stringContaining("Google 正在要求真人验证")
    );

    // 应触发 direct-open toast。
    expect(showSpy).toHaveBeenCalled();

    // challenge URL 不应写入壳层 ?url=。
    expect(mockReplaceShellUrlTarget).not.toHaveBeenCalled();
  });

  it("does not sync address from frame while the user is editing the address bar", () => {
    const { onUrlChange, setAddress, addressEditingRef } = setupOnUrlChange({
      currentUrl: "https://example.com/",
      address: "https://example.com/",
      addressEditing: true,
    });

    onUrlChange("https://example.com/new-page");

    // 用户正在编辑地址栏时，不应覆盖地址。
    expect(setAddress).not.toHaveBeenCalled();
    // 地址编辑状态应在测试中保持。
    expect(addressEditingRef.current).toBe(true);
  });

  it("ignores non-home URLs while the starter home is active", () => {
    const { onUrlChange, setCurrentUrl } = setupOnUrlChange({
      currentUrl: "https://lite.duckduckgo.com/lite/",
      address: "https://lite.duckduckgo.com/lite/",
      starterHomeActive: true,
    });

    // 起始页激活期间，隐藏 iframe 上报的非首页 URL 应被忽略。
    onUrlChange("https://example.com/");

    expect(setCurrentUrl).not.toHaveBeenCalled();
  });

  it("allows starter home URL through but dedup prevents duplicate state writes", () => {
    const { onUrlChange, setCurrentUrl } = setupOnUrlChange({
      currentUrl: "https://lite.duckduckgo.com/lite/",
      address: "https://lite.duckduckgo.com/lite/",
      starterHomeActive: true,
    });

    // 起始页 URL 本身不应被拦截，但与 currentUrlRef.current 相同，去重逻辑应跳过。
    onUrlChange("https://lite.duckduckgo.com/lite/");

    expect(setCurrentUrl).not.toHaveBeenCalled();
  });

  it("dedup still shows challenge toast for repeated Google challenge URLs", () => {
    const challengeUrl =
      "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dtest";

    const { onUrlChange, setMessage, setCurrentUrl, toastTriggerRef, frameGo } =
      setupOnUrlChange({
        currentUrl: challengeUrl,
        address: challengeUrl,
      });

    const showSpy = vi.spyOn(toastTriggerRef.current, "show");

    onUrlChange(challengeUrl);

    // 不应触发 iframe 导航。
    expect(frameGo).not.toHaveBeenCalled();
    // 不应重复写 state。
    expect(setCurrentUrl).not.toHaveBeenCalled();
    // 但 challenge toast 仍应触发（每次都需要提醒用户）。
    expect(setMessage).toHaveBeenCalledWith(
      expect.stringContaining("Google 正在要求真人验证")
    );
    expect(showSpy).toHaveBeenCalled();
  });
});
