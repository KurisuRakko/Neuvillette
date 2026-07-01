import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import {
  assertBareRemoteAllowed,
  assertPublicIpAddress,
  createSafeLookup,
  effectiveProxySecurityBlockedHosts,
  formatProxyValidationError,
  SECURITY_LEVEL_UNSUPPORTED_CODE,
  validateProxyInput
} from "../src/security/urlGuard.js";

const config = loadConfig({
  nodeEnv: "test",
  sessionSecret: "test-session-secret-with-more-than-32-chars",
  proxyAllowedHosts: ["*"]
});

describe("urlGuard", () => {
  it("normalizes hostnames without schemes to https", () => {
    const url = validateProxyInput("example.com/path", config);
    expect(url.href).toBe("https://example.com/path");
  });

  it.each([
    "file:///etc/passwd",
    "ftp://example.com",
    "https://user:pass@example.com",
    "http://localhost",
    "http://app.localhost",
    "http://127.0.0.1",
    "http://10.0.0.1",
    "http://172.16.0.1",
    "http://192.168.1.1",
    "http://169.254.169.254",
    "http://[::1]"
  ])("blocks unsafe destination %s", (input) => {
    expect(() => validateProxyInput(input, config)).toThrow();
  });

  it("allows public IP addresses", () => {
    expect(() => assertPublicIpAddress("8.8.8.8")).not.toThrow();
  });

  it("formats DNS lookup failures without exposing raw Node errors", () => {
    const error = Object.assign(new Error("getaddrinfo ENOTFOUND au3"), {
      code: "ENOTFOUND"
    });

    expect(formatProxyValidationError(error, "au3")).toBe(
      "Cannot resolve host: au3"
    );
  });

  it("supports lookup callers that request all DNS records", async () => {
    const lookup = createSafeLookup(config) as unknown as (
      hostname: string,
      options: { all: true },
      callback: (
        error: NodeJS.ErrnoException | null,
        addresses: Array<{ address: string; family: number }>
      ) => void
    ) => void;

    await new Promise<void>((resolve, reject) => {
      lookup("8.8.8.8", { all: true }, (error, addresses) => {
        try {
          expect(error).toBeNull();
          expect(addresses).toContainEqual({ address: "8.8.8.8", family: 4 });
          resolve();
        } catch (assertionError) {
          reject(assertionError);
        }
      });
    });
  });

  it("enforces host allowlists", () => {
    const lockedConfig = loadConfig({
      nodeEnv: "test",
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      proxyAllowedHosts: ["*.example.com", "allowed.test"],
      proxySecurityBlockedHosts: []
    });

    expect(() =>
      validateProxyInput("https://news.example.com", lockedConfig)
    ).not.toThrow();
    expect(() =>
      validateProxyInput("https://allowed.test", lockedConfig)
    ).not.toThrow();
    expect(() =>
      validateProxyInput("https://blocked.test", lockedConfig)
    ).toThrow();
  });

  it("blocks built-in security-denied hosts even without env configuration", () => {
    const builtInConfig = loadConfig({
      nodeEnv: "test",
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      proxyAllowedHosts: ["*"],
      proxySecurityBlockedHosts: []
    });

    expect(effectiveProxySecurityBlockedHosts(builtInConfig)).toEqual(
      expect.arrayContaining(["theepochtimes.com", "*.theepochtimes.com"])
    );
    expect(() =>
      validateProxyInput("https://www.theepochtimes.com/", builtInConfig)
    ).toThrow("安全级别不支持");
    expect(() =>
      validateProxyInput("https://dajiyuan/", builtInConfig)
    ).toThrow("安全级别不支持");
    expect(() =>
      assertBareRemoteAllowed(new URL("wss://falundafa.org/socket"), builtInConfig)
    ).toThrow("安全级别不支持");
  });

  it("blocks configured security-denied hosts before DNS or Bare transport", async () => {
    const lockedConfig = loadConfig({
      nodeEnv: "test",
      sessionSecret: "test-session-secret-with-more-than-32-chars",
      proxyAllowedHosts: ["*"],
      proxySecurityBlockedHosts: ["blocked.test", "*.cult.test"]
    });

    expect(() =>
      validateProxyInput("https://blocked.test", lockedConfig)
    ).toThrow("安全级别不支持");
    expect(() =>
      validateProxyInput("https://inner.cult.test/path", lockedConfig)
    ).toThrow("安全级别不支持");
    expect(() =>
      validateProxyInput("https://cult.test", lockedConfig)
    ).not.toThrow();
    expect(() =>
      assertBareRemoteAllowed(new URL("wss://inner.cult.test/socket"), lockedConfig)
    ).toThrow("安全级别不支持");

    const lookup = createSafeLookup(lockedConfig) as unknown as (
      hostname: string,
      options: { all: true },
      callback: (
        error: NodeJS.ErrnoException | null,
        addresses: Array<{ address: string; family: number }>
      ) => void
    ) => void;

    await new Promise<void>((resolve, reject) => {
      lookup("blocked.test", { all: true }, (error, addresses) => {
        try {
          expect(error).toMatchObject({ code: SECURITY_LEVEL_UNSUPPORTED_CODE });
          expect(addresses).toEqual([]);
          resolve();
        } catch (assertionError) {
          reject(assertionError);
        }
      });
    });
  });
});
