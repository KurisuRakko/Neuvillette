import { redactSensitiveText } from "./sensitiveText";

export const SAFARI_SW_RELOAD_SESSION_KEY =
  "neuvillette:safari-sw-controller-reload";

type SafariRecoveryInput = {
  userAgent: string;
  hasActiveWorker: boolean;
  hasController: boolean;
  alreadyAttempted: boolean;
};

export type ServiceWorkerRegistrationSnapshot = {
  active: boolean;
  waiting: boolean;
  installing: boolean;
  controller: boolean;
};

function safeSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function isSafariLikeBrowser(userAgent: string): boolean {
  const lower = userAgent.toLowerCase();
  return (
    lower.includes("safari") &&
    !lower.includes("chrome") &&
    !lower.includes("chromium") &&
    !lower.includes("crios") &&
    !lower.includes("fxios") &&
    !lower.includes("edg/") &&
    !lower.includes("opr/") &&
    !lower.includes("android")
  );
}

export function shouldAttemptSafariControllerRecovery(
  input: SafariRecoveryInput
): boolean {
  return (
    isSafariLikeBrowser(input.userAgent) &&
    input.hasActiveWorker &&
    !input.hasController &&
    !input.alreadyAttempted
  );
}

export function hasSafariControllerRecoveryAttempted(
  storage: Storage | null = safeSessionStorage()
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(SAFARI_SW_RELOAD_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markSafariControllerRecoveryAttempt(
  storage: Storage | null = safeSessionStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAFARI_SW_RELOAD_SESSION_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function clearSafariControllerRecoveryAttempt(
  storage: Storage | null = safeSessionStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(SAFARI_SW_RELOAD_SESSION_KEY);
  } catch {
    // Safari 隐私模式可能拒绝访问 storage；清理失败不影响后续启动。
  }
}

export function describeServiceWorkerRegistration(
  snapshot: ServiceWorkerRegistrationSnapshot
): string {
  return [
    `active=${snapshot.active ? "yes" : "no"}`,
    `waiting=${snapshot.waiting ? "yes" : "no"}`,
    `installing=${snapshot.installing ? "yes" : "no"}`,
    `controller=${snapshot.controller ? "yes" : "no"}`,
  ].join(", ");
}

export function initializationErrorMessage(
  fallback: string,
  error?: unknown
): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const detail = redactSensitiveText(raw);

  if (/401|unauthori[sz]ed|authentication/i.test(detail)) {
    return "Service Worker 注册被鉴权拦截，请重新登录后刷新页面。";
  }

  if (/private|storage|quota|denied|disabled/i.test(detail)) {
    return "Safari 当前限制了网站存储，代理无法完成初始化；请退出无痕模式或允许网站数据后重试。";
  }

  return detail || fallback;
}
