import { describe, expect, it } from "vitest";
import {
  classifyAo3DiagnosticScope,
  describeDocumentSample,
  describeProxyPreflightRisks,
  extractStaticResourceCandidates,
  summarizeDiagnosticHeaders,
  preflightProxyTarget
} from "../src/proxyPreflight.js";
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
      expect.arrayContaining([expect.objectContaining({ code: "rate_limited" })])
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
