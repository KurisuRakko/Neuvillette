import type {
  DiagnoseResponse,
  ProxyPreflightResponse,
  SessionResponse,
  ValidateUrlResponse
} from "./types";

export async function fetchSession(): Promise<SessionResponse> {
  const response = await fetch("/api/session", {
    credentials: "same-origin"
  });

  if (!response.ok) {
    throw new Error("无法读取登录状态");
  }

  return response.json() as Promise<SessionResponse>;
}

export async function validateTargetUrl(
  url: string
): Promise<ValidateUrlResponse> {
  const params = new URLSearchParams({ url });
  const response = await fetch(`/api/proxy/validate?${params.toString()}`, {
    credentials: "same-origin"
  });

  if (response.status === 401) {
    return { ok: false, error: "请先登录" };
  }

  if (!response.ok) {
    return { ok: false, error: "URL 校验失败" };
  }

  return response.json() as Promise<ValidateUrlResponse>;
}

export async function preflightTargetUrl(
  url: string
): Promise<ProxyPreflightResponse> {
  const params = new URLSearchParams({ url });
  const response = await fetch(`/api/proxy/preflight?${params.toString()}`, {
    credentials: "same-origin"
  });

  if (response.status === 401) {
    return { ok: false, error: "请先登录" };
  }

  if (!response.ok) {
    return { ok: false, error: "兼容预检失败" };
  }

  return response.json() as Promise<ProxyPreflightResponse>;
}

export async function diagnoseTargetUrl(url: string): Promise<DiagnoseResponse> {
  const params = new URLSearchParams({ url });
  const response = await fetch(`/api/proxy/diagnose?${params.toString()}`, {
    credentials: "same-origin"
  });

  if (response.status === 401) {
    return { ok: false, error: "请先登录" };
  }

  if (!response.ok) {
    return { ok: false, error: "目标诊断失败", stage: "preflight" };
  }

  return response.json() as Promise<DiagnoseResponse>;
}

export async function fetchTransportToken(): Promise<string> {
  const response = await fetch("/api/proxy/transport-token", {
    credentials: "same-origin"
  });

  if (!response.ok) {
    throw new Error("代理授权失败，请重新登录");
  }

  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new Error("代理授权响应无效");
  return body.token;
}

export async function logout(): Promise<boolean> {
  const response = await fetch("/auth/logout", {
    method: "POST",
    credentials: "same-origin"
  });

  if (!response.ok) return false;
  const body = (await response.json()) as { purgeProxyStorage?: boolean };
  return Boolean(body.purgeProxyStorage);
}
