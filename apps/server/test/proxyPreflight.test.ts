import { describe, expect, it } from "vitest";
import {
  classifyAo3DiagnosticScope,
  describeDocumentSample,
  extractStaticResourceCandidates,
  summarizeDiagnosticHeaders,
  preflightProxyTarget
} from "../src/proxyPreflight.js";
import {
  buildPreflightDiagnostics,
  describeProxyPreflightRisks
} from "../src/proxyRiskClassifiers.js";
import { loadConfig } from "../src/config.js";
import { SECURITY_LEVEL_UNSUPPORTED_CODE } from "../src/security/urlGuard.js";

describe("proxy preflight compatibility risks", () => {
  it("detects common response-level compatibility blockers", () => {
    expect(
      describeProxyPreflightRisks(503, {
        server: "cloudflare",
        "cf-mitigated": "challenge"
      })
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "cloudflare_challenge" }),
        expect.objectContaining({ code: "upstream_error" })
      ])
    );

    expect(
      describeProxyPreflightRisks(525, {
        server: "cloudflare",
        "content-type": "text/html"
      })
    ).toEqual([
      expect.objectContaining({
        code: "cloudflare_ssl_handshake_failed",
        message: expect.stringContaining("SSL 握手失败")
      })
    ]);

    expect(describeProxyPreflightRisks(429, {})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "rate_limited",
          message: expect.stringContaining("无法保证继续访问")
        })
      ])
    );

    expect(
      describeProxyPreflightRisks(
        200,
        {
          "content-type": "text/html",
          "x-frame-options": "SAMEORIGIN"
        },
        { includeEmbedPolicyRisks: true }
      )
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "frame_blocked" })])
    );

    expect(
      describeProxyPreflightRisks(
        200,
        {
          "content-type": "text/html",
          "content-security-policy": "frame-ancestors 'self'"
        },
        { includeEmbedPolicyRisks: true }
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "csp_frame_ancestors" })
      ])
    );
  });

  it("classifies challenge and access-control risks as direct-open diagnostics", () => {
    const challengeDiagnostics = buildPreflightDiagnostics([
      {
        code: "cloudflare_challenge",
        message: "目标站点正在进行 Cloudflare/浏览器验证，代理内无法保证完成验证"
      }
    ]);
    const rateLimitDiagnostics = buildPreflightDiagnostics([
      {
        code: "rate_limited",
        message: "目标站点正在限流或进行访问控制"
      }
    ]);

    expect(challengeDiagnostics).toMatchObject({
      stage: "risk",
      riskKind: "cloudflare_challenge",
      retryable: false,
      suggestedAction: "open_direct"
    });
    expect(rateLimitDiagnostics).toMatchObject({
      stage: "risk",
      riskKind: "rate_limited",
      retryable: false,
      suggestedAction: "open_direct"
    });
  });

  it("does not use embed headers as preflight blockers by default", () => {
    expect(
      describeProxyPreflightRisks(200, {
        "content-type": "text/html",
        "x-frame-options": "SAMEORIGIN",
        "content-security-policy": "frame-ancestors 'self'"
      })
    ).toEqual([]);
  });

  it("includes hcaptcha_challenge risk for hCaptcha detection", () => {
    const risks = describeProxyPreflightRisks(200, {
      "content-type": "text/html",
      "set-cookie": "hcaptcha_check=1; Path=/"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "hcaptcha_challenge" })
      ])
    );
  });

  it("detects DataDome through x-datadome header", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "datadome",
      "x-datadome": "protected"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "datadome_challenge" })
      ])
    );
  });

  it("detects PerimeterX/HUMAN access control signals", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "HUMAN Security",
      "x-px": "blocked"
    });

    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "perimeterx_challenge" })
      ])
    );
  });

  it("detects F5/Shape access control signals", () => {
    const risks = describeProxyPreflightRisks(429, {
      "content-type": "text/html",
      server: "F5",
      "x-f5-request-id": "req-1",
      "set-cookie": "bm_sz=opaque; Path=/"
    });

    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "f5_shape_challenge" })
      ])
    );
  });

  it("detects login_required for 401 with WWW-Authenticate", () => {
    const risks = describeProxyPreflightRisks(401, {
      "content-type": "text/html",
      "www-authenticate": 'Bearer realm="example"'
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "login_required" })
      ])
    );
  });

  it("detects access_denied for 401 without WWW-Authenticate", () => {
    const risks = describeProxyPreflightRisks(401, {
      "content-type": "text/html"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "access_denied" })
      ])
    );
  });

  it("detects media_limit for 403 with video content type", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "video/mp4"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "media_limit" })
      ])
    );
  });

  it("detects media_limit for 403 with audio content type", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "audio/mp4"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "media_limit" })
      ])
    );
  });

  it("detects media_limit for HLS playlist 403", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "application/vnd.apple.mpegurl"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "media_limit" })
      ])
    );
  });

  it("detects access_denied for 403 with HTML content type", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "access_denied" })
      ])
    );
  });

  it("detects reCAPTCHA through set-cookie and server header", () => {
    const risksCookie = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      "set-cookie": "_grecaptcha=abc123; Path=/"
    });
    expect(risksCookie).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "recaptcha_challenge" })
      ])
    );

    const risksServer = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "reCAPTCHA/1.0"
    });
    expect(risksServer).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "recaptcha_challenge" })
      ])
    );
  });

  it("detects Cloudflare Turnstile challenge", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      "cf-mitigated": "cf-turnstile",
      "set-cookie": "cf_clearance=...; turnstile=1"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "turnstile_challenge" })
      ])
    );
  });

  it("detects Sucuri WAF signals", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "Sucuri/Cloudproxy",
      "x-sucuri-id": "abc123"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "sucuri_waf" })
      ])
    );
  });

  it("detects AWS CloudFront WAF access control via server header + 403", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "CloudFront",
      "x-amzn-requestid": "req-abc-123"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "cloudfront_waf" })
      ])
    );
  });

  it("detects CloudFront WAF with server header + 403 even without x-amzn-requestid", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "CloudFront"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "cloudfront_waf" })
      ])
    );
  });

  it("detects CloudFront WAF via x-amz-cf-id header + 403", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      "x-amz-cf-id": "abc123def456.cloudfront"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "cloudfront_waf" })
      ])
    );
  });

  it("detects CloudFront WAF via x-amz-cf-pop header + 403", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      "x-amz-cf-pop": "SYD1-P2"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "cloudfront_waf" })
      ])
    );
  });

  it("detects CloudFront WAF via x-cache: Error from cloudfront + 403", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      "x-cache": "Error from cloudfront"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "cloudfront_waf" })
      ])
    );
  });

  it("does not flag CloudFront 5xx as WAF (upstream error path)", () => {
    const risks = describeProxyPreflightRisks(502, {
      "content-type": "text/html",
      server: "CloudFront",
      "x-amz-cf-id": "abc123"
    });
    // 5xx 应走 upstream_error，不应标记为 cloudfront_waf
    expect(
      risks.filter((r) => r.code === "cloudfront_waf")
    ).toHaveLength(0);
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "upstream_error" })
      ])
    );
  });

  it("detects Fastly WAF access control", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "Fastly",
      "x-served-by": "cache-syd10126-SYD",
      "x-fastly-request-id": "abc123"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "fastly_waf" })
      ])
    );
  });

  it("detects Barracuda WAF signals", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      server: "Barracuda",
      "x-barracuda": "blocked"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "barracuda_waf" })
      ])
    );
  });

  it("detects generic WAF via cookie or header patterns", () => {
    const risks = describeProxyPreflightRisks(403, {
      "content-type": "text/html",
      "set-cookie": "bot_protection=1; Path=/"
    });
    expect(risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "generic_waf" })
      ])
    );
  });

  it("maps timeout risk to retry suggested action", () => {
    const diagnostics = buildPreflightDiagnostics([
      {
        code: "timeout",
        message: "预检请求超时，目标站点可能暂时不可用"
      }
    ]);
    expect(diagnostics).toMatchObject({
      stage: "risk",
      riskKind: "timeout",
      retryable: true,
      suggestedAction: "retry"
    });
  });

  it("maps dns_failure risk to retry suggested action", () => {
    const diagnostics = buildPreflightDiagnostics([
      {
        code: "dns_failure",
        message: "目标站点 DNS 解析失败"
      }
    ]);
    expect(diagnostics).toMatchObject({
      stage: "risk",
      riskKind: "dns_failure",
      retryable: true,
      suggestedAction: "retry"
    });
  });

  it("maps all new WAF/challenge risks to direct-open action", () => {
    for (const code of [
      "recaptcha_challenge",
      "turnstile_challenge",
      "sucuri_waf",
      "cloudfront_waf",
      "fastly_waf",
      "barracuda_waf",
      "generic_waf"
    ] as const) {
      expect(
        buildPreflightDiagnostics([{ code, message: "test" }])
      ).toMatchObject({
        retryable: false,
        suggestedAction: "open_direct"
      });
    }
  });

  it("maps Cloudflare SSL handshake failure to retry without direct-open", () => {
    const diagnostics = buildPreflightDiagnostics([
      {
        code: "cloudflare_ssl_handshake_failed",
        message: "Cloudflare 与目标源站 SSL 握手失败"
      }
    ]);
    expect(diagnostics).toMatchObject({
      stage: "risk",
      riskKind: "cloudflare_ssl_handshake_failed",
      retryable: true,
      suggestedAction: "retry"
    });
  });

  it("returns empty risks for clean responses", () => {
    expect(
      describeProxyPreflightRisks(200, {
        "content-type": "text/html",
        server: "nginx"
      })
    ).toEqual([]);
  });

  it("returns a blocking security risk for denylisted hosts", async () => {
    const config = loadConfig({
      nodeEnv: "test",
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      proxyAllowedHosts: ["*"],
      proxySecurityBlockedHosts: ["blocked.test"]
    });

    await expect(preflightProxyTarget("https://blocked.test", config)).resolves.toMatchObject({
      ok: true,
      status: null,
      risks: [{ code: SECURITY_LEVEL_UNSUPPORTED_CODE }],
      diagnostics: {
        stage: "risk",
        riskKind: SECURITY_LEVEL_UNSUPPORTED_CODE,
        blocking: true,
        retryable: false
      }
    });
  });

  it("summarizes diagnostic headers without exposing cookie values", () => {
    const summary = summarizeDiagnosticHeaders({
      "content-type": "text/html; charset=utf-8",
      server: "cloudflare",
      "set-cookie": ["private_session=secret", "prefs=secret"],
      "content-security-policy": "frame-ancestors 'self'",
      "x-frame-options": "SAMEORIGIN",
      "cf-ray": "abc-SYD"
    });

    expect(summary).toMatchObject({
      contentType: "text/html; charset=utf-8",
      server: "cloudflare",
      contentSecurityPolicy: "frame-ancestors 'self'",
      xFrameOptions: "SAMEORIGIN",
      cfRay: "abc-SYD",
      setCookieCount: 2
    });
    expect(JSON.stringify(summary)).not.toContain("secret");
  });

  it("classifies AO3 paths for low-risk diagnostics", () => {
    expect(classifyAo3DiagnosticScope(new URL("https://archiveofourown.org/"))).toBe("home");
    expect(classifyAo3DiagnosticScope(new URL("https://archiveofourown.org/users/login"))).toBe("login");
    expect(classifyAo3DiagnosticScope(new URL("https://archiveofourown.org/works/123"))).toBe("public_work");
    expect(classifyAo3DiagnosticScope(new URL("https://archiveofourown.org/works/123/chapters/456"))).toBe("public_work");
    expect(classifyAo3DiagnosticScope(new URL("https://archiveofourown.org/works/search?work_search%5Bquery%5D=test"))).toBe("search");
  });

  it("detects empty document samples without treating normal AO3 pages as empty", () => {
    expect(
      describeDocumentSample(
        200,
        { "content-type": "text/html" },
        "<!doctype html><title></title>"
      )
    ).toMatchObject({
      empty: true,
      emptyReason: expect.stringContaining("文本过少")
    });

    expect(
      describeDocumentSample(
        200,
        { "content-type": "text/html" },
        "<main id=\"main\"><h1>Archive of Our Own</h1><p>Works and bookmarks</p></main>"
      )
    ).toMatchObject({ empty: false });
  });

  it("extracts only same-origin AO3 static resources for shallow checks", () => {
    const resources = extractStaticResourceCandidates(
      [
        "<link rel=\"stylesheet\" href=\"/stylesheets/site.css\">",
        "<script src=\"/javascripts/app.js\"></script>",
        "<img src=\"https://images.example.test/user-art.png\">",
        "<link rel=\"icon\" href=\"/favicon.ico\">"
      ].join(""),
      new URL("https://archiveofourown.org/works/123")
    );

    expect(resources).toEqual([
      { url: "https://archiveofourown.org/stylesheets/site.css", kind: "stylesheet" },
      { url: "https://archiveofourown.org/javascripts/app.js", kind: "script" },
      { url: "https://archiveofourown.org/favicon.ico", kind: "icon" }
    ]);
  });
});
