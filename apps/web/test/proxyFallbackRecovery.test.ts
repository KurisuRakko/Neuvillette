import { describe, expect, it, vi } from "vitest";
import {
  describeProxyFallbackRecovery,
  recoverProxyFallbackNavigation
} from "../src/proxyFallbackRecovery";

const appOrigin = "http://127.0.0.1:5175";
const encodedAo3ProxyPath =
  "/proxy/test/a/https%3A%2F%2Farchiveofourown.org%2F";

describe("proxy fallback recovery", () => {
  it("normalizes a top-level proxy fallback path back to the shell URL", () => {
    const replaceState = vi.fn();
    const postMessage = vi.fn();

    const recovery = recoverProxyFallbackNavigation({
      history: { replaceState },
      isEmbedded: false,
      location: {
        origin: appOrigin,
        pathname: encodedAo3ProxyPath
      },
      parentWindow: { postMessage }
    });

    expect(recovery).toEqual({
      kind: "top-level",
      shellUrl: "/?url=https%3A%2F%2Farchiveofourown.org%2F",
      shouldRenderApp: true,
      target: "https://archiveofourown.org/"
    });
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/?url=https%3A%2F%2Farchiveofourown.org%2F"
    );
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("asks the parent shell to navigate when a proxy fallback opens inside an iframe", () => {
    const replaceState = vi.fn();
    const postMessage = vi.fn();

    const recovery = recoverProxyFallbackNavigation({
      history: { replaceState },
      isEmbedded: true,
      location: {
        origin: appOrigin,
        pathname: encodedAo3ProxyPath
      },
      parentWindow: { postMessage }
    });

    expect(recovery).toEqual({
      kind: "iframe",
      shouldRenderApp: false,
      target: "https://archiveofourown.org/"
    });
    expect(postMessage).toHaveBeenCalledWith(
      {
        type: "neuvillette:navigate",
        url: "https://archiveofourown.org/"
      },
      appOrigin
    );
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("leaves normal app routes and invalid proxy paths alone", () => {
    for (const pathname of [
      "/",
      "/auth/callback",
      "/proxy/abc/not-a-url",
      "/proxy/abc/javascript%3Aalert(1)"
    ]) {
      expect(
        describeProxyFallbackRecovery(
          {
            origin: appOrigin,
            pathname
          },
          false
        )
      ).toEqual({
        kind: "none",
        shouldRenderApp: true
      });
    }
  });
});
