/**
 * diagnose — 代理目标诊断端点。
 *
 * 提供比 /api/proxy/preflight 更详细的诊断信息，包括：
 *   - URL 校验（validate）
 *   - DNS 解析结果
 *   - HTTP 预检（preflight）
 *   - 风险评估
 *   - 建议动作
 *
 * 日志只记录安全化 host，不暴露完整 URL。
 */
import {
  diagnoseAo3Target,
  preflightProxyTarget,
  type ProxyPreflightRisk,
  type ProxyResponseHeaderDiagnostics,
  type ProxyTargetDiagnostics
} from "./proxyPreflight.js";
import {
  formatProxyValidationError,
  isProxySecurityBlockedError,
  SECURITY_LEVEL_UNSUPPORTED_CODE,
  normalizeProxyUrl,
  resolveAndValidateHostname,
  validateProxyInput
} from "./security/urlGuard.js";
import type { AppConfig, CompatibilityAction, DiagnosticInfo } from "./types.js";

export type DiagnoseStage = DiagnosticInfo["stage"];

export type DiagnoseResult =
  | {
      ok: true;
      url: string;
      finalUrl: string;
      stage: DiagnoseStage;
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
      stage?: DiagnoseStage;
      code?: string;
      blocking?: boolean;
    };

/**
 * 根据风险类型推荐用户动作。
 * 验证码/风控类默认推荐 Rakko Connect+，网络错误推荐重试或 DuckDuckGo Lite。
 * media_limit 推荐 Rakko Connect+（DRM/区域限制可能需要真实浏览器环境）。
 * login_required 推荐 open_direct 或 retry（提示用户登录后刷新）。
 */
function suggestAction(risks: ProxyPreflightRisk[]): CompatibilityAction | undefined {
  if (risks.length === 0) return undefined;

  const codes = new Set(risks.map((r) => r.code));

  if (codes.has(SECURITY_LEVEL_UNSUPPORTED_CODE)) {
    return undefined;
  }

  // 验证码/风控类 → 建议 Rakko Connect+
  if (
    codes.has("cloudflare_challenge") ||
    codes.has("akamai_bot_manager") ||
    codes.has("imperva_incapsula") ||
    codes.has("datadome_challenge") ||
    codes.has("hcaptcha_challenge")
  ) {
    return "use_rakko_connect_plus";
  }

  // 媒体限制（DRM/区域限制）→ 建议 Rakko Connect+（真实浏览器环境可绕过部分限制）
  if (codes.has("media_limit")) {
    return "use_rakko_connect_plus";
  }

  // 登录要求 → 建议直接打开后登录（代理内可以处理登录态）
  if (codes.has("login_required")) {
    return "retry";
  }

  if (codes.has("empty_page")) {
    return "retry";
  }

  // 拒绝访问 / 法律限制 → 建议直接打开
  if (codes.has("access_denied") || codes.has("legal_or_region_block")) {
    return "open_direct";
  }

  // 网络/上游错误 → 建议重试
  if (
    codes.has("preflight_failed") ||
    codes.has("upstream_error") ||
    codes.has("cloudflare_ssl_handshake_failed")
  ) {
    return "retry";
  }

  // 限流 → 建议稍后重试
  if (codes.has("rate_limited")) {
    return "retry";
  }

  // iframe 限制 → 建议直接打开
  if (codes.has("frame_blocked") || codes.has("csp_frame_ancestors")) {
    return "open_direct";
  }

  return undefined;
}

export async function diagnoseProxyTarget(
  rawUrl: string,
  config: AppConfig
): Promise<DiagnoseResult> {
  // Stage 1: validate
  let url: URL;
  try {
    url = validateProxyInput(rawUrl, config);
  } catch (error) {
    if (isProxySecurityBlockedError(error)) {
      const blockedUrl = normalizeProxyUrl(rawUrl).href;
      return {
        ok: true,
        url: blockedUrl,
        finalUrl: blockedUrl,
        stage: "risk",
        preflightStatus: null,
        risks: [
          {
            code: SECURITY_LEVEL_UNSUPPORTED_CODE,
            message: "该站点不支持在当前安全级别下通过代理访问"
          }
        ],
        blocking: true
      };
    }

    return {
      ok: false,
      error: formatProxyValidationError(error),
      stage: "validate"
    };
  }

  // Stage 2: DNS resolve
  try {
    await resolveAndValidateHostname(url.hostname);
  } catch (error) {
    return {
      ok: false,
      error: formatProxyValidationError(error, url.hostname),
      stage: "dns"
    };
  }

  // Stage 3 & 4: preflight + risk
  const preflight = await preflightProxyTarget(url.href, config, {
    includeEmbedPolicyRisks: true
  });

  if (!preflight.ok) {
    return {
      ok: false,
      error: preflight.error,
      stage: "preflight"
    };
  }

  const targetDiagnostics = await diagnoseAo3Target(preflight.finalUrl, config);
  const risks = [...preflight.risks];

  if (targetDiagnostics?.document.empty) {
    risks.push({
      code: "empty_page",
      message:
        targetDiagnostics.document.emptyReason ||
        "目标站点返回的 HTML 文档缺少可见内容，代理内可能显示为空"
    });
  }

  const suggestedAction = suggestAction(risks);

  return {
    ok: true,
    url: preflight.normalizedUrl,
    finalUrl: preflight.finalUrl,
    stage: risks.length > 0 ? "risk" : "done",
    preflightStatus: preflight.status,
    responseHeaders: preflight.responseHeaders,
    risks,
    targetDiagnostics,
    blocking: preflight.diagnostics?.blocking,
    suggestedAction
  };
}
