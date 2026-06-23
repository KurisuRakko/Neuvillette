import { describe, expect, it, vi } from "vitest";
import {
  requestBrowserFullscreen,
  shouldRequestBrowserFullscreen,
} from "../src/fullscreen";

function createEnvironment(options: {
  fullscreenElement?: unknown;
  maxTouchPoints?: number;
  pointerCoarse?: boolean;
  requestFullscreen?: () => Promise<void> | void;
} = {}) {
  return {
    fullscreenElement: options.fullscreenElement ?? null,
    fullscreenTarget: {
      requestFullscreen:
        options.requestFullscreen ?? vi.fn(() => Promise.resolve()),
    },
    maxTouchPoints: options.maxTouchPoints ?? 0,
    pointerCoarse: options.pointerCoarse ?? false,
  };
}

describe("browser fullscreen policy", () => {
  it("does not request fullscreen on desktop pointer devices", () => {
    const requestFullscreen = vi.fn(() => Promise.resolve());
    const environment = createEnvironment({ requestFullscreen });

    expect(shouldRequestBrowserFullscreen(environment)).toBe(false);
    requestBrowserFullscreen(environment);

    expect(requestFullscreen).not.toHaveBeenCalled();
  });

  it("requests fullscreen when the device reports touch points", () => {
    const requestFullscreen = vi.fn(() => Promise.resolve());
    const environment = createEnvironment({
      maxTouchPoints: 1,
      requestFullscreen,
    });

    expect(shouldRequestBrowserFullscreen(environment)).toBe(true);
    requestBrowserFullscreen(environment);

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it("requests fullscreen when the primary pointer is coarse", () => {
    const requestFullscreen = vi.fn(() => Promise.resolve());
    const environment = createEnvironment({
      pointerCoarse: true,
      requestFullscreen,
    });

    expect(shouldRequestBrowserFullscreen(environment)).toBe(true);
    requestBrowserFullscreen(environment);

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it("does not repeat the request while already fullscreen", () => {
    const requestFullscreen = vi.fn(() => Promise.resolve());
    const environment = createEnvironment({
      fullscreenElement: {},
      maxTouchPoints: 1,
      pointerCoarse: true,
      requestFullscreen,
    });

    expect(shouldRequestBrowserFullscreen(environment)).toBe(false);
    requestBrowserFullscreen(environment);

    expect(requestFullscreen).not.toHaveBeenCalled();
  });
});
