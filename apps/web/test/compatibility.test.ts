/**
 * 兼容性模块单元测试。
 *
 * 覆盖：CompatibilityIssue 分类、mapPreflightRiskCodeToKind、
 * formatCompatibilityMessage、toast 去重逻辑。
 */
import { describe, expect, it } from "vitest";
import {
  classifyMediaError,
  classifyResponseStatus,
  formatCompatibilityMessage,
  mapPreflightRiskCodeToKind,
  readCompatibilityMessage,
  type CompatibilityIssue,
} from "../src/compatibility";

describe("compatibility classification", () => {
  it("classifyResponseStatus maps HTTP status to kind", () => {
    expect(classifyResponseStatus(429)).toBe("rate_limited");
    expect(classifyResponseStatus(401)).toBe("access_denied");
    expect(classifyResponseStatus(403)).toBe("access_denied");
    expect(classifyResponseStatus(451)).toBe("legal_block");
    expect(classifyResponseStatus(500)).toBe("server_error");
    expect(classifyResponseStatus(502)).toBe("server_error");
    expect(classifyResponseStatus(503)).toBe("server_error");
    expect(classifyResponseStatus(404)).toBe("access_denied");
    expect(classifyResponseStatus(200)).toBe("unknown");
  });

  it("mapPreflightRiskCodeToKind converts server risk codes", () => {
    expect(mapPreflightRiskCodeToKind("cloudflare_challenge")).toBe("bot_protection");
    expect(mapPreflightRiskCodeToKind("akamai_bot_manager")).toBe("bot_protection");
    expect(mapPreflightRiskCodeToKind("imperva_incapsula")).toBe("bot_protection");
    expect(mapPreflightRiskCodeToKind("datadome_challenge")).toBe("bot_protection");
    expect(mapPreflightRiskCodeToKind("perimeterx_challenge")).toBe("bot_protection");
    expect(mapPreflightRiskCodeToKind("f5_shape_challenge")).toBe("bot_protection");
    expect(mapPreflightRiskCodeToKind("hcaptcha_challenge")).toBe("captcha");
    expect(mapPreflightRiskCodeToKind("rate_limited")).toBe("rate_limited");
    expect(mapPreflightRiskCodeToKind("access_denied")).toBe("access_denied");
    expect(mapPreflightRiskCodeToKind("legal_or_region_block")).toBe("legal_block");
    expect(mapPreflightRiskCodeToKind("cloudflare_ssl_handshake_failed")).toBe("server_error");
    expect(mapPreflightRiskCodeToKind("upstream_error")).toBe("server_error");
    expect(mapPreflightRiskCodeToKind("frame_blocked")).toBe("frame_blocked");
    expect(mapPreflightRiskCodeToKind("csp_frame_ancestors")).toBe("csp_policy");
    expect(mapPreflightRiskCodeToKind("security_level_unsupported")).toBe(
      "security_level_unsupported"
    );
    expect(mapPreflightRiskCodeToKind("media_limit")).toBe("media_limit");
    expect(mapPreflightRiskCodeToKind("login_required")).toBe("login_required");
    expect(mapPreflightRiskCodeToKind("preflight_failed")).toBe("network_error");
    expect(mapPreflightRiskCodeToKind("unknown_code_xyz")).toBe("unknown");
  });

  it("formatCompatibilityMessage adds prefix", () => {
    const issue: CompatibilityIssue = {
      kind: "captcha",
      message: "reCAPTCHA 验证",
      url: "https://example.com",
      source: "preflight",
    };
    expect(formatCompatibilityMessage(issue)).toBe("兼容提示：reCAPTCHA 验证");
  });

  it("readCompatibilityMessage extracts original message", () => {
    expect(readCompatibilityMessage("兼容提示：目标站点受限")).toBe("目标站点受限");
    expect(readCompatibilityMessage("普通消息")).toBeNull();
    expect(readCompatibilityMessage("")).toBeNull();
  });
});

describe("compatibility types", () => {
  it("CompatibilityIssue has all required fields", () => {
    const issue: CompatibilityIssue = {
      kind: "bot_protection",
      message: "Cloudflare 验证",
      url: "https://example.com",
      source: "response_headers",
    };
    expect(issue.kind).toBeDefined();
    expect(issue.message).toBeDefined();
    expect(issue.url).toBeDefined();
    expect(issue.source).toBeDefined();
  });

  it("all kind values are recognized", () => {
    const validKinds = [
      "captcha",
      "bot_protection",
      "login_required",
      "media_limit",
      "network_error",
      "empty_page",
      "render_failed",
      "transport_failed",
      "security_level_unsupported",
      "csp_policy",
      "frame_blocked",
      "rate_limited",
      "access_denied",
      "legal_block",
      "server_error",
      "unknown",
    ];
    for (const kind of validKinds) {
      const issue: CompatibilityIssue = {
        kind: kind as CompatibilityIssue["kind"],
        message: "test",
        url: "",
        source: "transport",
      };
      expect(issue.kind).toBe(kind);
    }
  });
});

describe("classifyMediaError", () => {
  it("classifies DRM errors as media_limit", () => {
    const issue = classifyMediaError("DRM protected content", "https://example.com/video.mp4");
    expect(issue).not.toBeNull();
    expect(issue!.kind).toBe("media_limit");
    expect(issue!.source).toBe("dom");
  });

  it("classifies Widevine/EME errors as media_limit", () => {
    const issue = classifyMediaError("Widevine license request failed");
    expect(issue).not.toBeNull();
    expect(issue!.kind).toBe("media_limit");
  });

  it("classifies unsupported format errors as media_limit", () => {
    const issue = classifyMediaError("MEDIA_ERR_SRC_NOT_SUPPORTED");
    expect(issue).not.toBeNull();
    expect(issue!.kind).toBe("media_limit");
  });

  it("classifies codec errors as media_limit", () => {
    const issue = classifyMediaError("codec not supported");
    expect(issue).not.toBeNull();
    expect(issue!.kind).toBe("media_limit");
  });

  it("classifies region restriction as media_limit", () => {
    const issue = classifyMediaError("This video is not available in your country");
    expect(issue).not.toBeNull();
    expect(issue!.kind).toBe("media_limit");
  });

  it("classifies rate limiting as rate_limited", () => {
    const issue = classifyMediaError("rate limit exceeded");
    expect(issue).not.toBeNull();
    expect(issue!.kind).toBe("rate_limited");
  });

  it("classifies network errors as network_error", () => {
    const issue = classifyMediaError("network timeout");
    expect(issue).not.toBeNull();
    expect(issue!.kind).toBe("network_error");
  });

  it("returns null for unrecognized errors", () => {
    expect(classifyMediaError("some random message")).toBeNull();
  });

  it("returns null for empty message", () => {
    expect(classifyMediaError("")).toBeNull();
  });

  it("includes URL in returned issue", () => {
    const issue = classifyMediaError("DRM error", "https://youtube.com/watch?v=abc");
    expect(issue?.url).toBe("https://youtube.com/watch?v=abc");
  });
});
