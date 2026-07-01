import { describe, expect, it } from "vitest";
import {
  clearSafariControllerRecoveryAttempt,
  describeServiceWorkerRegistration,
  hasSafariControllerRecoveryAttempted,
  initializationErrorMessage,
  isSafariLikeBrowser,
  markSafariControllerRecoveryAttempt,
  shouldAttemptSafariControllerRecovery,
} from "../src/serviceWorkerStartup";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

const safariUa =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const chromeUa =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

describe("serviceWorkerStartup", () => {
  it("only attempts the one-time Safari recovery when an active worker has not claimed the page", () => {
    expect(isSafariLikeBrowser(safariUa)).toBe(true);
    expect(isSafariLikeBrowser(chromeUa)).toBe(false);
    expect(
      shouldAttemptSafariControllerRecovery({
        userAgent: safariUa,
        hasActiveWorker: true,
        hasController: false,
        alreadyAttempted: false,
      })
    ).toBe(true);

    for (const input of [
      { hasActiveWorker: false, hasController: false, alreadyAttempted: false },
      { hasActiveWorker: true, hasController: true, alreadyAttempted: false },
      { hasActiveWorker: true, hasController: false, alreadyAttempted: true },
    ]) {
      expect(
        shouldAttemptSafariControllerRecovery({
          userAgent: safariUa,
          ...input,
        })
      ).toBe(false);
    }
  });

  it("records and clears the Safari recovery marker without allowing repeat reload loops", () => {
    const storage = new MemoryStorage();

    expect(hasSafariControllerRecoveryAttempted(storage)).toBe(false);
    expect(markSafariControllerRecoveryAttempt(storage)).toBe(true);
    expect(hasSafariControllerRecoveryAttempted(storage)).toBe(true);

    clearSafariControllerRecoveryAttempt(storage);
    expect(hasSafariControllerRecoveryAttempted(storage)).toBe(false);
  });

  it("summarizes an active worker that has not claimed the current page", () => {
    expect(
      describeServiceWorkerRegistration({
        active: true,
        waiting: false,
        installing: false,
        controller: false,
      })
    ).toBe("active=yes, waiting=no, installing=no, controller=no");
  });

  it("redacts sensitive initialization details before they reach the UI", () => {
    const message = initializationErrorMessage(
      "fallback",
      new Error(
        "failed /bare-session/secret-token/v3/ token=abc Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig"
      )
    );

    expect(message).toContain("/bare-session/[已隐藏]/v3/");
    expect(message).toContain("token=[已隐藏]");
    expect(message).toContain("Bearer [已隐藏]");
    expect(message).not.toContain("secret-token");
    expect(message).not.toContain("eyJ");
  });
});
