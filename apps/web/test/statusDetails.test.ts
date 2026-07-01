import { describe, expect, it } from "vitest";
import { buildStatusDetailsSnapshot, type BuildStatusDetailsInput } from "../src/statusDetails";
import { DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES } from "../src/uiPreferences";

function baseInput(): BuildStatusDetailsInput {
  return {
    ready: false,
    sessionLoading: false,
    session: null,
    proxyStatus: "idle",
    pageLoading: false,
    message: "",
    currentUrl: "",
    address: "https://neuvillette.static.rakko.cn/",
    shellUrl: "http://127.0.0.1:5173/",
    surface: "starter",
    failureNotice: null,
    challengeActive: false,
    tabs: [],
    activeTab: null,
    downloadsCount: 0,
    themeMode: "system",
    advancedCompatibility: DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
    topProgress: { visible: false, value: 0, closing: false },
    browser: { online: true, visibilityState: "visible" },
    performanceMarks: {
      sessionReady: false,
      proxyReady: false,
      shellReady: true,
    },
  };
}

function rowsByLabel(input: BuildStatusDetailsInput): Map<string, string> {
  const snapshot = buildStatusDetailsSnapshot(input);
  return new Map(
    snapshot.sections.flatMap((section) =>
      section.rows.map((row) => [`${section.title}:${row.label}`, row.value])
    )
  );
}

describe("statusDetails", () => {
  it("renders an empty unauthenticated state", () => {
    const rows = rowsByLabel(baseInput());

    expect(rows.get("登录:登录状态")).toBe("未登录");
    expect(rows.get("总览:Surface")).toBe("starter");
    expect(rows.get("标签页:标签总数")).toBe("0");
    expect(rows.get("设置与环境:shell-ready mark")).toBe("是");
  });

  it("does not expose transport token contents", () => {
    const rows = rowsByLabel({
      ...baseInput(),
      session: {
        authenticated: true,
        user: {
          id: "user-abcdefghijklmnopqrstuvwxyz",
          email: "dev@example.com",
          name: "Dev User",
        },
        proxyReady: true,
        devAuthAvailable: true,
        transportToken: "secret.jwt.token",
        transportTokenExpiresInSeconds: 28800,
        auth: {
          priestess: {
            apiBaseUrl: "https://api.rakko.cn",
            appId: "neuvillette-web",
            returnTo: "http://127.0.0.1:5173/auth/callback",
          },
        },
      },
    });

    expect(rows.get("登录:Transport token")).toBe("已下发");
    expect(rows.get("登录:Token 过期秒数")).toBe("28800");
    expect(rows.get("登录:短 ID")).toBe("user-a…wxyz");
    expect(Array.from(rows.values()).join("\n")).not.toContain("secret.jwt.token");
  });

  it("summarizes failure, challenge and active tab state", () => {
    const rows = rowsByLabel({
      ...baseInput(),
      ready: true,
      proxyStatus: "ready",
      pageLoading: true,
      message: "token=abc123 请求失败",
      currentUrl: "https://example.com/",
      address: "https://example.com/",
      surface: "failure",
      challengeActive: true,
      failureNotice: {
        kind: "transport_failed",
        title: "失败",
        message: "authorization: Bearer abc.def",
        detail: "api_key=abc123 被拒绝",
        blocking: false,
        status: 502,
        url: "https://example.com/",
      },
      tabs: [
        {
          id: "tab-1",
          url: "https://example.com/",
          title: "Example",
          isActive: true,
          isLoading: true,
          pinned: true,
          audible: true,
          canGoBack: true,
          canGoForward: false,
          iframeElement: null,
          frameController: null,
        },
      ],
      activeTab: {
        id: "tab-1",
        url: "https://example.com/",
        title: "Example",
        isActive: true,
        isLoading: true,
        pinned: true,
        audible: true,
        canGoBack: true,
        canGoForward: false,
        iframeElement: null,
        frameController: null,
      },
      topProgress: { visible: true, value: 62, closing: false },
    });

    expect(rows.get("代理:挑战页")).toBe("是");
    expect(rows.get("代理:失败类型")).toBe("transport_failed");
    expect(rows.get("代理:失败状态码")).toBe("502");
    expect(rows.get("代理:失败说明")).toContain("[已隐藏]");
    expect(rows.get("代理:message")).toContain("[已隐藏]");
    expect(rows.get("标签页:标签总数")).toBe("1");
    expect(rows.get("标签页:活跃标题")).toBe("Example");
    expect(rows.get("标签页:可后退")).toBe("是");
    expect(rows.get("标签页:播放声音")).toBe("是");
    expect(rows.get("标签页:Pinned")).toBe("是");
    expect(rows.get("标签页:Loading")).toBe("是");
  });
});
