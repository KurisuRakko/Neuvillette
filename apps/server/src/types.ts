export type SessionUser = {
  id: string;
  email?: string;
  name?: string;
  picture?: string;
};

export type PriestessConfig = {
  apiBaseUrl: URL;
  appId: string;
  refreshSkewSeconds: number;
};

export type AppConfig = {
  nodeEnv: "development" | "test" | "production";
  host: string;
  port: number;
  appBaseUrl: URL;
  sessionSecret: string;
  sessionMaxAgeSeconds: number;
  secureCookies: boolean;
  devAuthEnabled: boolean;
  proxyAllowedHosts: string[];
  proxySecurityBlockedHosts: string[];
  webDistDir: string;
  priestess: PriestessConfig;
};

/** 兼容性建议动作 */
export type CompatibilityAction =
  | "retry"
  | "open_direct"
  | "use_duckduckgo_lite"
  | "use_rakko_connect_plus";

/** preflight 诊断扩展信息 */
export type DiagnosticInfo = {
  stage: "validate" | "dns" | "preflight" | "risk" | "done";
  riskKind?: string;
  retryable: boolean;
  blocking?: boolean;
  suggestedAction?: CompatibilityAction;
};
