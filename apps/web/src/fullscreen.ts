export type BrowserFullscreenEnvironment = {
  fullscreenElement: unknown;
  fullscreenTarget: {
    requestFullscreen?: () => Promise<void> | void;
  };
  maxTouchPoints: number;
  pointerCoarse: boolean;
};

export function readBrowserFullscreenEnvironment(): BrowserFullscreenEnvironment {
  return {
    fullscreenElement: document.fullscreenElement,
    fullscreenTarget: document.documentElement,
    maxTouchPoints: navigator.maxTouchPoints || 0,
    pointerCoarse:
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches,
  };
}

export function shouldRequestBrowserFullscreen(
  environment: BrowserFullscreenEnvironment
): boolean {
  if (environment.fullscreenElement) return false;
  if (typeof environment.fullscreenTarget.requestFullscreen !== "function") {
    return false;
  }

  return environment.maxTouchPoints > 0 || environment.pointerCoarse;
}

export function requestBrowserFullscreen(
  environment: BrowserFullscreenEnvironment = readBrowserFullscreenEnvironment()
): void {
  if (!shouldRequestBrowserFullscreen(environment)) return;

  const fullscreenRequest =
    environment.fullscreenTarget.requestFullscreen?.();

  // 全屏必须在用户手势内触发；桌面不主动全屏，触屏设备失败时也不阻断代理导航。
  if (fullscreenRequest && typeof fullscreenRequest.catch === "function") {
    void fullscreenRequest.catch(() => undefined);
  }
}
