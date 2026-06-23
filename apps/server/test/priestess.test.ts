import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { buildPriestessLoginUrl } from "../src/priestess.js";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" }
  });
}

describe("Priestess config cache", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps cached login config isolated by return_to", async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      const returnTo = url.searchParams.get("return_to") || "";
      return jsonResponse({
        login_url: `https://api.rakko.cn/auth/priestess/oidc/login?return_to=${encodeURIComponent(returnTo)}`,
        endpoints: {
          exchange: "https://api.rakko.cn/auth/priestess/oidc/exchange",
          refresh: "https://api.rakko.cn/auth/priestess/oidc/refresh",
          logout: "https://api.rakko.cn/auth/priestess/oidc/logout",
          me: "https://api.rakko.cn/auth/priestess/oidc/me"
        }
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const basePriestess = {
      apiBaseUrl: new URL("https://api.rakko.cn"),
      appId: "cache-key-test",
      refreshSkewSeconds: 60
    };
    const firstConfig = loadConfig({
      nodeEnv: "test",
      appBaseUrl: new URL("http://localhost:5173"),
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      priestess: basePriestess
    });
    const secondConfig = loadConfig({
      nodeEnv: "test",
      appBaseUrl: new URL("http://127.0.0.1:5173"),
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      priestess: basePriestess
    });

    const firstLoginUrl = await buildPriestessLoginUrl(firstConfig);
    const secondLoginUrl = await buildPriestessLoginUrl(secondConfig);
    const firstLoginUrlAgain = await buildPriestessLoginUrl(firstConfig);

    expect(decodeURIComponent(firstLoginUrl)).toContain(
      "return_to=http://localhost:5173/auth/callback"
    );
    expect(decodeURIComponent(secondLoginUrl)).toContain(
      "return_to=http://127.0.0.1:5173/auth/callback"
    );
    expect(firstLoginUrlAgain).toBe(firstLoginUrl);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
