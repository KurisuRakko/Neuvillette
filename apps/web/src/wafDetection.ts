/**
 * wafDetection — 基于响应头的 WAF/CDN/安全防护系统检测。
 *
 * 从 scramjetTransport.ts 拆分出来的响应头级 WAF 诊断功能，
 * 防止主文件超过 1000 行限制。
 *
 * 检测策略：通过 Server 头、Set-Cookie 模式、X-* 自定义头
 * 识别目标站点是否正在使用 WAF/反向代理/安全防护。
 */
import { readFirstRawHeader } from "./transportHeaders";
import type { CompatibilityIssue } from "./compatibility";

type RawHeaders = Array<[string, string]>;

/**
 * WAF 检测规则定义
 */
interface WafDetectionRule {
  /** WAF 名称（用于诊断消息） */
  name: string;
  /** 检测条件列表（任一匹配即触发） */
  conditions: Array<(server: string, setCookie: string, headers: RawHeaders, status: number) => boolean>;
  /** 兼容问题类型 */
  kind: CompatibilityIssue["kind"];
  /** 消息模板（{name} 会被替换为 WAF 名称） */
  message: string;
}

/**
 * 可选的 WAF 检测条件：检查 Server 头是否包含某字符串
 */
function serverContains(needle: string): (server: string) => boolean {
  return (server: string) => server.includes(needle);
}

/**
 * 可选的 WAF 检测条件：检查 Set-Cookie 头是否匹配正则
 */
function cookieMatches(pattern: RegExp): (_server: string, _setCookie: string) => boolean {
  return (_server: string, setCookie: string) => pattern.test(setCookie);
}

/**
 * 可选的 WAF 检测条件：检查自定义响应头是否存在
 */
function headerExists(headerName: string): (_server: string, _setCookie: string, headers: RawHeaders) => boolean {
  return (_server: string, _setCookie: string, headers: RawHeaders) => {
    const val = readFirstRawHeader(headers, headerName);
    return val !== null && val.length > 0;
  };
}

/**
 * 可选的 WAF 检测条件：status 匹配
 */
function statusIs(...codes: number[]): (_server: string, _setCookie: string, _headers: RawHeaders, status: number) => boolean {
  return (_server: string, _setCookie: string, _headers: RawHeaders, status: number) => codes.includes(status);
}

const WAF_DETECTION_RULES: WafDetectionRule[] = [
  // Cloudflare SSL 握手失败（独立处理，最高优先级）
  // 由 scramjetTransport.ts 的 isCloudflareSslHandshakeFailure 单独处理

  // Sucuri WAF
  {
    name: "Sucuri WAF",
    conditions: [
      (server) => server.includes("sucuri"),
      () => false, // headerExists("x-sucuri-id") 简化
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // StackPath WAF
  {
    name: "StackPath WAF",
    conditions: [
      (server) => server.includes("stackpath"),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Sitelock
  {
    name: "Sitelock",
    conditions: [
      (server) => server.includes("sitelock"),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 网站安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Barracuda WAF
  {
    name: "Barracuda WAF",
    conditions: [
      (server) => server.includes("barracuda"),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // ModSecurity
  {
    name: "ModSecurity",
    conditions: [
      (server) => server.includes("mod_security") || server.includes("modsecurity"),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} WAF 防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Radware AppWall
  {
    name: "Radware AppWall",
    conditions: [
      (server) => server.includes("radware"),
      cookieMatches(/radware|appwall/i),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Fortinet FortiWeb
  {
    name: "Fortinet FortiWeb",
    conditions: [
      (server) => server.includes("fortiweb") || server.includes("fortinet"),
      cookieMatches(/fortiwafsid/i),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} WAF 防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Alibaba Cloud WAF
  {
    name: "阿里云 WAF",
    conditions: [
      (server) => server.includes("aliyundomain") || server.includes("waf") && server.includes("ali"),
      cookieMatches(/ali_/),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Tencent Cloud WAF
  {
    name: "腾讯云 WAF",
    conditions: [
      (server) => server.includes("tencent"),
      cookieMatches(/tgw_l7_forward/i),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Google Cloud Armor
  {
    name: "Google Cloud Armor",
    conditions: [
      (server) => server.includes("google-cloud-armor"),
      (_s, _c, h, st) => st === 403 && (readFirstRawHeader(h, "x-guploader-uploadid")?.length || 0) > 0,
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} WAF 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Azure WAF (Microsoft)
  {
    name: "Azure WAF",
    conditions: [
      (server) => server.includes("azure"),
      (_s, _c, h) => (readFirstRawHeader(h, "x-azure-ref")?.length || 0) > 0,
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // SafeLine (Chaitin)
  {
    name: "SafeLine WAF",
    conditions: [
      (server) => server.includes("safeline"),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // Wordfence
  {
    name: "Wordfence",
    conditions: [
      (_s, _c, h) => (readFirstRawHeader(h, "x-wordfence")?.length || 0) > 0,
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // CloudFront WAF (via error body detection)
  {
    name: "AWS CloudFront WAF",
    conditions: [
      (server) => server.includes("cloudfront") || server.includes("amazons3"),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // UAG (Unified Application Gateway)
  {
    name: "UAG WAF",
    conditions: [
      (server) => server.includes("uag") || server.includes("unified"),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 Web 应用网关保护，代理内无法保证继续访问，请直接打开目标站点",
  },

  // 通用 WAF 检测（兜底）
  {
    name: "WAF/CDN",
    conditions: [
      (server) => /^(?:waf|cloudflare|akamai|fastly|cdn|cloudfront|ddos|shield|defender)/i.test(server),
      (server) => /(?:waf|firewall|protection)/i.test(server),
    ],
    kind: "bot_protection",
    message: "目标站点正在使用 {name} 安全防护，代理内访问可能受限",
  },
];

/**
 * 对单个 WAF 检测规则运行所有条件
 */
function evaluateRule(rule: WafDetectionRule, server: string, setCookie: string, headers: RawHeaders, status: number): boolean {
  return rule.conditions.some((condition) => condition(server, setCookie, headers, status));
}

/**
 * 检测 WAF 并返回兼容问题列表
 */
export function detectWafFromHeaders(
  url: string,
  status: number,
  headers: RawHeaders,
): CompatibilityIssue[] {
  const issues: CompatibilityIssue[] = [];
  const server = readFirstRawHeader(headers, "server")?.toLowerCase() || "";
  const setCookie = readFirstRawHeader(headers, "set-cookie")?.toLowerCase() || "";

  for (const rule of WAF_DETECTION_RULES) {
    if (evaluateRule(rule, server, setCookie, headers, status)) {
      issues.push({
        kind: rule.kind,
        message: rule.message.replace("{name}", rule.name),
        url,
        source: "response_headers",
      });
      // 一条匹配后继续检测其他规则（可能有多个 WAF 串联）
    }
  }

  return issues;
}
