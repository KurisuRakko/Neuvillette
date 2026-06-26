/**
 * /api/proxy/diagnose 端点测试。
 *
 * 覆盖：未登录 401、危险 URL 阻断、正常 URL 诊断、DuckDuckGo Lite 探测、
 * redirect 后 SSRF/DNS 校验。
 */
import dns from "node:dns";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { SECURITY_LEVEL_UNSUPPORTED_CODE } from "../src/security/urlGuard.js";

const cleanupDirs: string[] = [];

async function buildTestApp(
  config: { proxySecurityBlockedHosts?: string[] } = {}
): Promise<FastifyInstance> {
  const dir = mkdtempSync(join(tmpdir(), "neuvillette-diagnose-"));
  cleanupDirs.push(dir);
  writeFileSync(join(dir, "index.html"), "<!doctype html><div id=\"root\"></div>");

  return buildApp({
    config: {
      nodeEnv: "test",
      appBaseUrl: new URL("http://127.0.0.1:8787"),
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      webDistDir: dir,
      devAuthEnabled: true,
      proxyAllowedHosts: ["*"],
      proxySecurityBlockedHosts: config.proxySecurityBlockedHosts || [],
    },
  });
}

afterAll(() => {
  for (const dir of cleanupDirs) {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* cleanup */ }
  }
});

async function loginAsDev(app: Awaited<ReturnType<typeof buildApp>>): Promise<string> {
  const response = await app.inject({
    method: "GET",
    url: "/auth/dev-login",
  });
  const setCookie = response.headers["set-cookie"];
  if (typeof setCookie !== "string") throw new Error("No session cookie");
  return setCookie.split(";")[0];
}

describe("/api/proxy/diagnose", () => {
  it("returns 401 when not authenticated", async () => {
    const app = await buildTestApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=https://example.com",
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("blocks localhost URLs", async () => {
    const app = await buildTestApp();
    const cookie = await loginAsDev(app);

    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=http://localhost:8080",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(false);
    expect(body.stage).toBe("validate");
    await app.close();
  });

  it("blocks URLs with credentials", async () => {
    const app = await buildTestApp();
    const cookie = await loginAsDev(app);

    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=https://user:pass@example.com",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(false);
    await app.close();
  });

  it("returns structured diagnose result for valid URL", async () => {
    const app = await buildTestApp();
    const cookie = await loginAsDev(app);

    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=https://lite.duckduckgo.com/lite/",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(true);
    expect(body.url).toBeDefined();
    expect(body.finalUrl).toBeDefined();
    expect(body.stage).toBeDefined();
    expect(Array.isArray(body.risks)).toBe(true);
    // stage 应为 "done"（无风险）或 "risk"（有风险）
    expect(["done", "risk"]).toContain(body.stage);
    await app.close();
  });

  it("rejects when URL parameter is missing", async () => {
    const app = await buildTestApp();
    const cookie = await loginAsDev(app);

    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(false);
    expect(body.error).toBe("URL is required");
    await app.close();
  });

  it("rejects unsupported protocols", async () => {
    const app = await buildTestApp();
    const cookie = await loginAsDev(app);

    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=ftp://example.com",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(false);
    expect(body.stage).toBe("validate");
    await app.close();
  });

  it("returns dns_failure code for unresolvable hostnames", async () => {
    const app = await buildTestApp();
    const cookie = await loginAsDev(app);

    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=https://definitely-nonexistent.invalid/",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(false);
    expect(body.stage).toBe("dns");
    // DNS 失败应有 code: "dns_failure"，便于前端区分 DNS 错误和 captcha
    expect(body.code).toBe("dns_failure");
    await app.close();
  });

  it("returns a blocking security diagnostic without DNS lookup", async () => {
    const app = await buildTestApp({
      proxySecurityBlockedHosts: ["blocked.test", "*.cult.test"],
    });
    const cookie = await loginAsDev(app);
    const dnsSpy = vi.spyOn(dns.promises, "lookup");

    const response = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=https://blocked.test/path",
      headers: { cookie },
    });

    expect(response.statusCode).toBe(200);
    expect(dnsSpy).not.toHaveBeenCalled();
    expect(response.json()).toMatchObject({
      ok: true,
      stage: "risk",
      finalUrl: "https://blocked.test/path",
      blocking: true,
      preflightStatus: null,
      risks: [
        {
          code: SECURITY_LEVEL_UNSUPPORTED_CODE,
          message: "该站点不支持在当前安全级别下通过代理访问",
        },
      ],
    });

    dnsSpy.mockRestore();
    await app.close();
  });
});
