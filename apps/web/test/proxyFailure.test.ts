import { describe, expect, it } from "vitest";
import type { CompatibilityIssue } from "../src/compatibility";
import {
  failureNoticeFromCompatibilityIssue,
  failureNoticeFromDiagnose,
  failureNoticeFromProxyMessage,
  SECURITY_LEVEL_UNSUPPORTED_CODE,
  shouldShowProxyFailureOverlay
} from "../src/proxyFailure";
import type { DiagnoseResponse } from "../src/types";

describe("proxy failure notices", () => {
  it("turns blocking security diagnostics into the security overlay copy", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://blocked.test/",
      finalUrl: "https://blocked.test/",
      stage: "risk",
      preflightStatus: null,
      blocking: true,
      risks: [
        {
          code: SECURITY_LEVEL_UNSUPPORTED_CODE,
          message: "该站点不支持在当前安全级别下通过代理访问"
        }
      ]
    };

    expect(failureNoticeFromDiagnose(diagnosis, diagnosis.url)).toMatchObject({
      kind: "security_level_unsupported",
      title: "访问失败",
      message: "安全级别不支持",
      blocking: true,
      url: "https://blocked.test/"
    });
  });

  it("keeps non-blocking diagnostics out of the failure overlay", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://example.com/",
      finalUrl: "https://example.com/",
      stage: "risk",
      preflightStatus: 429,
      risks: [{ code: "rate_limited", message: "目标站点正在限流" }]
    };

    expect(failureNoticeFromDiagnose(diagnosis, diagnosis.url)).toBeNull();
  });

  it("maps render failures from DOM compatibility checks", () => {
    const issue: CompatibilityIssue = {
      kind: "render_failed",
      message: "页面已加载但内容为空，可能被目标站点脚本阻止",
      url: "https://example.com/",
      source: "dom"
    };

    expect(failureNoticeFromCompatibilityIssue(issue)).toMatchObject({
      kind: "render_failed",
      title: "页面渲染失败",
      blocking: false,
      url: "https://example.com/"
    });
  });

  it("maps transport postMessage payloads to document failure notices", () => {
    expect(
      failureNoticeFromProxyMessage({
        type: "neuvillette:proxy-failure",
        kind: "transport_failed",
        message: "socket hang up",
        url: "https://example.com/"
      })
    ).toMatchObject({
      kind: "transport_failed",
      title: "页面渲染失败",
      detail: "socket hang up"
    });
  });

  it("keeps structured transport failure fields from proxy pages", () => {
    expect(
      failureNoticeFromProxyMessage({
        type: "neuvillette:proxy-failure",
        kind: "transport_failed",
        title: "目标站点暂时无法通过代理打开",
        message: "目标站点请求失败，代理视图无法继续渲染。",
        detail: "代理服务返回了 HTML 错误页而不是 Bare JSON",
        detailKind: "bare_non_json_error",
        status: 502,
        url: "https://x.com/X"
      })
    ).toMatchObject({
      kind: "transport_failed",
      title: "目标站点暂时无法通过代理打开",
      detailKind: "bare_non_json_error",
      status: 502,
      url: "https://x.com/X"
    });
  });

  it("keeps heuristic render checks out of the blocking overlay", () => {
    const renderNotice = failureNoticeFromCompatibilityIssue({
      kind: "empty_page",
      message: "目标站点返回了空页面，可能被反自动化策略静默拦截",
      url: "https://example.com/",
      source: "response_headers"
    });
    const transportNotice = failureNoticeFromProxyMessage({
      type: "neuvillette:proxy-failure",
      kind: "transport_failed",
      message: "socket hang up",
      url: "https://example.com/"
    });

    expect(shouldShowProxyFailureOverlay(renderNotice)).toBe(false);
    expect(shouldShowProxyFailureOverlay(transportNotice)).toBe(true);
  });
});
