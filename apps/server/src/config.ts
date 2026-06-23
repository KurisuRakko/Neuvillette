import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { AppConfig } from "./types.js";

dotenv.config();

const here = dirname(fileURLToPath(import.meta.url));

function readNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBoolean(value: string | undefined, fallback = false): boolean {
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function readHostList(value: string | undefined, fallback: string): string[] {
  const raw = value?.trim() || fallback;
  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function defaultSessionSecret(nodeEnv: AppConfig["nodeEnv"]): string {
  if (nodeEnv === "production") {
    throw new Error("SESSION_SECRET is required in production");
  }

  // 本地开发兜底只用于让空仓库可启动；生产环境必须使用外部密钥。
  return "development-only-neuvillette-session-secret-change-me";
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = (process.env.NODE_ENV || "development") as AppConfig["nodeEnv"];
  const appBaseUrl = new URL(
    process.env.APP_BASE_URL || "http://localhost:5173"
  );
  const devAuthEnabled = readBoolean(process.env.DEV_AUTH_ENABLED);

  if (nodeEnv === "production" && devAuthEnabled) {
    throw new Error("DEV_AUTH_ENABLED cannot be true in production");
  }

  const config: AppConfig = {
    nodeEnv,
    host: process.env.HOST || "127.0.0.1",
    port: readNumber(process.env.PORT, 8787),
    appBaseUrl,
    sessionSecret:
      process.env.SESSION_SECRET || defaultSessionSecret(nodeEnv),
    sessionMaxAgeSeconds: readNumber(
      process.env.SESSION_MAX_AGE_SECONDS,
      60 * 60 * 8
    ),
    secureCookies:
      nodeEnv === "production" || appBaseUrl.protocol === "https:",
    devAuthEnabled,
    proxyAllowedHosts: readHostList(process.env.PROXY_ALLOWED_HOSTS, "*"),
    proxySecurityBlockedHosts: readHostList(
      process.env.PROXY_SECURITY_BLOCKED_HOSTS,
      ""
    ),
    webDistDir:
      process.env.WEB_DIST_DIR || resolve(here, "../../web/dist"),
    priestess: {
      apiBaseUrl: new URL(
        process.env.PRIESTESS_API_BASE_URL || "https://api.rakko.cn"
      ),
      appId: process.env.PRIESTESS_APP_ID || "neuvillette-web",
      refreshSkewSeconds: readNumber(
        process.env.PRIESTESS_REFRESH_SKEW_SECONDS,
        60
      )
    }
  };

  return { ...config, ...overrides };
}
