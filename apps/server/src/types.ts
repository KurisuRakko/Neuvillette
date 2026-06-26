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

export type ProxyPathsConfig = {
  /** Bare 会话传输路径前缀（含 JWT token） */
  bareSessionPrefix: string;
  /** Bare 直连路径前缀（Cookie 鉴权） */
  barePrefix: string;
  /** Service Worker 脚本路径 */
  swPath: string;
  /** Scramjet 静态资源路径前缀 */
  scramPrefix: string;
  /** Scramjet Controller 静态资源路径前缀 */
  controllerPrefix: string;
  /** Bare Transport 静态资源路径前缀 */
  bareTransportPrefix: string;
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
  paths: ProxyPathsConfig;
  /** 为 HTML 响应注入 COEP/COOP 跨源隔离头（默认开启） */
  injectIsolationHeaders: boolean;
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
