import type { AppSession, PriestessTokens } from "./session.js";
import type { AppConfig, SessionUser } from "./types.js";

type PriestessEndpointConfig = {
  login_url?: string;
  return_to?: string;
  endpoints?: {
    exchange?: string;
    refresh?: string;
    logout?: string;
    me?: string;
  };
  compatibility_endpoints?: {
    exchange?: string;
    refresh?: string;
    logout?: string;
    me?: string;
  };
};

type PriestessTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  refresh_expires_in?: number;
  token_type?: string;
  user?: {
    sub?: string;
    id?: string;
    email?: string;
    name?: string;
    username?: string;
    display_name?: string;
    picture?: string;
    avatar_url?: string;
  };
};

type PriestessMeResponse = {
  user?: {
    sub?: string;
    id?: string;
    email?: string;
    name?: string;
    username?: string;
    display_name?: string;
    picture?: string;
    avatar_url?: string;
  };
};

type JsonRecord = Record<string, unknown>;

const requestTimeoutMs = 10_000;

class PriestessRequestError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function callbackReturnTo(config: AppConfig): string {
  return new URL("/auth/callback", config.appBaseUrl).href;
}

export function priestessConfigUrl(config: AppConfig, returnTo: string): URL {
  const url = new URL(
    `/auth/priestess/oidc/apps/${encodeURIComponent(config.priestess.appId)}/config`,
    config.priestess.apiBaseUrl
  );
  url.searchParams.set("return_to", returnTo);
  return url;
}

function firstEndpoint(
  priestessConfig: PriestessEndpointConfig,
  key: "exchange" | "refresh" | "logout" | "me"
): string {
  const endpoint =
    priestessConfig.endpoints?.[key] ||
    priestessConfig.compatibility_endpoints?.[key];

  if (!endpoint) {
    throw new Error(`Priestess ${key} endpoint is missing`);
  }

  return endpoint;
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as JsonRecord;

  if (!response.ok) {
    const message =
      typeof body.error === "string"
        ? body.error
        : typeof body.message === "string"
          ? body.message
          : "Priestess request failed";
    throw new PriestessRequestError(message, response.status);
  }

  return body as T;
}

async function priestessFetch(
  url: string | URL,
  init: RequestInit = {}
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: init.signal || controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPriestessConfig(
  config: AppConfig,
  returnTo = callbackReturnTo(config)
): Promise<PriestessEndpointConfig> {
  const response = await priestessFetch(priestessConfigUrl(config, returnTo), {
    headers: {
      Accept: "application/json"
    }
  });

  return readJsonResponse<PriestessEndpointConfig>(response);
}

// ====== Priestess 配置缓存 ======

/** Priestess OIDC 端点配置在短时间内不会变化，缓存可减少登录/刷新时的重复请求。 */
type CachedConfig = {
  data: PriestessEndpointConfig;
  expiresAt: number;
};

const configCache = new Map<string, CachedConfig>();

/** 缓存 TTL（毫秒）：60 秒足够短，配置变更可在 1 分钟内生效。 */
const CONFIG_CACHE_TTL_MS = 60_000;

/**
 * 获取 Priestess 端点配置（带内存缓存）。
 * 缓存以 Priestess API、appId、returnTo 为 key，避免不同回调地址拿到旧登录 URL。
 * 所有需要 Priestess 配置的操作（loginUrl、exchange、refresh、logout）
 * 统一从此函数获取，避免每次操作都重复 fetch。
 */
export async function getCachedPriestessConfig(
  config: AppConfig,
  returnTo?: string,
): Promise<PriestessEndpointConfig> {
  const effectiveReturnTo = returnTo || callbackReturnTo(config);
  const cacheKey = [
    config.priestess.apiBaseUrl.href,
    config.priestess.appId,
    effectiveReturnTo,
  ].join("|");
  const cached = configCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const data = await fetchPriestessConfig(config, effectiveReturnTo);
  configCache.set(cacheKey, { data, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS });
  return data;
}

export async function buildPriestessLoginUrl(
  config: AppConfig
): Promise<string> {
  const priestessConfig = await getCachedPriestessConfig(config);
  if (!priestessConfig.login_url) {
    throw new Error("Priestess login_url is missing");
  }

  return priestessConfig.login_url;
}

function normalizeUser(user: PriestessTokenResponse["user"]): SessionUser {
  const id = user?.sub || user?.id;
  if (!id) throw new Error("Priestess user subject is missing");

  return {
    id,
    email: user?.email,
    name: user?.name || user?.display_name || user?.username,
    picture: user?.picture || user?.avatar_url
  };
}

function toTokens(response: PriestessTokenResponse): PriestessTokens {
  if (!response.access_token || !response.refresh_token) {
    throw new Error("Priestess token response is incomplete");
  }

  const now = Date.now();
  const expiresIn = Math.max(0, response.expires_in || 0);

  return {
    accessToken: response.access_token,
    accessExpiresAt: now + expiresIn * 1000,
    refreshToken: response.refresh_token,
    refreshExpiresAt: response.refresh_expires_in
      ? now + response.refresh_expires_in * 1000
      : undefined,
    tokenType: response.token_type || "Bearer"
  };
}

async function validateUser(
  meEndpoint: string,
  tokens: PriestessTokens
): Promise<SessionUser> {
  const response = await priestessFetch(meEndpoint, {
    headers: {
      Accept: "application/json",
      Authorization: `${tokens.tokenType} ${tokens.accessToken}`
    }
  });
  const body = await readJsonResponse<PriestessMeResponse>(response);

  return normalizeUser(body.user);
}

export async function exchangeLoginCode(
  config: AppConfig,
  loginCode: string
): Promise<{ user: SessionUser; tokens: PriestessTokens }> {
  const priestessConfig = await getCachedPriestessConfig(config);
  const exchangeEndpoint = firstEndpoint(priestessConfig, "exchange");
  const meEndpoint = firstEndpoint(priestessConfig, "me");
  const response = await priestessFetch(exchangeEndpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ login_code: loginCode })
  });
  const tokenResponse = await readJsonResponse<PriestessTokenResponse>(response);
  const tokens = toTokens(tokenResponse);
  const user = await validateUser(meEndpoint, tokens);

  return { user, tokens };
}

export async function refreshSessionTokens(
  config: AppConfig,
  session: AppSession
): Promise<boolean> {
  if (!session.priestess) return false;

  const refreshAt =
    session.priestess.accessExpiresAt -
    config.priestess.refreshSkewSeconds * 1000;
  if (Date.now() < refreshAt) return false;

  const priestessConfig = await getCachedPriestessConfig(config);
  const refreshEndpoint = firstEndpoint(priestessConfig, "refresh");
  const meEndpoint = firstEndpoint(priestessConfig, "me");
  const response = await priestessFetch(refreshEndpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ refresh_token: session.priestess.refreshToken })
  });
  const tokenResponse = await readJsonResponse<PriestessTokenResponse>(response);
  const tokens = toTokens(tokenResponse);
  const user = await validateUser(meEndpoint, tokens);

  session.user = user;
  session.priestess = tokens;
  return true;
}

export async function revokePriestessSession(
  config: AppConfig,
  session: AppSession | null
): Promise<void> {
  const refreshToken = session?.priestess?.refreshToken;
  if (!refreshToken) return;

  const priestessConfig = await getCachedPriestessConfig(config);
  const logoutEndpoint = firstEndpoint(priestessConfig, "logout");
  await priestessFetch(logoutEndpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ refresh_token: refreshToken })
  });
}
