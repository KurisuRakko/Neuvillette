import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";

describe("server config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("enables local dev auth by default outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_AUTH_ENABLED", undefined);

    expect(loadConfig().devAuthEnabled).toBe(true);
  });

  it("still allows explicitly testing Priestess locally", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_AUTH_ENABLED", "false");

    expect(loadConfig().devAuthEnabled).toBe(false);
  });

  it("rejects dev auth in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEV_AUTH_ENABLED", "true");
    vi.stubEnv("SESSION_SECRET", "production-secret-with-more-than-32-chars");

    expect(() => loadConfig()).toThrow(
      "DEV_AUTH_ENABLED cannot be true in production"
    );
  });
});
