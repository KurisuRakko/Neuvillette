import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildApp,
  compactBareResponseHeaders,
  createBareHttpsAgent,
  redactRequestUrlForLog
} from "../src/app.js";
import type { AppConfig } from "../src/types.js";
import { SECURITY_LEVEL_UNSUPPORTED_CODE } from "../src/security/urlGuard.js";

const apps: Array<{ app: FastifyInstance; dir: string }> = [];

async function makeApp(
  devAuthEnabled = false,
  configOverrides: Partial<AppConfig> = {}
) {
  const dir = mkdtempSync(join(tmpdir(), "neuvillette-web-"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><div id=\"root\"></div>");

  const app = await buildApp({
    config: {
      nodeEnv: "test",
      appBaseUrl: new URL("http://127.0.0.1:8787"),
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      webDistDir: dir,
      devAuthEnabled,
      proxyAllowedHosts: ["*"],
      proxySecurityBlockedHosts: [],
      ...configOverrides
    }
  });

  apps.push({ app, dir });
  return app;
}

function cookieHeader(setCookie: string | string[] | undefined): string {
  if (!setCookie) return "";
  const values = Array.isArray(setCookie) ? setCookie : [setCookie];
  return values.map((value) => value.split(";")[0]).join("; ");
}

afterEach(async () => {
  vi.unstubAllGlobals();
  while (apps.length) {
    const current = apps.pop()!;
    await current.app.close();
    rmSync(current.dir, { recursive: true, force: true });
  }
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function mockPriestess(
  options: { initialExpiresIn?: number; exchangeStatus?: number } = {}
) {
  const calls: Array<{ url: string; body?: unknown }> = [];
  const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url: url.href, body });

    if (url.pathname.includes("/apps/neuvillette-web/config")) {
      return jsonResponse({
        login_url: "https://api.rakko.cn/auth/priestess/oidc/login?app_id=neuvillette-web",
        endpoints: {
          exchange: "https://api.rakko.cn/auth/priestess/oidc/exchange",
          refresh: "https://api.rakko.cn/auth/priestess/oidc/refresh",
          logout: "https://api.rakko.cn/auth/priestess/oidc/logout",
          me: "https://api.rakko.cn/auth/priestess/oidc/me"
        }
      });
    }

    if (url.pathname.endsWith("/exchange")) {
      if (options.exchangeStatus && options.exchangeStatus >= 400) {
        return jsonResponse({ error: "login_code_expired" }, options.exchangeStatus);
      }

      return jsonResponse({
        access_token: "access-initial",
        expires_in: options.initialExpiresIn ?? 900,
        refresh_token: "refresh-initial",
        refresh_expires_in: 3600,
        token_type: "Bearer",
        user: { sub: "plu_1", email: "mikaela@example.com", name: "Mikaela" }
      });
    }

    if (url.pathname.endsWith("/refresh")) {
      return jsonResponse({
        access_token: "access-rotated",
        expires_in: 900,
        refresh_token: "refresh-rotated",
        refresh_expires_in: 3600,
        token_type: "Bearer",
        user: { sub: "plu_1", email: "mikaela@example.com", name: "Mikaela" }
      });
    }

    if (url.pathname.endsWith("/logout")) {
      return jsonResponse({ ok: true });
    }

    if (url.pathname.endsWith("/me")) {
      const authorization = new Headers(init?.headers).get("authorization");
      return jsonResponse({
        app_id: "neuvillette-web",
        user: {
          sub: "plu_1",
          email: "mikaela@example.com",
          name: authorization?.includes("rotated") ? "Mikaela" : "Mikaela"
        }
      });
    }

    return jsonResponse({ error: "not_found" }, 404);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

async function startPriestessAuth(app: FastifyInstance) {
  const response = await app.inject({
    method: "POST",
    url: "/auth/login/start"
  });
  expect(response.statusCode).toBe(200);
  const body = response.json() as { loginUrl: string; state: string };
  expect(body.loginUrl).toContain("/auth/priestess/oidc/login");
  expect(body.state).toEqual(expect.any(String));
  return {
    cookie: cookieHeader(response.headers["set-cookie"]),
    state: body.state
  };
}

describe("request log redaction", () => {
  it("removes transport tokens and full target query strings", () => {
    expect(
      redactRequestUrlForLog("/bare-session/secret-token/v3/?cache=abc")
    ).toBe("/bare-session/[redacted]/v3/?cache=abc");

    const redacted = decodeURIComponent(
      redactRequestUrlForLog(
        "/api/proxy/validate?url=https%3A%2F%2Faccounts.google.com%2FServiceLogin%3Fcontinue%3Dsecret"
      )
    );
    const redactedPreflight = decodeURIComponent(
      redactRequestUrlForLog(
        "/api/proxy/preflight?url=https%3A%2F%2Faccounts.google.com%2FServiceLogin%3Fcontinue%3Dsecret"
      )
    );

    expect(redacted).toBe(
      "/api/proxy/validate?url=[host:accounts.google.com]"
    );
    expect(redactedPreflight).toBe(
      "/api/proxy/preflight?url=[host:accounts.google.com]"
    );
    expect(redacted).not.toContain("ServiceLogin");
    expect(redacted).not.toContain("secret");
    expect(redactedPreflight).not.toContain("ServiceLogin");
    expect(redactedPreflight).not.toContain("secret");
  });
});

describe("Bare outbound transport", () => {
  it("compacts serialized Bare response headers before nginx sees them", () => {
    const oversizedPolicy = `default-src 'self'; ${"script-src ".repeat(400)}`;
    const compacted = compactBareResponseHeaders({
      "content-security-policy": oversizedPolicy,
      "cross-origin-opener-policy": "same-origin",
      "report-to": `{"group":"default","endpoints":[${"{}".repeat(200)}]}`,
      "strict-transport-security": "max-age=31536000",
      "x-frame-options": "SAMEORIGIN",
      "accept-ranges": "bytes",
      "cf-ray": "abc-SYD",
      "content-range": "bytes 0-99/100",
      "content-type": "text/html; charset=utf-8",
      etag: "\"abc\"",
      "last-modified": "Tue, 23 Jun 2026 00:00:00 GMT",
      location: "https://x.com/X",
      server: "cloudflare envoy",
      "set-cookie": ["sid=abc; Path=/; HttpOnly", "prefs=1; Path=/"],
      "www-authenticate": "Bearer realm=\"example\""
    });

    expect(compacted).not.toHaveProperty("content-security-policy");
    expect(compacted).not.toHaveProperty("cross-origin-opener-policy");
    expect(compacted).not.toHaveProperty("report-to");
    expect(compacted).not.toHaveProperty("strict-transport-security");
    expect(compacted).not.toHaveProperty("x-frame-options");
    expect(compacted).toMatchObject({
      "accept-ranges": "bytes",
      "cf-ray": "abc-SYD",
      "content-range": "bytes 0-99/100",
      "content-type": "text/html; charset=utf-8",
      etag: "\"abc\"",
      "last-modified": "Tue, 23 Jun 2026 00:00:00 GMT",
      location: "https://x.com/X",
      server: "cloudflare envoy",
      "set-cookie": ["sid=abc; Path=/; HttpOnly", "prefs=1; Path=/"],
      "www-authenticate": "Bearer realm=\"example\""
    });
    expect(JSON.stringify(compacted).length).toBeLessThan(
      JSON.stringify({
        ...compacted,
        "content-security-policy": oversizedPolicy
      }).length
    );
  });

  it("pins HTTPS document requests to HTTP/1.1 ALPN", () => {
    const agent = createBareHttpsAgent();

    expect(agent.options).toMatchObject({
      keepAlive: true,
      ALPNProtocols: ["http/1.1"]
    });

    agent.destroy();
  });
});

describe("app auth boundary", () => {
  it("keeps the public shell open while proxy routes require auth", async () => {
    const app = await makeApp();

    const shell = await app.inject({ method: "GET", url: "/" });
    expect(shell.statusCode).toBe(200);

    const session = await app.inject({ method: "GET", url: "/api/session" });
    expect(session.statusCode).toBe(200);
    expect(session.headers["cache-control"]).toBe("no-store");
    expect(session.json()).toMatchObject({
      authenticated: false,
      proxyReady: false
    });
    expect(session.json()).not.toHaveProperty("transportToken");

    for (const url of [
      "/sw.js",
      "/api/proxy/preflight?url=https%3A%2F%2Fexample.com",
      "/api/proxy/transport-token",
      "/scram/scramjet.js",
      "/scram/scramjet_bundled.js",
      "/scram/scramjet.wasm",
      "/controller/controller.sw.js",
      "/controller/controller.api.js",
      "/bare-transport/index.mjs",
      "/bare/v3/",
      "/bare-session/not-a-token/v3/"
    ]) {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode).toBe(401);
    }
  });

  it("sets a dev session only when enabled and logout returns purge signal", async () => {
    const app = await makeApp(true);
    const login = await app.inject({ method: "GET", url: "/auth/dev-login" });
    const cookie = cookieHeader(login.headers["set-cookie"]);

    expect(login.statusCode).toBe(302);
    expect(cookie).toContain("neuvillette_session=");

    const session = await app.inject({
      method: "GET",
      url: "/api/session",
      headers: { cookie }
    });
    expect(session.json()).toMatchObject({
      authenticated: true,
      proxyReady: true,
      devAuthAvailable: true
    });
    expect(session.headers["cache-control"]).toBe("no-store");
    expect(session.json().transportToken).toEqual(expect.any(String));

    const worker = await app.inject({
      method: "GET",
      url: "/sw.js",
      headers: { cookie }
    });
    expect(worker.statusCode).toBe(200);
    expect(worker.body).toContain("$scramjetController.shouldRoute");
    expect(worker.body).toContain("skipWaiting");
    expect(worker.body).toContain("clients.claim");
    expect(worker.body).toContain("readProxyPathTarget");
    expect(worker.body).toContain("sec-fetch-dest");
    expect(worker.body).toContain("hasNoInitiatingClient");
    expect(worker.body).toContain("fetchDestination === \"document\"");
    expect(worker.body).toContain("hasNoInitiatingClient &&");
    expect(worker.body).toContain("Response.redirect(createShellRedirectUrl");
    expect(worker.body).toContain("addProxyDocumentIsolationHeaders");
    expect(worker.body).toContain("Cross-Origin-Embedder-Policy");
    expect(worker.body).toContain("normalizeMalformedProxyResource");
    expect(worker.body).toContain("readMalformedProxyRelativePath");
    expect(worker.body).toContain("isScramjetVirtualWasmRequest");
    expect(worker.body).toContain("scramjet.wasm.js");
    expect(worker.body).toContain("createProxyNoContentResponse");
    expect(worker.body).toContain("eventWithRequest(event, normalized)");
    expect(worker.body).toContain(
      "neuvillette-static-scramjet-2-0-67-alpha-2-controller-0-0-14"
    );
    expect(worker.headers["cache-control"]).toBe("no-store");

    const scramjet = await app.inject({
      method: "GET",
      url: "/scram/scramjet.js",
      headers: { cookie }
    });
    expect(scramjet.statusCode).toBe(200);
    expect(scramjet.body).toContain("$scramjet");
    // Scramjet/Controller/Bare 静态资源使用可重验证私有缓存（版本由 pnpm 锁定）
    expect(scramjet.headers["cache-control"]).toBe("private, must-revalidate");

    const controller = await app.inject({
      method: "GET",
      url: "/controller/controller.sw.js",
      headers: { cookie }
    });
    expect(controller.statusCode).toBe(200);
    expect(controller.body).toContain("$scramjetController");
    expect(controller.body).not.toContain(
      "timed out waiting for set cookie response"
    );
    expect(controller.headers["cache-control"]).toBe("private, must-revalidate");

    const transportToken = await app.inject({
      method: "GET",
      url: "/api/proxy/transport-token",
      headers: { cookie }
    });
    expect(transportToken.statusCode).toBe(200);
    expect(transportToken.headers["cache-control"]).toBe("no-store");
    expect(transportToken.json()).toMatchObject({
      expiresInSeconds: 60 * 60 * 8
    });
    expect(transportToken.json().token).toEqual(expect.any(String));

    const barePost = await app.inject({
      method: "POST",
      url: `/bare-session/${encodeURIComponent(
        transportToken.json().token
      )}/v3/`,
      headers: {
        "content-type": "application/x-neuvillette-test"
      },
      payload: "raw-body"
    });
    expect(barePost.statusCode).not.toBe(415);
    expect(barePost.body).toContain("Header was not specified");

    const blockedPreflight = await app.inject({
      method: "GET",
      url: "/api/proxy/preflight?url=http%3A%2F%2Flocalhost",
      headers: { cookie }
    });
    expect(blockedPreflight.statusCode).toBe(200);
    expect(blockedPreflight.json()).toMatchObject({
      ok: false,
      error: "Localhost destinations are not allowed"
    });

    const logout = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie }
    });
    expect(logout.statusCode).toBe(200);
    expect(logout.json()).toMatchObject({
      ok: true,
      purgeProxyStorage: true
    });
  });

  it("returns structured security errors for denylisted hosts", async () => {
    const app = await makeApp(true, {
      proxySecurityBlockedHosts: ["blocked.test", "*.cult.test"]
    });
    const login = await app.inject({ method: "GET", url: "/auth/dev-login" });
    const cookie = cookieHeader(login.headers["set-cookie"]);

    const validate = await app.inject({
      method: "GET",
      url: "/api/proxy/validate?url=https%3A%2F%2Fblocked.test",
      headers: { cookie }
    });
    expect(validate.statusCode).toBe(200);
    expect(validate.json()).toMatchObject({
      ok: false,
      error: "安全级别不支持",
      code: SECURITY_LEVEL_UNSUPPORTED_CODE,
      blocking: true
    });

    const preflight = await app.inject({
      method: "GET",
      url: "/api/proxy/preflight?url=https%3A%2F%2Finner.cult.test",
      headers: { cookie }
    });
    expect(preflight.statusCode).toBe(200);
    expect(preflight.json()).toMatchObject({
      ok: true,
      status: null,
      risks: [{ code: SECURITY_LEVEL_UNSUPPORTED_CODE }],
      diagnostics: {
        riskKind: SECURITY_LEVEL_UNSUPPORTED_CODE,
        blocking: true
      }
    });

    const diagnose = await app.inject({
      method: "GET",
      url: "/api/proxy/diagnose?url=https%3A%2F%2Fblocked.test%2Fpath",
      headers: { cookie }
    });
    expect(diagnose.statusCode).toBe(200);
    expect(diagnose.json()).toMatchObject({
      ok: true,
      stage: "risk",
      blocking: true,
      risks: [{ code: SECURITY_LEVEL_UNSUPPORTED_CODE }]
    });
  });

  it("exchanges a Priestess login_code and stores tokens server-side only", async () => {
    const { calls } = mockPriestess();
    const app = await makeApp();
    const auth = await startPriestessAuth(app);
    const callback = await app.inject({
      method: "POST",
      url: "/auth/callback",
      headers: { cookie: auth.cookie },
      payload: { login_code: "code-123", state: auth.state }
    });
    const cookie = cookieHeader(callback.headers["set-cookie"]);

    expect(callback.statusCode).toBe(200);
    expect(cookie).toContain("neuvillette_session=");
    expect(callback.json()).toMatchObject({
      ok: true,
      user: { id: "plu_1", email: "mikaela@example.com", name: "Mikaela" },
      proxyReady: true
    });
    expect(callback.body).not.toContain("refresh-initial");
    expect(calls.some((call) => call.url.includes("/exchange"))).toBe(true);
    expect(calls.some((call) => call.url.includes("/me"))).toBe(true);

    const session = await app.inject({
      method: "GET",
      url: "/api/session",
      headers: { cookie }
    });
    expect(session.json()).toMatchObject({
      authenticated: true,
      proxyReady: true,
      user: { id: "plu_1", email: "mikaela@example.com", name: "Mikaela" }
    });
    expect(session.body).not.toContain("access-initial");
    expect(session.body).not.toContain("refresh-initial");
  });

  it("bridges direct login requests through a state-aware redirect page", async () => {
    mockPriestess();
    const app = await makeApp();
    const login = await app.inject({ method: "GET", url: "/auth/login" });

    expect(login.statusCode).toBe(200);
    expect(login.headers["content-type"]).toContain("text/html");
    expect(cookieHeader(login.headers["set-cookie"])).toContain(
      "neuvillette_auth_state="
    );
    expect(login.body).toContain("sessionStorage.setItem");
    expect(login.body).toContain("location.replace");
    expect(login.body).toContain("https://api.rakko.cn/auth/priestess/oidc/login");
    expect(login.body).not.toContain("access_token");
    expect(login.body).not.toContain("refresh_token");
  });

  it("rejects missing and expired Priestess login_code values", async () => {
    mockPriestess();
    const app = await makeApp();
    const auth = await startPriestessAuth(app);
    const missing = await app.inject({
      method: "POST",
      url: "/auth/callback",
      headers: { cookie: auth.cookie },
      payload: {}
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toMatchObject({ error: "missing_login_code" });

    const nextAuth = await startPriestessAuth(app);
    mockPriestess({ exchangeStatus: 400 });
    const expired = await app.inject({
      method: "POST",
      url: "/auth/callback",
      headers: { cookie: nextAuth.cookie },
      payload: { login_code: "expired", state: nextAuth.state }
    });
    expect(expired.statusCode).toBe(400);
    expect(expired.json()).toMatchObject({ error: "request_error" });
  });

  it("binds the Priestess callback to the one-time auth state", async () => {
    mockPriestess();
    const app = await makeApp();
    const auth = await startPriestessAuth(app);

    const missingState = await app.inject({
      method: "POST",
      url: "/auth/callback",
      headers: { cookie: auth.cookie },
      payload: { login_code: "code-123" }
    });
    expect(missingState.statusCode).toBe(400);
    expect(missingState.json()).toMatchObject({ error: "missing_auth_state" });

    const nextAuth = await startPriestessAuth(app);
    const wrongState = await app.inject({
      method: "POST",
      url: "/auth/callback",
      headers: { cookie: nextAuth.cookie },
      payload: { login_code: "code-123", state: "wrong-state" }
    });
    expect(wrongState.statusCode).toBe(400);
    expect(wrongState.json()).toMatchObject({ error: "invalid_auth_state" });
  });

  it("rotates refresh tokens and revokes the latest token on logout", async () => {
    const { calls } = mockPriestess({ initialExpiresIn: 0 });
    const app = await makeApp();
    const auth = await startPriestessAuth(app);
    const callback = await app.inject({
      method: "POST",
      url: "/auth/callback",
      headers: { cookie: auth.cookie },
      payload: { login_code: "code-123", state: auth.state }
    });
    const cookie = cookieHeader(callback.headers["set-cookie"]);

    const refreshedSession = await app.inject({
      method: "GET",
      url: "/api/session",
      headers: { cookie }
    });
    expect(refreshedSession.statusCode).toBe(200);

    const logout = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie }
    });
    expect(logout.statusCode).toBe(200);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: "https://api.rakko.cn/auth/priestess/oidc/refresh",
          body: { refresh_token: "refresh-initial" }
        }),
        expect.objectContaining({
          url: "https://api.rakko.cn/auth/priestess/oidc/logout",
          body: { refresh_token: "refresh-rotated" }
        })
      ])
    );
  });
});
