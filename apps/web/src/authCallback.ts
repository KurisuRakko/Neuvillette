import {
  createShellUrlForTarget,
  readInitialTargetFromSearch,
  readPendingProxyTarget,
  writePendingProxyTarget
} from "./proxyUi";

export type PriestessCallbackResult =
  | { kind: "code"; loginCode: string }
  | { kind: "error"; error: string; description?: string }
  | { kind: "missing" };

type PriestessBootstrapResponse = {
  loginUrl?: string;
  state?: string;
};

const AUTH_STATE_STORAGE_KEY = "neuvillette:auth-state";

export function preserveProxyTargetForLogin(
  search: string,
  fallbackTarget: string
): void {
  writePendingProxyTarget(
    readInitialTargetFromSearch(search) || fallbackTarget
  );
}

export function getPostLoginRedirectPath(defaultPath = "/"): string {
  const target = readPendingProxyTarget();
  return target ? createShellUrlForTarget(target) : defaultPath;
}

export function parsePriestessCallbackHash(
  hash: string
): PriestessCallbackResult {
  const rawHash = hash.startsWith("#") ? hash.slice(1) : hash;
  const params = new URLSearchParams(rawHash);
  const authError = params.get("auth_error");

  if (authError) {
    return {
      kind: "error",
      error: authError,
      description: params.get("auth_error_description") || undefined
    };
  }

  const loginCode = params.get("login_code")?.trim();
  if (!loginCode) return { kind: "missing" };

  return { kind: "code", loginCode };
}

export async function startPriestessLogin(): Promise<void> {
  const response = await fetch("/auth/login/start", {
    method: "POST",
    credentials: "same-origin",
    headers: { Accept: "application/json" }
  });

  if (!response.ok) {
    throw new Error("登录配置读取失败");
  }

  const body = (await response.json()) as PriestessBootstrapResponse;
  if (!body.loginUrl || !body.state) {
    throw new Error("Priestess 登录入口缺失");
  }

  writePendingAuthState(body.state);
  window.location.assign(body.loginUrl);
}

export async function completePriestessCallback(
  loginCode: string
): Promise<void> {
  const state = readPendingAuthState();
  if (!state) {
    throw new Error("登录状态已过期，请重新登录");
  }

  const response = await fetch("/auth/callback", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ login_code: loginCode, state })
  });
  clearPendingAuthState();

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };
    throw new Error(body.error || body.message || "登录回调处理失败");
  }
}

function writePendingAuthState(state: string): void {
  window.sessionStorage.setItem(AUTH_STATE_STORAGE_KEY, state);
}

function readPendingAuthState(): string {
  return window.sessionStorage.getItem(AUTH_STATE_STORAGE_KEY) || "";
}

function clearPendingAuthState(): void {
  window.sessionStorage.removeItem(AUTH_STATE_STORAGE_KEY);
}
