import { afterEach, describe, expect, it, vi } from "vitest";
import {
  completePriestessCallback,
  getPostLoginRedirectPath,
  parsePriestessCallbackHash,
  preserveProxyTargetForLogin,
  startPriestessLogin
} from "../src/authCallback";
import { PENDING_PROXY_TARGET_STORAGE_KEY } from "../src/proxyUi";

const authStateStorageKey = "neuvillette:auth-state";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parsePriestessCallbackHash", () => {
  it("extracts login_code from a hash callback", () => {
    expect(parsePriestessCallbackHash("#login_code=abc123")).toEqual({
      kind: "code",
      loginCode: "abc123"
    });
  });

  it("extracts auth_error details before login_code", () => {
    expect(
      parsePriestessCallbackHash(
        "#login_code=ignored&auth_error=access_denied&auth_error_description=cancelled"
      )
    ).toEqual({
      kind: "error",
      error: "access_denied",
      description: "cancelled"
    });
  });

  it("returns missing when no usable code exists", () => {
    expect(parsePriestessCallbackHash("")).toEqual({ kind: "missing" });
    expect(parsePriestessCallbackHash("#login_code=   ")).toEqual({
      kind: "missing"
    });
  });
});

describe("Priestess auth state", () => {
  it("stores a shell target before login and restores it after callback", () => {
    const sessionStorage = createMemoryStorage();
    vi.stubGlobal("window", { sessionStorage });

    preserveProxyTargetForLogin(
      "?url=https%3A%2F%2Fys.mihoyo.com%2F%3Futm_source%3Dyuanshen_web",
      ""
    );

    expect(sessionStorage.getItem(PENDING_PROXY_TARGET_STORAGE_KEY)).toBe(
      "https://ys.mihoyo.com/?utm_source=yuanshen_web"
    );
    expect(getPostLoginRedirectPath()).toBe(
      "/?url=https%3A%2F%2Fys.mihoyo.com%2F%3Futm_source%3Dyuanshen_web"
    );
  });

  it("clears stale shell targets when there is no valid target to preserve", () => {
    const sessionStorage = createMemoryStorage();
    sessionStorage.setItem(
      PENDING_PROXY_TARGET_STORAGE_KEY,
      "https://stale.example/"
    );
    vi.stubGlobal("window", { sessionStorage });

    preserveProxyTargetForLogin("", "");

    expect(sessionStorage.getItem(PENDING_PROXY_TARGET_STORAGE_KEY)).toBeNull();
    expect(getPostLoginRedirectPath()).toBe("/");
  });

  it("starts login through the same-origin BFF and stores a short-lived state", async () => {
    const assign = vi.fn();
    const sessionStorage = createMemoryStorage();
    const fetchMock = vi.fn(async () => jsonResponse({
      loginUrl: "https://priestess.example/login",
      state: "state-123"
    }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", {
      location: { assign },
      sessionStorage
    });

    await startPriestessLogin();

    expect(fetchMock).toHaveBeenCalledWith("/auth/login/start", expect.objectContaining({
      credentials: "same-origin",
      method: "POST"
    }));
    expect(sessionStorage.getItem(authStateStorageKey)).toBe("state-123");
    expect(assign).toHaveBeenCalledWith("https://priestess.example/login");
  });

  it("posts the stored state with the login code and clears it", async () => {
    const sessionStorage = createMemoryStorage();
    sessionStorage.setItem(authStateStorageKey, "state-123");
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", { sessionStorage });

    await completePriestessCallback("code-123");

    expect(fetchMock).toHaveBeenCalledWith("/auth/callback", expect.objectContaining({
      body: JSON.stringify({ login_code: "code-123", state: "state-123" }),
      credentials: "same-origin",
      method: "POST"
    }));
    expect(sessionStorage.getItem(authStateStorageKey)).toBeNull();
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function createMemoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear() {
      items.clear();
    },
    getItem(key: string) {
      return items.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(items.keys())[index] ?? null;
    },
    removeItem(key: string) {
      items.delete(key);
    },
    setItem(key: string, value: string) {
      items.set(key, value);
    }
  };
}
