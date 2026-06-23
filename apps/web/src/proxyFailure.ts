import type { CompatibilityIssue } from "./compatibility";
import type { DiagnoseResponse, ProxyPreflightRisk } from "./types";

export const SECURITY_LEVEL_UNSUPPORTED_CODE = "security_level_unsupported";

export type ProxyFailureNotice = {
  kind:
    | "security_level_unsupported"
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

function securityUnsupportedNotice(url?: string): ProxyFailureNotice {
  return {
    kind: "security_level_unsupported",
    title: "访问失败",
    message: "安全级别不支持",
    detail: "该站点不支持在当前安全级别下通过代理访问。",
    blocking: true,
    url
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
    detail,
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
      return securityUnsupportedNotice(fallbackUrl);
    }
    return null;
  }

  const risk = firstRisk(diagnosis.risks);
  if (
    diagnosis.blocking ||
    risk?.code === SECURITY_LEVEL_UNSUPPORTED_CODE
  ) {
    return securityUnsupportedNotice(diagnosis.url || fallbackUrl);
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
    return securityUnsupportedNotice(issue.url);
  }

  return null;
}

export function failureNoticeFromProxyMessage(
  payload: ProxyFailureMessagePayload
): ProxyFailureNotice {
  if (payload.kind === "security_level_unsupported") {
    return securityUnsupportedNotice(payload.url);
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
