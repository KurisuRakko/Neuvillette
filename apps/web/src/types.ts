export type SessionUser = {
  id: string;
  email?: string;
  name?: string;
};

export type SessionResponse = {
  authenticated: boolean;
  user: SessionUser | null;
  proxyReady: boolean;
  devAuthAvailable?: boolean;
  /** 已认证时由 /api/session 一次性下发，减少单独请求的往返 */
  transportToken?: string;
  /** transport token 的有效秒数 */
  transportTokenExpiresInSeconds?: number;
  auth: {
    priestess: {
      apiBaseUrl: string;
      appId: string;
      returnTo: string;
    };
  };
  proxyPolicy?: {
    /** 服务端下发的安全阻断域名列表，前端只用于提前拒绝导航。 */
    securityBlockedHosts: string[];
  };
};

export type ValidateUrlResponse =
  | { ok: true; normalizedUrl: string }
  | { ok: false; error: string; code?: string; blocking?: boolean };

export type ProxyPreflightRisk = {
  code: string;
  message: string;
};

export type ProxyResponseHeaderDiagnostics = {
  contentType?: string;
  contentLength?: string;
  server?: string;
  location?: string;
  contentSecurityPolicy?: string;
  xFrameOptions?: string;
  cfMitigated?: string;
  cfRay?: string;
  retryAfter?: string;
  cacheControl?: string;
  wwwAuthenticate?: string;
  setCookieCount?: number;
};

export type ProxyDocumentDiagnostic = {
  checked: boolean;
  status?: number | null;
  finalUrl?: string;
  headers?: ProxyResponseHeaderDiagnostics;
  bytesRead?: number;
  textLength?: number;
  empty?: boolean;
  emptyReason?: string;
  skippedReason?: string;
};

export type ProxyResourceDiagnostic = {
  url: string;
  kind: "stylesheet" | "script" | "image" | "icon";
  status: number | null;
  ok: boolean;
  contentType?: string;
  error?: string;
};

export type ProxyResourceDiagnostics = {
  checked: boolean;
  total: number;
  failed: number;
  samples: ProxyResourceDiagnostic[];
  skippedReason?: string;
};

export type ProxyTargetDiagnostics = {
  site: "ao3";
  scope: "home" | "public_work" | "login" | "search" | "other";
  policy: "preflight_only" | "safe_document_probe";
  document: ProxyDocumentDiagnostic;
  resources: ProxyResourceDiagnostics;
};

export type ProxyPreflightResponse =
  | {
      ok: true;
      normalizedUrl: string;
      finalUrl: string;
      status: number | null;
      responseHeaders?: ProxyResponseHeaderDiagnostics;
      risks: ProxyPreflightRisk[];
      diagnostics?: DiagnosticInfo;
    }
  | { ok: false; error: string };

/** preflight 诊断扩展信息 */
export type DiagnosticInfo = {
  stage: "validate" | "dns" | "preflight" | "risk" | "done";
  riskKind?: string;
  retryable: boolean;
  blocking?: boolean;
  suggestedAction?: CompatibilityAction;
};

/** 兼容性建议动作 */
export type CompatibilityAction =
  | "retry"
  | "open_direct"
  | "use_duckduckgo_lite"
  | "use_rakko_connect_plus";

/** /api/proxy/diagnose 响应 */
export type DiagnoseResponse =
  | {
      ok: true;
      url: string;
      finalUrl: string;
      stage: DiagnosticInfo["stage"];
      resolvedIp?: string;
      preflightStatus?: number | null;
      responseHeaders?: ProxyResponseHeaderDiagnostics;
      risks: ProxyPreflightRisk[];
      targetDiagnostics?: ProxyTargetDiagnostics;
      blocking?: boolean;
      suggestedAction?: CompatibilityAction;
    }
  | {
      ok: false;
      error: string;
      stage?: DiagnosticInfo["stage"];
      code?: string;
      blocking?: boolean;
    };

/** 标签页 */
export type Tab = {
  id: string;
  url: string;
  title: string;
  favicon?: string;
  isActive: boolean;
  isLoading: boolean;
  pinned?: boolean;
  audible?: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** iframe DOM 元素，非活跃标签通过 CSS 隐藏 */
  iframeElement: HTMLIFrameElement | null;
  /** Scramjet 帧控制器（go/back/forward/reload） */
  frameController: {
    go: (url: string | URL) => void;
    back: () => void;
    forward: () => void;
    reload: () => void;
  } | null;
};

/** Toast 展示状态 */
export type CompatibilityToastState = {
  visible: boolean;
  /** 离场动画进行中，用于追加 .closing CSS 类 */
  closing?: boolean;
  host: string;
  kind: string;
  message: string;
  action?: CompatibilityAction;
};
