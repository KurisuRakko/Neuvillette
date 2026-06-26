/**
 * 统一兼容诊断模型。
 *
 * 之前兼容判断散落在 proxyUi、scramjet、scramjetTransport、proxyPreflight 中，
 * 各自返回字符串或内部对象，UI 难以区分具体失败原因。
 * 现在收敛为单一的 CompatibilityIssue 类型，kind 枚举覆盖所有已知的代理不兼容场景。
 *
 * 使用约定：
 *   - 每个检测点返回 CompatibilityIssue[] 而不是字符串
 *   - UI 层根据 kind + severity 决定展示方式
 *   - 热修复/站点补丁不允许新增 kind —— 新 kind 必须是通用问题类型
 */
export type CompatibilityIssueKind =
  | "captcha" // reCAPTCHA, hCaptcha, Cloudflare Turnstile 等人机验证
  | "bot_protection" // Cloudflare/Akamai/DataDome/PerimeterX 等 bot 检测
  | "login_required" // 目标站点要求登录或身份验证
  | "media_limit" // 视频/音频/流媒体的 DRM 或区域限制
  | "network_error" // DNS 解析失败、连接超时、连接被拒绝
  | "empty_page" // 页面加载完成但 DOM 无可见内容
  | "render_failed" // 代理视图已加载但页面无法稳定渲染
  | "transport_failed" // Bare 或目标站文档级传输失败
  | "security_level_unsupported" // 服务端安全级别策略阻断
  | "csp_policy" // CSP 策略阻止了 iframe 嵌入或脚本执行
  | "frame_blocked" // X-Frame-Options 或 frame-ancestors 禁止嵌入
  | "rate_limited" // HTTP 429 或限流响应
  | "access_denied" // HTTP 401/403 访问被拒绝
  | "legal_block" // HTTP 451 法律/地区限制
  | "server_error" // HTTP 5xx 上游服务器错误
  | "unknown"; // 兜底

/** 兼容问题描述，可被 UI 消费的结构化数据 */
export type CompatibilityIssue = {
  /** 问题分类 */
  kind: CompatibilityIssueKind;
  /** 人类可读的诊断消息（中文） */
  message: string;
  /** 关联的目标 URL */
  url: string;
  /** 问题来源：响应头分析 / 响应体分析 / DOM 探测 / 传输层错误 / 预检请求 */
  source: "response_headers" | "response_body" | "dom" | "transport" | "preflight";
};

/** 带严重程度的兼容警告，供 UI 展示使用 */
export type CompatibilityWarning = CompatibilityIssue & {
  severity: "info" | "warning" | "error";
};

/** 根据 HTTP 状态码和响应头做初步的兼容分类 */
export function classifyResponseStatus(status: number): CompatibilityIssueKind {
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "access_denied";
  if (status === 451) return "legal_block";
  if (status >= 500 && status <= 599) return "server_error";
  if (status >= 400 && status < 500) return "access_denied";
  return "unknown";
}

/** 将 HTTP 状态码映射到合适的严重程度 */
export function severityForStatus(status: number): CompatibilityWarning["severity"] {
  if (status === 429) return "warning";
  if (status === 401 || status === 403) return "error";
  if (status === 451) return "warning";
  if (status >= 500) return "error";
  return "warning";
}

/** 将预检风险码映射到严重程度。
 * frame_blocked / csp_frame_ancestors 降级为 info，
 * 因为代理的传输层（Service Worker + Bare 响应过滤）会自动剥离这些头。 */
export function severityForPreflightRiskCode(
  code: string
): CompatibilityWarning["severity"] {
  switch (code) {
    case "frame_blocked":
    case "csp_frame_ancestors":
      return "info";
    case "cloudflare_challenge":
    case "akamai_bot_manager":
    case "imperva_incapsula":
    case "datadome_challenge":
    case "perimeterx_challenge":
    case "f5_shape_challenge":
    case "hcaptcha_challenge":
    case "recaptcha_challenge":
    case "turnstile_challenge":
    case "sucuri_waf":
    case "cloudfront_waf":
    case "fastly_waf":
    case "barracuda_waf":
    case "generic_waf":
    case "google_cloud_armor":
    case "azure_waf":
    case "aws_waf":
    case "radware_waf":
    case "fortinet_waf":
    case "citrix_waf":
    case "distil_waf":
    case "shieldsquare_waf":
    case "kasada_challenge":
    case "arkose_challenge":
    case "geetest_challenge":
    case "netacea_waf":
    case "stackpath_waf":
    case "alibaba_waf":
    case "tencent_waf":
    case "access_denied":
    case "login_required":
    case "legal_or_region_block":
    case "rate_limited":
    case "security_level_unsupported":
      return "error";
    case "media_limit":
    case "upstream_error":
    case "cloudflare_ssl_handshake_failed":
    case "timeout":
    case "dns_failure":
    case "tls_error":
    case "preflight_failed":
    case "empty_page":
      return "warning";
    default:
      return "info";
  }
}

const COMPAT_MESSAGE_PREFIX = "兼容提示：";

/**
 * 将服务端预检 risk code 映射到统一的 CompatibilityIssueKind。
 * 服务端 proxyPreflight 返回的 code 是蛇形命名字符串，
 * 这里按语义归类到客户端的 kind 枚举。
 */
export function mapPreflightRiskCodeToKind(
  code: string
): CompatibilityIssueKind {
  switch (code) {
    case "cloudflare_challenge":
    case "akamai_bot_manager":
    case "imperva_incapsula":
    case "datadome_challenge":
    case "perimeterx_challenge":
    case "f5_shape_challenge":
    case "sucuri_waf":
    case "cloudfront_waf":
    case "fastly_waf":
    case "barracuda_waf":
    case "generic_waf":
    // 新增 WAF/CDN 产品
    case "google_cloud_armor":
    case "azure_waf":
    case "aws_waf":
    case "radware_waf":
    case "fortinet_waf":
    case "citrix_waf":
    case "distil_waf":
    case "shieldsquare_waf":
    case "kasada_challenge":
    case "netacea_waf":
    case "stackpath_waf":
    case "alibaba_waf":
    case "tencent_waf":
      return "bot_protection";
    case "hcaptcha_challenge":
    case "recaptcha_challenge":
    case "turnstile_challenge":
    case "arkose_challenge":
    case "geetest_challenge":
      return "captcha";
    case "rate_limited":
      return "rate_limited";
    case "access_denied":
      return "access_denied";
    case "legal_or_region_block":
      return "legal_block";
    case "cloudflare_ssl_handshake_failed":
    case "upstream_error":
      return "server_error";
    case "tls_error":
      return "network_error";
    case "frame_blocked":
      return "frame_blocked";
    case "csp_frame_ancestors":
      return "csp_policy";
    case "security_level_unsupported":
      return "security_level_unsupported";
    case "media_limit":
      return "media_limit";
    case "login_required":
      return "login_required";
    case "empty_page":
      return "empty_page";
    case "preflight_failed":
      return "network_error";
    case "timeout":
      return "network_error";
    case "dns_failure":
      return "network_error";
    default:
      return "unknown";
  }
}

/** 将 CompatibilityIssue 序列化为 UI 显示字符串（保持向后兼容） */
export function formatCompatibilityMessage(issue: CompatibilityIssue): string {
  return `${COMPAT_MESSAGE_PREFIX}${issue.message}`;
}

/** 从兼容消息字符串中提取原始消息（去掉前缀） */
export function readCompatibilityMessage(message: string): string | null {
  return message.startsWith(COMPAT_MESSAGE_PREFIX)
    ? message.slice(COMPAT_MESSAGE_PREFIX.length)
    : null;
}

/**
 * 从媒体错误消息中识别兼容问题类型。
 * 由 YouTube/X 等视频站点的 DOM 监控代码调用，
 * 将 video 元素错误转换为 CompatibilityIssue。
 */
export function classifyMediaError(
  errorMessage: string,
  url = "",
): CompatibilityIssue | null {
  const lower = errorMessage.toLowerCase();

  // DRM/加密媒体
  if (/drm|encrypted|widevine|fairplay|playready|eme/i.test(lower)) {
    return {
      kind: "media_limit",
      message: "目标站点的媒体资源受 DRM 保护，代理内无法播放",
      url,
      source: "dom",
    };
  }

  // 格式不支持
  if (/not.?supported|unsupported|codec|mimetype/i.test(lower)) {
    return {
      kind: "media_limit",
      message: "目标站点使用了不支持的媒体格式或编解码器",
      url,
      source: "dom",
    };
  }

  // 区域限制
  if (/region|country|geo|location|not.?available/i.test(lower)) {
    return {
      kind: "media_limit",
      message: "目标站点的媒体资源存在地区限制，当前代理出口无法访问",
      url,
      source: "dom",
    };
  }

  // 风控/限流
  if (/rate.?limit|throttl|too.?many|quota/i.test(lower)) {
    return {
      kind: "rate_limited",
      message: "目标站点对媒体资源的访问频率进行了限制",
      url,
      source: "dom",
    };
  }

  // 网络错误
  if (/network|timeout|abort|failed.?to.?fetch/i.test(lower)) {
    return {
      kind: "network_error",
      message: "媒体资源网络请求失败，可能因传输层限制或网络不稳定",
      url,
      source: "dom",
    };
  }

  return null;
}
