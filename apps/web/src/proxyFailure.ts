import type { CompatibilityIssue } from "./compatibility";
import { redactSensitiveText } from "./sensitiveText";
import type { DiagnoseResponse, ProxyPreflightRisk } from "./types";

export const SECURITY_LEVEL_UNSUPPORTED_CODE = "security_level_unsupported";
export const SECURITY_BLOCKED_MESSAGE =
  "您正在访问诈骗网站，为了保护您的安全 已经屏蔽链接";

export type ProxyFailureNotice = {
  kind:
    | "security_level_unsupported"
    | "access_control_challenge"
    | "render_failed"
    | "transport_failed"
    | "initialization_failed";
  title: string;
  message: string;
  detail?: string;
  detailKind?: string;
  blocking: boolean;
  status?: number;
  url?: string;
  directUrl?: string;
};

export type ProxyFailureMessagePayload = {
  type: "neuvillette:proxy-failure";
  kind?: ProxyFailureNotice["kind"];
  title?: string;
  message?: string;
  detail?: string;
  detailKind?: string;
  status?: number;
  url?: string;
};

export function securityBlockedNotice(url?: string): ProxyFailureNotice {
  return {
    kind: "security_level_unsupported",
    title: "链接已屏蔽",
    message: SECURITY_BLOCKED_MESSAGE,
    detail: "Neuvillette 已停止继续加载该链接，也不会把目标地址发送到代理服务。",
    blocking: true,
    url
  };
}

const directAccessRiskCodes = new Set([
  "cloudflare_challenge",
  "akamai_bot_manager",
  "imperva_incapsula",
  "datadome_challenge",
  "perimeterx_challenge",
  "f5_shape_challenge",
  "hcaptcha_challenge",
  "recaptcha_challenge",
  "turnstile_challenge",
  "sucuri_waf",
  "cloudfront_waf",
  "fastly_waf",
  "barracuda_waf",
  "generic_waf",
  "rate_limited",
  // 嵌入策略限制：服务端建议 open_direct，前端统一显示直接打开按钮
  "frame_blocked",
  "csp_frame_ancestors"
]);

function requiresDirectAccess(risk: ProxyPreflightRisk | undefined): boolean {
  return Boolean(risk && directAccessRiskCodes.has(risk.code));
}

function accessControlNotice(
  diagnosis: Extract<DiagnoseResponse, { ok: true }>,
  risk: ProxyPreflightRisk,
  fallbackUrl: string
): ProxyFailureNotice {
  const directUrl = diagnosis.finalUrl || diagnosis.url || fallbackUrl;
  return {
    kind: "access_control_challenge",
    title: "需要目标站点验证",
    message: "目标站点正在进行访问验证或访问控制。",
    detail:
      `${risk.message}。Neuvillette 不会自动处理验证；你可以直接打开目标站点，也可以在代理内尝试由你本人完成。`,
    detailKind: risk.code,
    blocking: true,
    status: diagnosis.preflightStatus ?? undefined,
    url: diagnosis.url || fallbackUrl,
    directUrl
  };
}

export function renderFailedNotice(
  url: string | undefined,
  detail?: string
): ProxyFailureNotice {
  return {
    kind: "render_failed",
    title: "页面渲染失败",
    message: "目标站点已响应，但代理视图无法完成渲染。",
    detail,
    blocking: false,
    url
  };
}

export function transportFailedNotice(
  url: string | undefined,
  detail?: string,
  options: {
    detailKind?: string;
    message?: string;
    status?: number;
    title?: string;
  } = {}
): ProxyFailureNotice {
  return {
    kind: "transport_failed",
    title: options.title || "页面渲染失败",
    message: options.message || "目标站点请求失败，代理视图无法继续渲染。",
    detail,
    detailKind: options.detailKind,
    blocking: false,
    status: options.status,
    url
  };
}

export function initializationFailedNotice(detail?: string): ProxyFailureNotice {
  return {
    kind: "initialization_failed",
    title: "代理初始化失败",
    message: "代理运行环境没有准备好，请重试。",
    detail: redactSensitiveText(detail),
    blocking: false
  };
}

function firstRisk(risks: ProxyPreflightRisk[]): ProxyPreflightRisk | undefined {
  return risks[0];
}

export function failureNoticeFromDiagnose(
  diagnosis: DiagnoseResponse,
  fallbackUrl: string
): ProxyFailureNotice | null {
  if (!diagnosis.ok) {
    if (
      diagnosis.blocking ||
      diagnosis.code === SECURITY_LEVEL_UNSUPPORTED_CODE
    ) {
      return securityBlockedNotice(fallbackUrl);
    }
    return null;
  }

  const risk = firstRisk(diagnosis.risks);
  if (
    diagnosis.blocking ||
    risk?.code === SECURITY_LEVEL_UNSUPPORTED_CODE
  ) {
    return securityBlockedNotice(diagnosis.url || fallbackUrl);
  }

  if (risk && requiresDirectAccess(risk)) {
    return accessControlNotice(diagnosis, risk, fallbackUrl);
  }

  return null;
}

export function failureNoticeFromCompatibilityIssue(
  issue: CompatibilityIssue
): ProxyFailureNotice | null {
  if (issue.kind === "render_failed" || issue.kind === "empty_page") {
    return renderFailedNotice(issue.url, issue.message);
  }

  if (issue.kind === "security_level_unsupported") {
    return securityBlockedNotice(issue.url);
  }

  return null;
}

export function failureNoticeFromProxyMessage(
  payload: ProxyFailureMessagePayload
): ProxyFailureNotice {
  if (payload.kind === "security_level_unsupported") {
    return securityBlockedNotice(payload.url);
  }

  if (payload.kind === "render_failed") {
    return renderFailedNotice(payload.url, payload.detail || payload.message);
  }

  return transportFailedNotice(payload.url, payload.detail || payload.message, {
    detailKind: payload.detailKind,
    message: payload.message,
    status: payload.status,
    title: payload.title
  });
}

export function shouldShowProxyFailureOverlay(
  notice: ProxyFailureNotice | null
): boolean {
  return Boolean(
    notice &&
      (notice.blocking ||
        notice.kind === "transport_failed" ||
        notice.kind === "initialization_failed")
  );
}

export function isProxyFailureMessage(
  value: unknown
): value is ProxyFailureMessagePayload {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "neuvillette:proxy-failure"
  );
}
