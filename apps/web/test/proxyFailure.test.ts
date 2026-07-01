import { describe, expect, it } from "vitest";
import type { CompatibilityIssue } from "../src/compatibility";
import {
  failureNoticeFromCompatibilityIssue,
  failureNoticeFromDiagnose,
  failureNoticeFromProxyMessage,
  initializationFailedNotice,
  SECURITY_BLOCKED_MESSAGE,
  SECURITY_LEVEL_UNSUPPORTED_CODE,
  shouldShowProxyFailureOverlay
} from "../src/proxyFailure";
import type { DiagnoseResponse } from "../src/types";

describe("proxy failure notices", () => {
  it("redacts sensitive initialization details", () => {
    const notice = initializationFailedNotice(
      "token=abc /bare-session/raw-secret/v3/ Bearer very.secret.value"
    );

    expect(notice.detail).toContain("token=[已隐藏]");
    expect(notice.detail).toContain("/bare-session/[已隐藏]/v3/");
    expect(notice.detail).toContain("Bearer [已隐藏]");
    expect(notice.detail).not.toContain("raw-secret");
  });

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
      title: "链接已屏蔽",
      message: SECURITY_BLOCKED_MESSAGE,
      blocking: true,
      url: "https://blocked.test/"
    });
  });

  it("turns challenge diagnostics into a direct-open overlay", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://protected.example/",
      finalUrl: "https://protected.example/challenge",
      stage: "risk",
      preflightStatus: 403,
      risks: [
        {
          code: "hcaptcha_challenge",
          message: "目标站点正在使用 hCaptcha 人机验证，代理内无法保证完成验证"
        }
      ]
    };

    expect(failureNoticeFromDiagnose(diagnosis, diagnosis.url)).toMatchObject({
      kind: "access_control_challenge",
      title: "需要目标站点验证",
      blocking: true,
      url: "https://protected.example/",
      directUrl: "https://protected.example/challenge",
      detailKind: "hcaptcha_challenge",
      detail: expect.stringContaining("不会自动处理验证")
    });
  });

  it("turns modern bot-defense diagnostics into a direct-open overlay", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://protected.example/",
      finalUrl: "https://protected.example/",
      stage: "risk",
      preflightStatus: 403,
      risks: [
        {
          code: "perimeterx_challenge",
          message: "目标站点正在使用 PerimeterX/HUMAN 访问控制"
        }
      ]
    };

    expect(failureNoticeFromDiagnose(diagnosis, diagnosis.url)).toMatchObject({
      kind: "access_control_challenge",
      blocking: true,
      detailKind: "perimeterx_challenge"
    });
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

  it("maps all WAF and challenge risks to access_control_challenge overlay", () => {
    const challengeCodes = [
      "cloudflare_challenge",
      "datadome_challenge",
      "akamai_bot_manager",
      "imperva_incapsula",
      "perimeterx_challenge",
      "f5_shape_challenge",
      "hcaptcha_challenge",
      "recaptcha_challenge",
      "turnstile_challenge",
      "sucuri_waf",
      "cloudfront_waf",
      "fastly_waf",
      "barracuda_waf",
      "generic_waf",
      "rate_limited",
      "frame_blocked",
      "csp_frame_ancestors"
    ];

    for (const code of challengeCodes) {
      const diagnosis: DiagnoseResponse = {
        ok: true,
        url: "https://example.com/",
        finalUrl: "https://example.com/",
        stage: "risk",
        preflightStatus: 403,
        risks: [{ code, message: "访问控制" }],
        suggestedAction: "open_direct"
      };
      const notice = failureNoticeFromDiagnose(diagnosis, "https://example.com/");
      expect(notice).not.toBeNull();
      expect(notice!.kind).toBe("access_control_challenge");
      expect(notice!.blocking).toBe(true);
    }
  });

  it("does not show direct-open for Cloudflare SSL 525 upstream error", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://example.com/",
      finalUrl: "https://example.com/",
      stage: "risk",
      preflightStatus: 525,
      risks: [
        {
          code: "cloudflare_ssl_handshake_failed",
          message: "Cloudflare 与目标源站 SSL 握手失败"
        }
      ],
      suggestedAction: "retry"
    };
    const notice = failureNoticeFromDiagnose(diagnosis, "https://example.com/");
    // Not a challenge — no overlay
    expect(notice).toBeNull();
  });

  it("maps frame_blocked risk to access_control_challenge with open_direct", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://example.com/",
      finalUrl: "https://example.com/",
      stage: "risk",
      preflightStatus: 200,
      risks: [
        {
          code: "frame_blocked",
          message: "目标站点声明限制 iframe 嵌入"
        }
      ],
      suggestedAction: "open_direct"
    };
    // 嵌入策略限制现在也会触发直接打开覆盖层，方便用户绕过 iframe 限制。
    const notice = failureNoticeFromDiagnose(diagnosis, "https://example.com/");
    expect(notice).not.toBeNull();
    expect(notice!.kind).toBe("access_control_challenge");
    expect(notice!.directUrl).toBe("https://example.com/");
  });

  it("maps csp_frame_ancestors risk to access_control_challenge with directUrl", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://example.com/",
      finalUrl: "https://example.com/",
      stage: "risk",
      preflightStatus: 200,
      risks: [
        {
          code: "csp_frame_ancestors",
          message: "目标站点 CSP 策略禁止 frame-ancestors 嵌入"
        }
      ],
      suggestedAction: "open_direct"
    };
    const notice = failureNoticeFromDiagnose(diagnosis, "https://example.com/");
    expect(notice).not.toBeNull();
    expect(notice!.kind).toBe("access_control_challenge");
    expect(notice!.directUrl).toBe("https://example.com/");
    expect(notice!.blocking).toBe(true);
  });

  it("security blocked overlay has no direct-open button path", () => {
    const diagnosis: DiagnoseResponse = {
      ok: true,
      url: "https://blocked.test/",
      finalUrl: "https://blocked.test/",
      stage: "risk",
      preflightStatus: null,
      blocking: true,
      risks: [
        {
          code: "security_level_unsupported",
          message: "该站点不支持在当前安全级别下通过代理访问"
        }
      ]
    };
    const notice = failureNoticeFromDiagnose(diagnosis, "https://blocked.test/");
    expect(notice).toMatchObject({
      kind: "security_level_unsupported",
      blocking: true
    });
    // security_level_unsupported should NOT have a directUrl
    expect(notice!.directUrl).toBeUndefined();
  });

  it("does not flag DNS failure as an access_control_challenge", () => {
    const diagnosis: DiagnoseResponse = {
      ok: false,
      error: "Cannot resolve host: example.invalid",
      stage: "dns",
      code: "dns_failure"
    };
    const notice = failureNoticeFromDiagnose(diagnosis, "https://example.invalid/");
    // DNS 失败不是 captcha 也不是风控，不应显示 direct-open overlay
    expect(notice).toBeNull();
  });
});
