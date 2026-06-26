/**
 * proxyRiskClassifiers — 代理预检风险识别与诊断建议。
 *
 * 从 proxyPreflight.ts 中提取，避免单文件超过 1000 行。
 * 覆盖 Cloudflare、reCAPTCHA、hCaptcha、Turnstile、DataDome、Akamai、
 * PerimeterX/HUMAN、F5/Shape、Imperva/Incapsula、Sucuri、CloudFront WAF、
 * Fastly WAF、Barracuda、通用 WAF、限流、登录墙、媒体限制、上游错误、
 * DNS 失败、超时、嵌入策略等风险分类。
 */
import type { DiagnosticInfo } from "./types.js";
import { SECURITY_LEVEL_UNSUPPORTED_CODE } from "./security/urlGuard.js";

export type ProxyPreflightRisk = {
  code:
    | "cloudflare_challenge"
    | "cloudflare_ssl_handshake_failed"
    | "akamai_bot_manager"
    | "imperva_incapsula"
    | "datadome_challenge"
    | "perimeterx_challenge"
    | "f5_shape_challenge"
    | "hcaptcha_challenge"
    | "recaptcha_challenge"
    | "turnstile_challenge"
    | "sucuri_waf"
    | "cloudfront_waf"
    | "fastly_waf"
    | "barracuda_waf"
    | "generic_waf"
    | "google_cloud_armor"
    | "azure_waf"
    | "aws_waf"
    | "radware_waf"
    | "fortinet_waf"
    | "citrix_waf"
    | "distil_waf"
    | "shieldsquare_waf"
    | "kasada_challenge"
    | "arkose_challenge"
    | "geetest_challenge"
    | "netacea_waf"
    | "stackpath_waf"
    | "alibaba_waf"
    | "tencent_waf"
    | "rate_limited"
    | "access_denied"
    | "legal_or_region_block"
    | "upstream_error"
    | "tls_error"
    | "timeout"
    | "dns_failure"
    | "frame_blocked"
    | "csp_frame_ancestors"
    | "security_level_unsupported"
    | "media_limit"
    | "login_required"
    | "empty_page"
    | "preflight_failed";
  message: string;
};

type HeaderMap = Record<string, string | string[] | undefined>;

const challengeOrAccessControlRisks = new Set([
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
  "google_cloud_armor",
  "azure_waf",
  "aws_waf",
  "radware_waf",
  "fortinet_waf",
  "citrix_waf",
  "distil_waf",
  "shieldsquare_waf",
  "kasada_challenge",
  "arkose_challenge",
  "geetest_challenge",
  "netacea_waf",
  "stackpath_waf",
  "alibaba_waf",
  "tencent_waf",
  "rate_limited"
]);

export function isChallengeOrAccessControlRisk(
  code: string | undefined
): boolean {
  return Boolean(code && challengeOrAccessControlRisks.has(code));
}

function headerValue(headers: HeaderMap, name: string): string {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value.join(", ") : value || "";
}

/**
 * 将响应头 Map 转换为全小写键的查找表，避免 describeProxyPreflightRisks 中
 * 对同一头部重复进行 toLowerCase() 和属性查找。
 */
function buildHeaderLookup(headers: HeaderMap): Map<string, string> {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(headers)) {
    map.set(key.toLowerCase(), Array.isArray(value) ? value.join(", ") : value || "");
  }
  return map;
}

function isHtmlLike(headers: HeaderMap, status: number): boolean {
  const contentType = headerValue(headers, "content-type").toLowerCase();
  return (
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml") ||
    (!contentType && status >= 400)
  );
}

/**
 * 根据响应状态码和响应头识别代理访问风险。
 * 不依赖响应体——只使用 HEAD/GET Range:0-0 就能获取的信息。
 */
export function describeProxyPreflightRisks(
  status: number,
  headers: HeaderMap,
  options: { includeEmbedPolicyRisks?: boolean } = {}
): ProxyPreflightRisk[] {
  const risks: ProxyPreflightRisk[] = [];

  // 一次性构建小写键查找表，后续所有头部查询都复用此 Map，
  // 避免对同一头部名称反复调用 toLowerCase()
  const h = buildHeaderLookup(headers);
  const get = (name: string): string => h.get(name.toLowerCase()) || "";

  const server = get("server").toLowerCase();
  const cfMitigated = get("cf-mitigated").toLowerCase();
  const xFrameOptions = get("x-frame-options").toLowerCase();
  const csp = get("content-security-policy").toLowerCase();
  const htmlLike = isHtmlLike(headers, status);
  const setCookie = get("set-cookie").toLowerCase();
  const cloudflareSslHandshakeFailed =
    status === 525 && server.includes("cloudflare");

  if (cloudflareSslHandshakeFailed) {
    risks.push({
      code: "cloudflare_ssl_handshake_failed",
      message:
        "Cloudflare 与目标源站 SSL 握手失败，目标站点上游可能暂时不可用，请稍后重试"
    });
  }

  if (
    cfMitigated.includes("challenge") ||
    (server.includes("cloudflare") && [403, 429, 503].includes(status))
  ) {
    risks.push({
      code: "cloudflare_challenge",
      message:
        "目标站点正在进行 Cloudflare/浏览器验证，代理内无法保证完成验证，请直接打开目标站点"
    });
  }

  // Akamai Bot Manager / Akamai CDN 风控挑战
  // ak_bmsc 是 Akamai Bot Manager Session Cookie
  const akamaiCookie = /(?:^|;\s*)ak_bmsc=/i.test(setCookie);
  if (
    server.includes("akamai") ||
    get("x-akamai-request-id").length > 0 ||
    akamaiCookie
  ) {
    if ([403, 429].includes(status) || akamaiCookie) {
      risks.push({
        code: "akamai_bot_manager",
        message:
          "目标站点正在使用 Akamai 防护进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
      });
    }
  }

  // Imperva/Incapsula 反自动化
  if (
    server.includes("incapsula") ||
    /visid_incap_/i.test(setCookie) ||
    /incap_ses_/i.test(setCookie) ||
    /nlbi_/i.test(setCookie) ||
    /reese84/i.test(setCookie) ||
    get("x-iinfo").length > 0
  ) {
    risks.push({
      code: "imperva_incapsula",
      message:
        "目标站点正在使用 Imperva/Incapsula 安全防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // DataDome 反机器人
  if (
    server.includes("datadome") ||
    get("x-datadome").length > 0
  ) {
    risks.push({
      code: "datadome_challenge",
      message:
        "目标站点正在使用 DataDome 访问控制，代理内无法保证完成验证，请直接打开目标站点"
    });
  }

  // PerimeterX / HUMAN 访问控制
  if (
    (server.includes("perimeterx") ||
      server.includes("human") ||
      get("x-px").length > 0 ||
      /(?:^|;\s*)_px\d?=|(?:^|;\s*)pxcts=/i.test(setCookie)) &&
    [403, 429].includes(status)
  ) {
    risks.push({
      code: "perimeterx_challenge",
      message:
        "目标站点正在使用 PerimeterX/HUMAN 访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Shape Security / F5 Bot Defense
  // 注意：ak_bmsc cookie 属于 Akamai Bot Manager，不在此处匹配
  if (
    (server.includes("shape") ||
      server.includes("big-ip") ||
      server.includes("f5") ||
      get("x-shape-cache").length > 0 ||
      get("x-f5-request-id").length > 0 ||
      /(?:^|;\s*)(?:bm_sz|f5_cspm)=/i.test(setCookie)) &&
    [403, 429].includes(status)
  ) {
    risks.push({
      code: "f5_shape_challenge",
      message:
        "目标站点正在使用 F5/Shape 安全防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  if (status === 429) {
    risks.push({
      code: "rate_limited",
      message:
        "目标站点正在限流或进行访问控制，代理内无法保证继续访问，请直接打开目标站点或稍后再试"
    });
  }

  // 401 → 目标站点要求身份验证（登录墙）
  if (status === 401) {
    const wwwAuth = get("www-authenticate");
    if (wwwAuth) {
      risks.push({
        code: "login_required",
        message: "目标站点要求登录认证，代理内登录后可继续浏览"
      });
    } else {
      risks.push({
        code: "access_denied",
        message: "目标站点拒绝了代理请求，可能需要登录、地区/IP 验证或禁止代理访问"
      });
    }
  }

  if (status === 403) {
    // 检查响应是否为媒体资源被 DRM/区域限制阻断
    const ct = get("content-type").toLowerCase();
    if (ct.includes("video/") || ct.includes("audio/") || ct.includes("application/vnd.apple.mpegurl")) {
      risks.push({
        code: "media_limit",
        message: "目标站点的媒体资源可能受 DRM 保护或存在地区限制，代理内无法播放"
      });
    } else {
      risks.push({
        code: "access_denied",
        message: "目标站点拒绝了代理请求，可能需要登录、地区/IP 验证或禁止代理访问"
      });
    }
  }

  if (status === 451) {
    risks.push({
      code: "legal_or_region_block",
      message: "目标站点因法律或地区限制拒绝访问，代理无法保证可用"
    });
  }

  if (
    [500, 502, 503, 520, 521, 522, 523, 524].includes(status) ||
    (status === 525 && !cloudflareSslHandshakeFailed)
  ) {
    risks.push({
      code: "upstream_error",
      message: "目标站点或上游防护返回错误，代理内可能无法稳定打开"
    });
  }

  // hCaptcha 检测（set-cookie 或 server 中出现 hcaptcha）
  if (/hcaptcha/i.test(setCookie) || /hcaptcha/i.test(server)) {
    risks.push({
      code: "hcaptcha_challenge",
      message:
        "目标站点正在使用 hCaptcha 人机验证，代理内无法保证完成验证，请直接打开目标站点"
    });
  }

  // reCAPTCHA 检测（set-cookie 或 server 中出现 recaptcha 特征）
  if (
    /_grecaptcha/i.test(setCookie) ||
    /recaptcha/i.test(server) ||
    (status === 403 && /recaptcha/i.test(get("www-authenticate")))
  ) {
    risks.push({
      code: "recaptcha_challenge",
      message:
        "目标站点正在使用 reCAPTCHA 人机验证，代理内无法保证完成验证，请直接打开目标站点"
    });
  }

  // Cloudflare Turnstile 检测（独立于通用 Cloudflare challenge，识别 Turnstile 特征）
  if (
    /turnstile/i.test(setCookie) ||
    /turnstile/i.test(server) ||
    /cf-turnstile/i.test(get("cf-mitigated"))
  ) {
    risks.push({
      code: "turnstile_challenge",
      message:
        "目标站点正在使用 Cloudflare Turnstile 验证，代理内无法保证完成验证，请直接打开目标站点"
    });
  }

  // Sucuri WAF 检测
  if (
    /sucuri/i.test(server) ||
    get("x-sucuri-id").length > 0 ||
    get("x-sucuri-cache").length > 0
  ) {
    risks.push({
      code: "sucuri_waf",
      message:
        "目标站点正在使用 Sucuri 安全防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // AWS CloudFront WAF 检测
  // 触发条件（403/429 状态码 + 满足任一 CloudFront 特征）：
  //   - server 含 "cloudfront"（不再要求 x-amzn-requestid）
  //   - 存在 x-amz-cf-id 或 x-amz-cf-pop 头（CloudFront 签名头）
  //   - x-cache 头为 "Error from cloudfront"
  // 5xx 错误由 upstream_error 分类器处理，不在此处触发。
  const cfId = get("x-amz-cf-id");
  const cfPop = get("x-amz-cf-pop");
  const cfCache = get("x-cache").toLowerCase();
  if (
    [403, 429].includes(status) &&
    (
      server.includes("cloudfront") ||
      cfId.length > 0 ||
      cfPop.length > 0 ||
      cfCache === "error from cloudfront"
    )
  ) {
    risks.push({
      code: "cloudfront_waf",
      message:
        "目标站点正在使用 AWS CloudFront WAF 进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Fastly WAF 检测
  if (
    /fastly/i.test(server) ||
    /fastly/i.test(get("x-served-by")) ||
    get("x-fastly-request-id").length > 0
  ) {
    if ([403, 429, 503].includes(status)) {
      risks.push({
        code: "fastly_waf",
        message:
          "目标站点正在使用 Fastly 防护进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
      });
    }
  }

  // Barracuda WAF 检测
  if (
    /barracuda/i.test(server) ||
    /barracuda/i.test(setCookie) ||
    get("x-barracuda").length > 0
  ) {
    risks.push({
      code: "barracuda_waf",
      message:
        "目标站点正在使用 Barracuda 安全防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Google Cloud Armor 检测
  // 可通过 x-cloud-armor-* 头或 403/429 + 特定 header 组合识别
  if (
    get("x-cloud-armor").length > 0 ||
    ([403, 429].includes(status) &&
      server.includes("google") &&
      /cloud.?armor/i.test(server))
  ) {
    risks.push({
      code: "google_cloud_armor",
      message:
        "目标站点正在使用 Google Cloud Armor 进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Azure WAF / Azure Front Door 检测
  if (
    get("x-azure-ref").length > 0 ||
    get("x-azure-fdid").length > 0 ||
    ([403, 429].includes(status) &&
      get("x-ms-request-id").length > 0)
  ) {
    risks.push({
      code: "azure_waf",
      message:
        "目标站点正在使用 Azure/Azure Front Door 防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // AWS WAF 独立检测（无 CloudFront 时的 AWS WAF）
  if (
    [403, 429].includes(status) &&
    get("x-amzn-requestid").length > 0 &&
    !risks.some((r) => r.code === "cloudfront_waf")
  ) {
    risks.push({
      code: "aws_waf",
      message:
        "目标站点正在使用 AWS WAF 进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Radware / AppWall 检测
  if (
    /radware/i.test(server) ||
    get("x-radware-request-id").length > 0 ||
    /(?:^|;\s*)radware_/i.test(setCookie)
  ) {
    risks.push({
      code: "radware_waf",
      message:
        "目标站点正在使用 Radware 安全防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Fortinet FortiWeb 检测
  if (
    /fortinet/i.test(server) ||
    /fortiweb/i.test(server) ||
    get("x-fortinet").length > 0 ||
    /(?:^|;\s*)FORTIWAFSID=/i.test(setCookie)
  ) {
    risks.push({
      code: "fortinet_waf",
      message:
        "目标站点正在使用 Fortinet FortiWeb 防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Citrix NetScaler / ADC WAF 检测
  if (
    /citrix/i.test(server) ||
    /netscaler/i.test(server) ||
    get("x-citrix-via").length > 0 ||
    /(?:^|;\s*)ns_af=/i.test(setCookie)
  ) {
    risks.push({
      code: "citrix_waf",
      message:
        "目标站点正在使用 Citrix NetScaler 安全防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Distil Networks 检测
  if (
    get("x-distil-cs").length > 0 ||
    get("x-distil").length > 0
  ) {
    risks.push({
      code: "distil_waf",
      message:
        "目标站点正在使用 Distil Networks 访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // ShieldSquare / Radware Bot Manager 检测
  if (
    get("x-shieldsquare").length > 0 ||
    /(?:^|;\s*)_ss_/i.test(setCookie) ||
    /shieldsquare/i.test(server)
  ) {
    risks.push({
      code: "shieldsquare_waf",
      message:
        "目标站点正在使用 ShieldSquare 机器人检测，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Kasada 检测
  if (
    get("x-kasada").length > 0 ||
    /(?:^|;\s*)__kdt=/i.test(setCookie) ||
    /kasada/i.test(server)
  ) {
    risks.push({
      code: "kasada_challenge",
      message:
        "目标站点正在使用 Kasada 机器人防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Arkose Labs / FunCaptcha 检测
  if (
    /(?:^|;\s*)fc_/i.test(setCookie) ||
    get("arkose").length > 0 ||
    /funcaptcha|arkose/i.test(server)
  ) {
    risks.push({
      code: "arkose_challenge",
      message:
        "目标站点正在使用 Arkose Labs 人机验证，代理内无法保证完成验证，请直接打开目标站点"
    });
  }

  // GeeTest 检测（主要靠 set-cookie 中的 gt 参数和 server 头）
  if (
    /(?:^|;\s*)gt=/i.test(setCookie) ||
    /geetest/i.test(server) ||
    get("x-geetest").length > 0
  ) {
    risks.push({
      code: "geetest_challenge",
      message:
        "目标站点正在使用 GeeTest 人机验证，代理内无法保证完成验证，请直接打开目标站点"
    });
  }

  // Netacea 检测
  if (
    get("x-netacea").length > 0 ||
    /(?:^|;\s*)_netacea/i.test(setCookie) ||
    /netacea/i.test(server)
  ) {
    risks.push({
      code: "netacea_waf",
      message:
        "目标站点正在使用 Netacea 机器人检测，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // StackPath 检测
  if (
    get("x-stackpath").length > 0 ||
    /stackpath/i.test(server)
  ) {
    risks.push({
      code: "stackpath_waf",
      message:
        "目标站点正在使用 StackPath 安全防护，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Alibaba Cloud WAF 检测
  if (
    get("eagleeye-traceid").length > 0 ||
    get("ali-cdn-real-ip").length > 0 ||
    /alibaba.?cloud.?waf/i.test(server) ||
    (/alibaba/i.test(server) && [403, 429].includes(status))
  ) {
    risks.push({
      code: "alibaba_waf",
      message:
        "目标站点正在使用阿里云 WAF 进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // Tencent Cloud WAF / CDN 检测
  if (
    get("x-nws-log-uuid").length > 0 ||
    get("x-tencent").length > 0 ||
    /tencent.?cloud.?waf/i.test(server) ||
    (/tencent/i.test(server) && [403, 429].includes(status))
  ) {
    risks.push({
      code: "tencent_waf",
      message:
        "目标站点正在使用腾讯云 WAF 进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  // 通用 WAF 检测（Cookie 中出现机器人检测 token，但不匹配已知产品）
  if (
    !risks.some((r) => challengeOrAccessControlRisks.has(r.code)) &&
    [403, 429].includes(status) &&
    (/(?:^|;\s*)(?:bot_protection|security_session|waf_bypass|incap_ses|visid_incap|nlbi_|_waf_|bessionid)/i.test(setCookie) ||
      /(?:^|;\s*)XSRF-TOKEN=/i.test(setCookie) ||
      get("x-waf-bypass").length > 0 ||
      /waf/i.test(server))
  ) {
    risks.push({
      code: "generic_waf",
      message:
        "目标站点正在使用安全防护进行访问控制，代理内无法保证继续访问，请直接打开目标站点"
    });
  }

  if (options.includeEmbedPolicyRisks && htmlLike && xFrameOptions) {
    risks.push({
      code: "frame_blocked",
      message: "目标站点声明限制 iframe 嵌入，若页面空白请使用直接打开"
    });
  }

  if (options.includeEmbedPolicyRisks && htmlLike && /\bframe-ancestors\b/.test(csp)) {
    risks.push({
      code: "csp_frame_ancestors",
      message: "目标站点设置了 frame-ancestors 嵌入策略，代理内可能显示不完整"
    });
  }

  return risks;
}

/**
 * 根据风险列表构建诊断信息，包括阶段、是否可重试、建议动作等。
 * 验证码/风控/限流 → open_direct；媒体限制 → use_rakko_connect_plus；
 * 登录/超时/上游错误/空页面/DNS → retry；安全阻止 → 无建议动作。
 */
export function buildPreflightDiagnostics(
  risks: ProxyPreflightRisk[]
): DiagnosticInfo {
  const riskKind = risks.length > 0 ? risks[0].code : undefined;
  const stage = risks.length > 0 ? "risk" : "done";
  const blocking = riskKind === SECURITY_LEVEL_UNSUPPORTED_CODE;

  let suggestedAction: DiagnosticInfo["suggestedAction"];
  if (!riskKind) {
    suggestedAction = undefined;
  } else if (blocking) {
    suggestedAction = undefined;
  } else if (isChallengeOrAccessControlRisk(riskKind)) {
    suggestedAction = "open_direct";
  } else if (riskKind === "media_limit") {
    suggestedAction = "use_rakko_connect_plus";
  } else if (riskKind === "login_required") {
    suggestedAction = "retry";
  } else if (riskKind === "empty_page") {
    suggestedAction = "retry";
  } else if (riskKind === "access_denied" || riskKind === "legal_or_region_block" ||
             riskKind === "frame_blocked" || riskKind === "csp_frame_ancestors" ||
             riskKind === "tls_error") {
    suggestedAction = "open_direct";
  } else {
    suggestedAction = "retry";
  }

  return {
    stage,
    riskKind,
    blocking,
    retryable:
      riskKind === "preflight_failed" ||
      riskKind === "upstream_error" ||
      riskKind === "cloudflare_ssl_handshake_failed" ||
      riskKind === "timeout" ||
      riskKind === "dns_failure" ||
      riskKind === "tls_error" ||
      riskKind === "empty_page",
    suggestedAction
  };
}

export function buildSecurityBlockedRisk(): ProxyPreflightRisk {
  return {
    code: SECURITY_LEVEL_UNSUPPORTED_CODE,
    message: "该站点不支持在当前安全级别下通过代理访问"
  };
}
