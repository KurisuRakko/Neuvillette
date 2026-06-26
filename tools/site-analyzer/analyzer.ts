/**
 * 网站兼容性分析器
 *
 * 下载目标网站的前端 HTML 并分析：
 *   1. WAF/CDN 签名（Server 头、Cookie、响应头模式）
 *   2. CAPTCHA 检测（reCAPTCHA、hCaptcha、Turnstile 等）
 *   3. 框架检测（React、Vue、Angular、Next.js 等）
 *   4. 认证要求（登录墙、SSO 重定向）
 *   5. 资源类型推断（媒体、API、CDN 域名）
 *   6. CSP/嵌入策略（X-Frame-Options、frame-ancestors）
 *
 * 输出：JSON 分析结果，供 Neuvillette 兼容代码优化使用。
 *
 * 用法：
 *   npx tsx tools/site-analyzer/analyzer.ts [--concurrency=5] [--timeout=12000] [--sample=50]
 */

import * as http from "node:http";
import * as https from "node:https";
import * as fs from "node:fs";
import * as path from "node:path";
import { TOP_1000_SITES, extractUniqueDomains, type SiteEntry } from "./top-sites";

// ================================================================
// 类型定义
// ================================================================

export interface AnalyzerOptions {
  /** 并发数 */
  concurrency: number;
  /** 单个请求超时 (ms) */
  timeout: number;
  /** 采样数量（0 = 全部） */
  sample: number;
  /** 输出目录 */
  outputDir: string;
}

export interface RequestResult {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  bodySize: number;
  error?: string;
  timing: {
    connect: number;
    response: number;
    total: number;
  };
}

export interface WafDetection {
  product: string;
  confidence: "high" | "medium" | "low";
  evidence: string[];
}

export interface CaptchaDetection {
  type: string;
  confidence: "high" | "medium" | "low";
  evidence: string[];
}

export interface FrameworkDetection {
  name: string;
  version?: string;
  confidence: "high" | "medium" | "low";
  evidence: string[];
}

export interface AuthDetection {
  type: "login_wall" | "sso_redirect" | "oauth" | "none";
  loginUrl?: string;
  evidence: string[];
}

export interface EmbedPolicyDetection {
  xFrameOptions?: string;
  cspFrameAncestors?: string;
  corsPolicy?: string;
  coep?: string;
  coop?: string;
}

export interface SiteAnalysis {
  site: SiteEntry;
  request: RequestResult | null;
  waf: WafDetection[];
  captcha: CaptchaDetection[];
  frameworks: FrameworkDetection[];
  auth: AuthDetection;
  embedPolicy: EmbedPolicyDetection;
  mediaDomains: string[];
  apiEndpoints: string[];
  cdnProvider: string | null;
  summary: {
    isProxiable: boolean;
    riskLevel: "low" | "medium" | "high" | "critical";
    recommendations: string[];
  };
}

export interface AnalysisReport {
  analyzedAt: string;
  totalSites: number;
  successfulFetches: number;
  failedFetches: number;
  results: SiteAnalysis[];
  aggregateStats: {
    wafDistribution: Record<string, number>;
    captchaDistribution: Record<string, number>;
    frameworkDistribution: Record<string, number>;
    riskLevelDistribution: Record<string, number>;
  };
}

// ================================================================
// HTTP 请求工具
// ================================================================

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DEFAULT_HEADERS: Record<string, string> = {
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8",
  "Accept-Encoding": "identity",
  "User-Agent": BROWSER_UA,
  "Cache-Control": "no-cache",
};

const MAX_BODY_SIZE = 512 * 1024; // 512KB
const MAX_REDIRECTS = 5;

function fetchUrl(
  url: string,
  options: AnalyzerOptions,
  redirectCount = 0
): Promise<RequestResult> {
  const startTime = Date.now();
  let connectTime = 0;
  let responseTime = 0;

  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const client = parsed.protocol === "https:" ? https : http;

      const req = client.request(
        parsed,
        {
          method: "GET",
          timeout: options.timeout,
          headers: { ...DEFAULT_HEADERS },
          // 允许自签名证书（不验证 TLS）
          rejectUnauthorized: false,
        },
        (res) => {
          responseTime = Date.now() - startTime;

          const chunks: Buffer[] = [];
          let bytesRead = 0;

          // 检查重定向
          const location = res.headers.location;
          if (
            location &&
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            redirectCount < MAX_REDIRECTS
          ) {
            try {
              const redirectUrl = new URL(location, url).href;
              res.destroy();
              resolve(fetchUrl(redirectUrl, options, redirectCount + 1));
              return;
            } catch {
              // 无效的重定向 URL，继续读取当前响应
            }
          }

          res.on("data", (chunk: Buffer) => {
            if (bytesRead < MAX_BODY_SIZE) {
              const remaining = MAX_BODY_SIZE - bytesRead;
              chunks.push(chunk.subarray(0, remaining));
              bytesRead += chunk.byteLength;
            }
          });

          res.on("end", () => {
            const totalTime = Date.now() - startTime;
            const headers: Record<string, string> = {};
            for (const [key, value] of Object.entries(res.headers)) {
              headers[key.toLowerCase()] = Array.isArray(value)
                ? value.join(", ")
                : String(value ?? "");
            }

            resolve({
              url,
              finalUrl: url,
              status: res.statusCode || 0,
              headers,
              body: Buffer.concat(chunks).toString("utf8"),
              bodySize: bytesRead,
              timing: {
                connect: connectTime,
                response: responseTime,
                total: totalTime,
              },
            });
          });

          res.on("error", (err) => {
            resolve({
              url,
              finalUrl: url,
              status: 0,
              headers: {},
              body: "",
              bodySize: 0,
              error: `Response error: ${err.message}`,
              timing: {
                connect: connectTime,
                response: responseTime,
                total: Date.now() - startTime,
              },
            });
          });
        }
      );

      req.on("socket", (socket) => {
        socket.on("connect", () => {
          connectTime = Date.now() - startTime;
        });
      });

      req.on("timeout", () => {
        req.destroy(new Error("Request timeout"));
      });

      req.on("error", (err) => {
        resolve({
          url,
          finalUrl: url,
          status: 0,
          headers: {},
          body: "",
          bodySize: 0,
          error: `Request error: ${err.message}`,
          timing: { connect: connectTime, response: 0, total: Date.now() - startTime },
        });
      });

      req.end();
    } catch (err) {
      resolve({
        url,
        finalUrl: url,
        status: 0,
        headers: {},
        body: "",
        bodySize: 0,
        error: `Parse error: ${err instanceof Error ? err.message : String(err)}`,
        timing: { connect: 0, response: 0, total: Date.now() - startTime },
      });
    }
  });
}

// ================================================================
// WAF / CDN 检测
// ================================================================

interface WafSignature {
  product: string;
  /** 头部名: 值模式 */
  headerPatterns?: Record<string, RegExp>;
  /** Cookie 名模式 */
  cookiePatterns?: RegExp[];
  /** HTML body 模式 */
  bodyPatterns?: RegExp[];
  /** Server 头模式 */
  serverPatterns?: RegExp[];
}

const WAF_SIGNATURES: WafSignature[] = [
  // Cloudflare
  {
    product: "Cloudflare",
    serverPatterns: [/cloudflare/i],
    headerPatterns: {
      "cf-ray": /./,
      "cf-cache-status": /./,
      "cf-mitigated": /./,
    },
    cookiePatterns: [/__cf_bm/i, /cf_clearance/i],
    bodyPatterns: [
      /cloudflare[- ]challenge/i,
      /_cf_chl_opt/i,
      /challenges\.cloudflare\.com/i,
    ],
  },
  // Akamai
  {
    product: "Akamai",
    serverPatterns: [/akamai/i, /akamaighost/i],
    headerPatterns: {
      "x-akamai-request-id": /./,
      "x-akamai-transformed": /./,
    },
    cookiePatterns: [/ak_bmsc/i],
    bodyPatterns: [/akamai\.com/i, /akamaized\.net/i],
  },
  // Imperva/Incapsula
  {
    product: "Imperva/Incapsula",
    serverPatterns: [/incapsula/i],
    headerPatterns: { "x-iinfo": /./, "x-cdn": /incap/i },
    cookiePatterns: [/visid_incap_/i, /incap_ses_/i, /nlbi_/i, /reese84/i],
    bodyPatterns: [/incapsula/i, /_Incapsula_Resource/i],
  },
  // DataDome
  {
    product: "DataDome",
    serverPatterns: [/datadome/i],
    headerPatterns: { "x-datadome": /./ },
    cookiePatterns: [/datadome/i],
    bodyPatterns: [/datadome/i, /ddos-guard/i],
  },
  // PerimeterX / HUMAN
  {
    product: "PerimeterX/HUMAN",
    serverPatterns: [/perimeterx/i, /human/i],
    headerPatterns: { "x-px": /./ },
    cookiePatterns: [/_px\d?=/i, /pxcts=/i],
    bodyPatterns: [/_pxCaptcha/i, /perimeterx\.com/i],
  },
  // F5 / Shape Security
  {
    product: "F5/Shape Security",
    serverPatterns: [/shape/i, /big-ip/i, /f5/i],
    headerPatterns: { "x-shape-cache": /./, "x-f5-request-id": /./ },
    cookiePatterns: [/bm_sz/i, /f5_cspm/i],
    bodyPatterns: [/shape security/i, /f5\.com/i],
  },
  // Sucuri
  {
    product: "Sucuri",
    serverPatterns: [/sucuri/i, /cloudproxy/i],
    headerPatterns: { "x-sucuri-id": /./, "x-sucuri-cache": /./ },
    cookiePatterns: [/sucuri_cloudproxy/i],
    bodyPatterns: [/sucuri\.net/i, /cloudproxy\.sucuri\.net/i],
  },
  // AWS CloudFront
  {
    product: "AWS CloudFront",
    serverPatterns: [/cloudfront/i],
    headerPatterns: { "x-amz-cf-id": /./, "x-amz-cf-pop": /./ },
    cookiePatterns: [],
    bodyPatterns: [],
  },
  // AWS WAF
  {
    product: "AWS WAF",
    headerPatterns: { "x-amzn-requestid": /./ },
    cookiePatterns: [/aws-waf/i],
    bodyPatterns: [/aws\.amazon\.com\/waf/i],
  },
  // Fastly
  {
    product: "Fastly",
    serverPatterns: [/fastly/i],
    headerPatterns: { "x-served-by": /fastly/i, "x-fastly-request-id": /./ },
    cookiePatterns: [],
    bodyPatterns: [],
  },
  // Barracuda
  {
    product: "Barracuda",
    serverPatterns: [/barracuda/i],
    headerPatterns: { "x-barracuda": /./ },
    cookiePatterns: [/barracuda/i, /barra_counter_session/i],
    bodyPatterns: [/barracuda\.com/i],
  },
  // Google Cloud Armor
  {
    product: "Google Cloud Armor",
    headerPatterns: { "x-cloud-armor": /./ },
    serverPatterns: [/google.*cloud.?armor/i],
    bodyPatterns: [/cloud\.google\.com\/armor/i],
  },
  // Azure WAF / Azure Front Door
  {
    product: "Azure WAF",
    headerPatterns: {
      "x-azure-ref": /./,
      "x-azure-fdid": /./,
      "x-ms-request-id": /./,
    },
    serverPatterns: [/azure/i, /microsoft-iis/i],
    bodyPatterns: [/azure\.com\/frontdoor/i],
  },
  // Radware
  {
    product: "Radware",
    serverPatterns: [/radware/i],
    headerPatterns: { "x-radware-request-id": /./ },
    cookiePatterns: [/radware_/i],
    bodyPatterns: [],
  },
  // Fortinet FortiWeb
  {
    product: "Fortinet FortiWeb",
    serverPatterns: [/fortinet/i, /fortiweb/i],
    headerPatterns: { "x-fortinet": /./ },
    cookiePatterns: [/FORTIWAFSID=/i],
    bodyPatterns: [/fortinet\.com/i],
  },
  // Citrix NetScaler
  {
    product: "Citrix NetScaler",
    serverPatterns: [/citrix/i, /netscaler/i],
    headerPatterns: { "x-citrix-via": /./ },
    cookiePatterns: [/ns_af=/i, /NSC_/i],
    bodyPatterns: [],
  },
  // Distil Networks
  {
    product: "Distil Networks",
    headerPatterns: { "x-distil-cs": /./, "x-distil": /./ },
    cookiePatterns: [/distil/i],
    bodyPatterns: [/distil networks/i],
  },
  // ShieldSquare
  {
    product: "ShieldSquare",
    headerPatterns: { "x-shieldsquare": /./ },
    cookiePatterns: [/_ss_/i],
    serverPatterns: [/shieldsquare/i],
    bodyPatterns: [],
  },
  // Kasada
  {
    product: "Kasada",
    headerPatterns: { "x-kasada": /./ },
    cookiePatterns: [/__kdt=/i, /kasada/i],
    serverPatterns: [/kasada/i],
    bodyPatterns: [/kasada\.io/i],
  },
  // Netacea
  {
    product: "Netacea",
    headerPatterns: { "x-netacea": /./ },
    cookiePatterns: [/_netacea/i],
    serverPatterns: [/netacea/i],
    bodyPatterns: [],
  },
  // StackPath
  {
    product: "StackPath",
    headerPatterns: { "x-stackpath": /./ },
    serverPatterns: [/stackpath/i],
    bodyPatterns: [/stackpath\.com/i],
  },
  // Alibaba Cloud WAF
  {
    product: "Alibaba Cloud WAF",
    headerPatterns: {
      "eagleeye-traceid": /./,
      "ali-cdn-real-ip": /./,
    },
    serverPatterns: [/alibaba.*waf/i, /aliyun/i],
    bodyPatterns: [/alibaba.*cloud.*waf/i],
  },
  // Tencent Cloud WAF
  {
    product: "Tencent Cloud WAF",
    headerPatterns: { "x-nws-log-uuid": /./, "x-tencent": /./ },
    serverPatterns: [/tencent.*waf/i],
    bodyPatterns: [/tencent.*cloud.*waf/i],
  },
  // Varnish
  {
    product: "Varnish",
    serverPatterns: [/varnish/i],
    headerPatterns: { "x-varnish": /./, "via": /varnish/i },
    bodyPatterns: [],
  },
  // Nginx
  {
    product: "nginx",
    serverPatterns: [/nginx/i],
    bodyPatterns: [],
  },
  // Apache
  {
    product: "Apache",
    serverPatterns: [/apache/i],
    bodyPatterns: [],
  },
  // LiteSpeed
  {
    product: "LiteSpeed",
    serverPatterns: [/litespeed/i],
    headerPatterns: { "x-litespeed-cache": /./ },
    bodyPatterns: [],
  },
  // OpenResty
  {
    product: "OpenResty",
    serverPatterns: [/openresty/i],
    bodyPatterns: [],
  },
  // Caddy
  {
    product: "Caddy",
    serverPatterns: [/caddy/i],
    bodyPatterns: [],
  },
  // BunnyCDN
  {
    product: "BunnyCDN",
    serverPatterns: [/bunnycdn/i],
    headerPatterns: { "cdn-pullzone": /./, "cdn-requestid": /./ },
    bodyPatterns: [],
  },
  // KeyCDN
  {
    product: "KeyCDN",
    serverPatterns: [/keycdn/i],
    headerPatterns: { "x-cache": /keycdn/i },
    bodyPatterns: [],
  },
  // Gcore
  {
    product: "Gcore",
    serverPatterns: [/gcore/i],
    headerPatterns: { "x-cdn": /gcore/i },
    bodyPatterns: [],
  },
];

function detectWaf(result: RequestResult): WafDetection[] {
  const detections: WafDetection[] = [];
  const server = result.headers.server || "";
  const allCookies = result.headers["set-cookie"] || "";
  const body = result.body || "";

  for (const sig of WAF_SIGNATURES) {
    const evidence: string[] = [];

    // 检查 Server 头
    if (sig.serverPatterns) {
      for (const pattern of sig.serverPatterns) {
        if (pattern.test(server)) {
          evidence.push(`Server: ${server} matches ${pattern}`);
        }
      }
    }

    // 检查其他响应头
    if (sig.headerPatterns) {
      for (const [headerName, pattern] of Object.entries(sig.headerPatterns)) {
        const value = result.headers[headerName.toLowerCase()] || "";
        if (pattern.test(value)) {
          evidence.push(`Header ${headerName}: ${value.substring(0, 80)}`);
        }
      }
    }

    // 检查 Cookie
    if (sig.cookiePatterns) {
      for (const pattern of sig.cookiePatterns) {
        if (pattern.test(allCookies)) {
          const match = allCookies.match(new RegExp(`[^;]*${pattern.source}[^;]*`, "i"));
          evidence.push(`Cookie: ${match?.[0]?.trim().substring(0, 80) || "matched"}`);
        }
      }
    }

    // 检查 Body
    if (sig.bodyPatterns) {
      for (const pattern of sig.bodyPatterns) {
        if (pattern.test(body)) {
          evidence.push(`Body matches ${pattern}`);
        }
      }
    }

    if (evidence.length > 0) {
      let confidence: "high" | "medium" | "low" = "low";
      if (evidence.length >= 3) confidence = "high";
      else if (evidence.length >= 2) confidence = "medium";

      detections.push({
        product: sig.product,
        confidence,
        evidence,
      });
    }
  }

  return detections;
}

// ================================================================
// CAPTCHA 检测
// ================================================================

interface CaptchaSignature {
  type: string;
  htmlPatterns: RegExp[];
  scriptPatterns: RegExp[];
  headerPatterns?: Record<string, RegExp>;
}

const CAPTCHA_SIGNATURES: CaptchaSignature[] = [
  {
    type: "reCAPTCHA",
    htmlPatterns: [
      /g-recaptcha/i,
      /data-sitekey/i,
      /recaptcha\/api\.js/i,
      /recaptcha\.net/i,
      /google\.com\/recaptcha/i,
    ],
    scriptPatterns: [
      /recaptcha\/api\.js/i,
      /grecaptcha/i,
      /www\.google\.com\/recaptcha/i,
    ],
  },
  {
    type: "hCaptcha",
    htmlPatterns: [
      /h-captcha/i,
      /hcaptcha\.com/i,
      /hcaptcha\/1\/api\.js/i,
    ],
    scriptPatterns: [
      /hcaptcha\.com\/1\/api\.js/i,
      /hcaptcha/i,
    ],
  },
  {
    type: "Cloudflare Turnstile",
    htmlPatterns: [
      /cf-turnstile/i,
      /challenges\.cloudflare\.com\/turnstile/i,
    ],
    scriptPatterns: [
      /challenges\.cloudflare\.com\/turnstile/i,
    ],
    headerPatterns: {
      "cf-mitigated": /turnstile/i,
    },
  },
  {
    type: "Arkose Labs / FunCaptcha",
    htmlPatterns: [
      /funcaptcha/i,
      /arkoselabs\.com/i,
      /arkose/i,
    ],
    scriptPatterns: [
      /funcaptcha\.com/i,
      /arkoselabs\.com/i,
    ],
  },
  {
    type: "GeeTest",
    htmlPatterns: [
      /geetest/i,
      /gee-test/i,
    ],
    scriptPatterns: [
      /geetest\.com/i,
      /gt\.js/i,
    ],
  },
  {
    type: "Kasada",
    htmlPatterns: [
      /kasada/i,
      /__kdt/i,
    ],
    scriptPatterns: [
      /kasada\.io/i,
      /__kasada/i,
    ],
  },
  {
    type: "Generic CAPTCHA",
    htmlPatterns: [
      /captcha/i,
      /verify.*human/i,
      /prove.*you.*human/i,
      /not.*robot/i,
      /challenge/i,
      /are you a (?:human|robot)/i,
    ],
    scriptPatterns: [
      /captcha/i,
      /challenge/i,
    ],
  },
];

function detectCaptcha(result: RequestResult): CaptchaDetection[] {
  const detections: CaptchaDetection[] = [];
  const body = result.body || "";
  const headers = result.headers;

  for (const sig of CAPTCHA_SIGNATURES) {
    const evidence: string[] = [];

    // 检查 HTML 模式
    for (const pattern of sig.htmlPatterns) {
      if (pattern.test(body)) {
        evidence.push(`HTML matches ${pattern}`);
      }
    }

    // 检查 script src 模式
    const scriptMatches = body.match(/<script[^>]+src=["']([^"']+)["']/gi) || [];
    for (const scriptMatch of scriptMatches) {
      const src = scriptMatch.match(/src=["']([^"']+)["']/i)?.[1] || "";
      for (const pattern of sig.scriptPatterns) {
        if (pattern.test(src)) {
          evidence.push(`Script src: ${src.substring(0, 80)}`);
        }
      }
    }

    // 检查响应头
    if (sig.headerPatterns) {
      for (const [headerName, pattern] of Object.entries(sig.headerPatterns)) {
        const value = headers[headerName.toLowerCase()] || "";
        if (pattern.test(value)) {
          evidence.push(`Header ${headerName}: ${value.substring(0, 80)}`);
        }
      }
    }

    if (evidence.length > 0) {
      let confidence: "high" | "medium" | "low" = "low";
      if (evidence.length >= 3) confidence = "high";
      else if (evidence.length >= 2) confidence = "medium";

      detections.push({
        type: sig.type,
        confidence,
        evidence,
      });
    }
  }

  return detections;
}

// ================================================================
// 框架检测
// ================================================================

interface FrameworkSignature {
  name: string;
  patterns: { selector: RegExp; extractVersion?: (match: RegExpExecArray) => string }[];
}

const FRAMEWORK_SIGNATURES: FrameworkSignature[] = [
  {
    name: "React",
    patterns: [
      { selector: /react(?:\.production|\.development)?(?:\.min)?\.js/i },
      { selector: /\/react\/(\d+\.\d+\.\d+)\//i, extractVersion: (m) => m[1] },
      { selector: /data-reactroot/i },
      { selector: /data-reactid/i },
    ],
  },
  {
    name: "Next.js",
    patterns: [
      { selector: /\/_next\/static\//i },
      { selector: /__NEXT_DATA__/i },
      { selector: /next\/router/i },
    ],
  },
  {
    name: "Vue.js",
    patterns: [
      { selector: /vue(?:\.runtime)?(?:\.prod)?(?:\.min)?\.js/i },
      { selector: /\/vue@(\d+\.\d+\.\d+)\//i, extractVersion: (m) => m[1] },
      { selector: /data-v-[a-f0-9]{8}/i },
      { selector: /__vue__/i },
    ],
  },
  {
    name: "Nuxt.js",
    patterns: [
      { selector: /\/_nuxt\//i },
      { selector: /__NUXT__/i },
    ],
  },
  {
    name: "Angular",
    patterns: [
      { selector: /angular(?:\.min)?\.js/i },
      { selector: /ng-version=["']([^"']+)["']/i, extractVersion: (m) => m[1] },
      { selector: /ng-app/i },
      { selector: /_nghost/i },
    ],
  },
  {
    name: "Svelte",
    patterns: [
      { selector: /svelte\.js/i },
      { selector: /sveltekit/i },
      { selector: /class="svelte-[a-z0-9]+"/i },
    ],
  },
  {
    name: "Gatsby",
    patterns: [
      { selector: /\/page-data\//i },
      { selector: /gatsby/i },
      { selector: /___gatsby/i },
    ],
  },
  {
    name: "Remix",
    patterns: [
      { selector: /remix\.run/i },
    ],
  },
  {
    name: "jQuery",
    patterns: [
      { selector: /jquery[.\-\d]*\.(?:min\.)?js/i },
      { selector: /\/jquery@(\d+\.\d+\.\d+)\//i, extractVersion: (m) => m[1] },
    ],
  },
  {
    name: "Bootstrap",
    patterns: [
      { selector: /bootstrap(?:\.min)?\.(?:js|css)/i },
      { selector: /\/bootstrap@(\d+\.\d+\.\d+)\//i, extractVersion: (m) => m[1] },
    ],
  },
  {
    name: "Tailwind CSS",
    patterns: [
      { selector: /tailwindcss/i },
      { selector: /tailwind\.config/i },
    ],
  },
  {
    name: "WordPress",
    patterns: [
      { selector: /\/wp-content\//i },
      { selector: /\/wp-includes\//i },
      { selector: /wp-json/i },
      { selector: /wordpress/i },
    ],
  },
  {
    name: "Drupal",
    patterns: [
      { selector: /drupal\.js/i },
      { selector: /\/sites\/default\/files\//i },
      { selector: /drupal\.org/i },
    ],
  },
  {
    name: "Laravel",
    patterns: [
      { selector: /laravel/i },
      { selector: /livewire/i },
    ],
  },
  {
    name: "Django",
    patterns: [
      { selector: /csrftoken/i },
      { selector: /djangoproject/i },
    ],
  },
  {
    name: "Ruby on Rails",
    patterns: [
      { selector: /rails-ujs/i },
      { selector: /actioncable/i },
      { selector: /turbolinks/i },
      { selector: /stimulus/i },
    ],
  },
  {
    name: "Alpine.js",
    patterns: [
      { selector: /alpine(?:\.min)?\.js/i },
      { selector: /x-data/i },
    ],
  },
  {
    name: "HTMX",
    patterns: [
      { selector: /htmx(?:\.min)?\.js/i },
      { selector: /hx-get/i },
      { selector: /hx-post/i },
    ],
  },
  {
    name: "Astro",
    patterns: [
      { selector: /astro(?:\.min)?\.js/i },
      { selector: /data-astro-/i },
    ],
  },
  {
    name: "Lit",
    patterns: [
      { selector: /lit(?:\.min)?\.js/i },
      { selector: /lit-element/i },
    ],
  },
];

function detectFrameworks(result: RequestResult): FrameworkDetection[] {
  const detections: FrameworkDetection[] = [];
  const body = result.body || "";

  for (const sig of FRAMEWORK_SIGNATURES) {
    const evidence: string[] = [];
    let version: string | undefined;

    for (const { selector, extractVersion } of sig.patterns) {
      const match = selector.exec(body);
      if (match) {
        evidence.push(`Pattern matched: ${match[0].substring(0, 80)}`);
        if (!version && extractVersion) {
          version = extractVersion(match);
        }
      }
    }

    if (evidence.length > 0) {
      detections.push({
        name: sig.name,
        version,
        confidence: evidence.length >= 3 ? "high" : evidence.length >= 2 ? "medium" : "low",
        evidence,
      });
    }
  }

  return detections;
}

// ================================================================
// 认证检测
// ================================================================

function detectAuth(result: RequestResult): AuthDetection {
  const body = result.body || "";
  const status = result.status;
  const headers = result.headers;

  const evidence: string[] = [];

  // 401/403 状态码 -> 明确需要认证
  if (status === 401) {
    evidence.push("HTTP 401 Unauthorized");
    const wwwAuth = headers["www-authenticate"] || "";
    if (wwwAuth) {
      evidence.push(`WWW-Authenticate: ${wwwAuth}`);
    }
    return { type: "login_wall", evidence };
  }

  if (status === 403) {
    evidence.push("HTTP 403 Forbidden");
    return { type: "login_wall", evidence };
  }

  // SSO 重定向检测
  const location = headers.location || "";
  if (location) {
    const ssoPatterns = [
      /login\.microsoftonline\.com/i,
      /accounts\.google\.com\/signin/i,
      /appleid\.apple\.com/i,
      /auth\.openai\.com/i,
      /id\.facebook\.com/i,
      /login\.live\.com/i,
      /oauth/i,
      /saml/i,
      /openid/i,
    ];

    for (const pattern of ssoPatterns) {
      if (pattern.test(location)) {
        evidence.push(`SSO redirect to: ${location.substring(0, 80)}`);
        return {
          type: "sso_redirect",
          loginUrl: location,
          evidence,
        };
      }
    }
  }

  // 登录墙 HTML 检测
  const loginSelectors = [
    /name=["']password["']/i,
    /type=["']password["']/i,
    /sign[- ]?in/i,
    /log[- ]?in/i,
    /login/i,
    /\/login["'\s>]/i,
    /\/signin["'\s>]/i,
    /\/signup["'\s>]/i,
    /\/register["'\s>]/i,
  ];

  let loginSelectorMatches = 0;
  for (const pattern of loginSelectors) {
    if (pattern.test(body)) {
      loginSelectorMatches++;
    }
  }

  // 大量登录相关元素 -> 登录墙
  if (loginSelectorMatches >= 4) {
    evidence.push(`${loginSelectorMatches} login-related patterns found in HTML`);
    return { type: "login_wall", evidence };
  }

  if (loginSelectorMatches > 0) {
    evidence.push(`${loginSelectorMatches} login-related patterns found`);
    return { type: "login_wall", evidence };
  }

  return { type: "none", evidence };
}

// ================================================================
// 嵌入策略检测
// ================================================================

function detectEmbedPolicy(result: RequestResult): EmbedPolicyDetection {
  const headers = result.headers;
  const body = result.body || "";

  const xFrameOptions = headers["x-frame-options"] || undefined;
  const csp = headers["content-security-policy"] || "";
  const corsPolicy = headers["access-control-allow-origin"] || undefined;
  const coep = headers["cross-origin-embedder-policy"] || undefined;
  const coop = headers["cross-origin-opener-policy"] || undefined;

  // 从 CSP 中提取 frame-ancestors
  let cspFrameAncestors: string | undefined;
  const frameAncestorsMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
  if (frameAncestorsMatch) {
    cspFrameAncestors = frameAncestorsMatch[1].trim();
  }

  // 也从 HTML meta 标签检测
  if (!cspFrameAncestors) {
    const metaCspMatch = body.match(
      /<meta\s+http-equiv=["']Content-Security-Policy["']\s+content=["']([^"']+)["']/i
    );
    if (metaCspMatch) {
      const faMatch = metaCspMatch[1].match(/frame-ancestors\s+([^;]+)/i);
      if (faMatch) cspFrameAncestors = faMatch[1].trim();
    }
  }

  return {
    xFrameOptions,
    cspFrameAncestors,
    corsPolicy,
    coep,
    coop,
  };
}

// ================================================================
// 媒体域名和 API 端点提取
// ================================================================

function extractMediaDomains(result: RequestResult): string[] {
  const body = result.body || "";
  const domains = new Set<string>();

  // 从 script/link/img/video/audio 标签提取域名
  const urlPattern = /(?:src|href|data-src|data-url)=["'](https?:\/\/([^/"']+))["']/gi;
  let match: RegExpExecArray | null;
  while ((match = urlPattern.exec(body)) !== null) {
    const hostname = match[2].toLowerCase();
    // 检测 CDN/媒体域名
    if (
      /(?:cdn|static|media|video|audio|stream|img|image|asset|content|storage|upload)\./i.test(
        hostname
      ) ||
      /\.(?:cloudfront\.net|fastly\.net|akamaihd\.net|cloudflare\.net|cdn|edgekey\.net)$/i.test(
        hostname
      )
    ) {
      domains.add(hostname);
    }
  }

  return Array.from(domains).slice(0, 10);
}

function extractApiEndpoints(result: RequestResult): string[] {
  const body = result.body || "";
  const endpoints = new Set<string>();

  // 从 script 和 fetch 调用中提取 API 路径
  const apiPatterns = [
    /["']\/api\/v?\d?\/[^"'\s]+["']/gi,
    /["']\/graphql["']/gi,
    /["']\/rest\/[^"'\s]+["']/gi,
    /["']\/v\d\/[^"'\s]+["']/gi,
    /fetch\(["']([^"']+)["']\)/gi,
  ];

  for (const pattern of apiPatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(body)) !== null) {
      const endpoint = match[1] || match[0];
      endpoints.add(endpoint.replace(/["']/g, "").substring(0, 100));
    }
  }

  return Array.from(endpoints).slice(0, 10);
}

function detectCdnProvider(result: RequestResult): string | null {
  const server = (result.headers.server || "").toLowerCase();
  const allHeaders = Object.entries(result.headers)
    .map(([k, v]) => `${k}:${v}`)
    .join(" ")
    .toLowerCase();

  if (/cloudflare|cf-ray|cf-cache/i.test(allHeaders)) return "Cloudflare";
  if (/cloudfront|x-amz-cf/i.test(allHeaders)) return "AWS CloudFront";
  if (/fastly|x-fastly/i.test(allHeaders)) return "Fastly";
  if (/akamai|akamaighost/i.test(allHeaders)) return "Akamai";
  if (/keycdn|kxcdn/i.test(allHeaders)) return "KeyCDN";
  if (/bunnycdn|b-cdn/i.test(allHeaders)) return "BunnyCDN";
  if (/stackpath/i.test(allHeaders)) return "StackPath";
  if (/gcore/i.test(allHeaders)) return "Gcore";
  if (/cdn77/i.test(allHeaders)) return "CDN77";
  if (/cachefly/i.test(allHeaders)) return "CacheFly";
  if (/varnish|x-varnish/i.test(allHeaders)) return "Varnish";
  if (/sucuri|cloudproxy/i.test(allHeaders)) return "Sucuri";

  return null;
}

// ================================================================
// 主分析函数
// ================================================================

function analyzeSite(site: SiteEntry, result: RequestResult | null): SiteAnalysis {
  if (!result || result.error) {
    return {
      site,
      request: result,
      waf: [],
      captcha: [],
      frameworks: [],
      auth: { type: "none", evidence: [] },
      embedPolicy: {},
      mediaDomains: [],
      apiEndpoints: [],
      cdnProvider: null,
      summary: {
        isProxiable: false,
        riskLevel: "high",
        recommendations: ["无法获取目标站点响应，可能是网络问题或 DNS 解析失败"],
      },
    };
  }

  const waf = detectWaf(result);
  const captcha = detectCaptcha(result);
  const frameworks = detectFrameworks(result);
  const auth = detectAuth(result);
  const embedPolicy = detectEmbedPolicy(result);
  const mediaDomains = extractMediaDomains(result);
  const apiEndpoints = extractApiEndpoints(result);
  const cdnProvider = detectCdnProvider(result);

  // 综合风险评估
  const hasWaf = waf.filter((w) => w.confidence !== "low").length > 0;
  const hasCaptcha = captcha.filter((c) => c.confidence !== "low").length > 0;
  const hasLoginWall = auth.type === "login_wall" || auth.type === "sso_redirect";
  const hasFrameBlock =
    embedPolicy.xFrameOptions?.toLowerCase() === "deny" ||
    embedPolicy.cspFrameAncestors === "'none'" ||
    embedPolicy.cspFrameAncestors === "'self'";

  let riskLevel: SiteAnalysis["summary"]["riskLevel"] = "low";
  const recommendations: string[] = [];

  if (hasWaf && hasCaptcha) {
    riskLevel = "critical";
    recommendations.push("目标站点同时部署 WAF 和人机验证，代理内几乎无法使用");
  } else if (hasWaf) {
    riskLevel = "high";
    recommendations.push("目标站点使用 WAF 防护，代理可能被拦截");
  } else if (hasCaptcha) {
    riskLevel = "high";
    recommendations.push("目标站点包含人机验证，代理内无法完成验证");
  } else if (hasLoginWall) {
    riskLevel = "medium";
    recommendations.push("目标站点需要登录，代理内可尝试登录后浏览");
  }

  if (hasFrameBlock) {
    if (riskLevel === "low") riskLevel = "medium";
    recommendations.push("目标站点禁止 iframe 嵌入，代理传输层会自动剥离这些限制");
  }

  if (result.status >= 500) {
    if (riskLevel === "low") riskLevel = "medium";
    recommendations.push("目标站点返回服务器错误，可能临时不可用");
  }

  if (result.status === 429) {
    riskLevel = "high";
    recommendations.push("目标站点正在限流，代理出口 IP 可能被速率限制");
  }

  const isProxiable = riskLevel !== "critical";

  return {
    site,
    request: result,
    waf,
    captcha,
    frameworks,
    auth,
    embedPolicy,
    mediaDomains,
    apiEndpoints,
    cdnProvider,
    summary: {
      isProxiable,
      riskLevel,
      recommendations: recommendations.length > 0
        ? recommendations
        : ["未检测到明显兼容性问题，代理应可正常访问"],
    },
  };
}

// ================================================================
// 聚合统计
// ================================================================

function computeAggregateStats(results: SiteAnalysis[]): AnalysisReport["aggregateStats"] {
  const wafDistribution: Record<string, number> = {};
  const captchaDistribution: Record<string, number> = {};
  const frameworkDistribution: Record<string, number> = {};
  const riskLevelDistribution: Record<string, number> = {};

  for (const result of results) {
    for (const waf of result.waf) {
      wafDistribution[waf.product] = (wafDistribution[waf.product] || 0) + 1;
    }
    for (const captcha of result.captcha) {
      captchaDistribution[captcha.type] = (captchaDistribution[captcha.type] || 0) + 1;
    }
    for (const fw of result.frameworks) {
      frameworkDistribution[fw.name] = (frameworkDistribution[fw.name] || 0) + 1;
    }
    riskLevelDistribution[result.summary.riskLevel] =
      (riskLevelDistribution[result.summary.riskLevel] || 0) + 1;
  }

  return {
    wafDistribution,
    captchaDistribution,
    frameworkDistribution,
    riskLevelDistribution,
  };
}

// ================================================================
// 并发控制
// ================================================================

async function analyzeAllSites(options: AnalyzerOptions): Promise<AnalysisReport> {
  const domains = extractUniqueDomains(TOP_1000_SITES);
  const sites = TOP_1000_SITES;

  // 采样
  const sampleSites = options.sample > 0 ? sites.slice(0, options.sample) : sites;
  const uniqueSampleDomains = new Set(
    sampleSites.map((s) => s.domain.split("/")[0].toLowerCase())
  );

  console.log(`Analyzing ${uniqueSampleDomains.size} unique domains from ${sampleSites.length} site entries...`);
  console.log(`Concurrency: ${options.concurrency}, Timeout: ${options.timeout}ms\n`);

  // 需要下载的 URL
  const urlsToFetch = Array.from(uniqueSampleDomains).map((domain) => ({
    domain,
    url: `https://${domain}/`,
  }));

  // 进度跟踪
  let completed = 0;
  const total = urlsToFetch.length;

  // 并发控制
  const results: Map<string, RequestResult> = new Map();
  const queue = [...urlsToFetch];

  async function worker() {
    while (queue.length > 0) {
      const entry = queue.shift()!;
      const result = await fetchUrl(entry.url, options);
      results.set(entry.domain, result);
      completed++;
      const progress = Math.round((completed / total) * 100);
      const status = result.error ? "FAIL" : `HTTP ${result.status}`;
      console.log(`[${progress}%] ${completed}/${total} ${entry.domain} → ${status} (${result.timing.total}ms)`);
    }
  }

  // 启动并发 worker
  const workers = Array.from({ length: options.concurrency }, () => worker());
  await Promise.all(workers);

  // 分析每个站点
  console.log("\nAnalyzing fetched data...");
  const analyses: SiteAnalysis[] = [];

  for (const site of sampleSites) {
    const domain = site.domain.split("/")[0].toLowerCase();
    const result = results.get(domain) || null;
    const analysis = analyzeSite(site, result);
    analyses.push(analysis);
  }

  const successfulFetches = Array.from(results.values()).filter((r) => !r.error).length;
  const failedFetches = Array.from(results.values()).filter((r) => r.error).length;

  const report: AnalysisReport = {
    analyzedAt: new Date().toISOString(),
    totalSites: sampleSites.length,
    successfulFetches,
    failedFetches,
    results: analyses,
    aggregateStats: computeAggregateStats(analyses),
  };

  return report;
}

// ================================================================
// 输出
// ================================================================

function generateRecommendations(report: AnalysisReport): string[] {
  const recommendations: string[] = [];
  const stats = report.aggregateStats;

  // WAF 覆盖建议
  const topWafs = Object.entries(stats.wafDistribution)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 10);
  if (topWafs.length > 0) {
    recommendations.push("\n## WAF/CDN 分布 (Top 10)");
    for (const [name, count] of topWafs) {
      recommendations.push(`  - ${name}: ${count} 个站点`);
    }
  }

  // CAPTCHA 覆盖建议
  const topCaptchas = Object.entries(stats.captchaDistribution)
    .sort(([, a], [, b]) => b - a);
  if (topCaptchas.length > 0) {
    recommendations.push("\n## CAPTCHA 类型分布");
    for (const [name, count] of topCaptchas) {
      recommendations.push(`  - ${name}: ${count} 个站点`);
    }
  }

  // 框架分布
  const topFrameworks = Object.entries(stats.frameworkDistribution)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 15);
  if (topFrameworks.length > 0) {
    recommendations.push("\n## 前端框架分布 (Top 15)");
    for (const [name, count] of topFrameworks) {
      recommendations.push(`  - ${name}: ${count} 个站点`);
    }
  }

  // 风险分布
  recommendations.push("\n## 风险级别分布");
  for (const [level, count] of Object.entries(stats.riskLevelDistribution)) {
    recommendations.push(`  - ${level}: ${count} 个站点`);
  }

  // 具体建议
  recommendations.push("\n## 兼容性优化建议");

  const highRiskSites = report.results.filter(
    (r) => r.summary.riskLevel === "high" || r.summary.riskLevel === "critical"
  );

  if (highRiskSites.length > 0) {
    recommendations.push(`\n### 高风险站点 (${highRiskSites.length} 个)`);
    for (const site of highRiskSites.slice(0, 20)) {
      const wafs = site.waf.map((w) => w.product).join(", ") || "none";
      const captchas = site.captcha.map((c) => c.type).join(", ") || "none";
      recommendations.push(
        `  - ${site.site.domain}: risk=${site.summary.riskLevel}, waf=[${wafs}], captcha=[${captchas}]`
      );
    }
    if (highRiskSites.length > 20) {
      recommendations.push(`  ... and ${highRiskSites.length - 20} more`);
    }
  }

  // 新发现的需要添加 profile 的站点
  const existingProfileHosts = new Set([
    "google.com", "youtube.com", "facebook.com", "instagram.com", "x.com",
    "twitter.com", "wikipedia.org", "reddit.com", "yahoo.com", "amazon.com",
    "tiktok.com", "netflix.com", "linkedin.com", "bing.com", "microsoft.com",
    "duckduckgo.com", "twitch.tv", "pinterest.com", "whatsapp.com", "github.com",
    "spotify.com", "ebay.com", "apple.com", "quora.com", "stackoverflow.com",
    "discord.com", "telegram.org", "paypal.com", "bbc.com", "cnn.com",
    "nytimes.com", "vimeo.com", "medium.com", "walmart.com", "etsy.com",
    "target.com", "dropbox.com", "notion.so", "figma.com", "canva.com",
    "slack.com", "zoom.us", "shopify.com", "dailymotion.com", "soundcloud.com",
    "bloomberg.com", "theguardian.com", "reuters.com", "bilibili.com", "baidu.com",
    "naver.com", "yandex.com", "outlook.live.com", "office.com", "icloud.com",
    "steampowered.com", "chatgpt.com", "openai.com", "claude.ai",
    "tripadvisor.com", "indeed.com",
  ]);

  const newSites = report.results.filter(
    (r) =>
      r.request &&
      !r.request.error &&
      (r.summary.riskLevel === "high" || r.summary.riskLevel === "critical") &&
      !existingProfileHosts.has(r.site.domain.split("/")[0].toLowerCase())
  );

  if (newSites.length > 0) {
    recommendations.push(`\n### 建议新增站点 Profile (${newSites.length} 个)`);
    for (const site of newSites.slice(0, 30)) {
      const wafs = site.waf.map((w) => w.product).join(", ");
      const fws = site.frameworks.map((f) => f.name).join(", ");
      const cdn = site.cdnProvider || "unknown";
      recommendations.push(
        `  - ${site.site.domain} (${site.site.category}): waf=[${wafs}], cdn=[${cdn}], fw=[${fws}]`
      );
    }
  }

  return recommendations;
}

// ================================================================
// CLI 入口
// ================================================================

async function main() {
  const args = process.argv.slice(2);
  const __filename = import.meta.url.startsWith("file://")
    ? new URL(import.meta.url).pathname
    : import.meta.url;
  const __dirname = path.dirname(__filename);

  const options: AnalyzerOptions = {
    concurrency: parseInt(argValue(args, "--concurrency", "-c") || "5", 10),
    timeout: parseInt(argValue(args, "--timeout", "-t") || "15000", 10),
    sample: parseInt(argValue(args, "--sample", "-s") || "0", 10),
    outputDir: argValue(args, "--output", "-o") || path.join(__dirname, "output"),
  };

  console.log("=== Neuvillette Site Compatibility Analyzer ===\n");

  const report = await analyzeAllSites(options);

  // 确保输出目录存在
  if (!fs.existsSync(options.outputDir)) {
    fs.mkdirSync(options.outputDir, { recursive: true });
  }

  // 写完整 JSON 报告
  const reportPath = path.join(options.outputDir, "compatibility-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\nFull report saved to: ${reportPath}`);

  // 写摘要报告
  const summaryPath = path.join(options.outputDir, "compatibility-summary.md");
  const recommendations = generateRecommendations(report);
  const summaryContent = [
    `# Neuvillette 网站兼容性分析报告`,
    `\n分析时间: ${report.analyzedAt}`,
    `分析站点: ${report.totalSites}`,
    `成功获取: ${report.successfulFetches}`,
    `获取失败: ${report.failedFetches}`,
    ...recommendations,
  ].join("\n");

  fs.writeFileSync(summaryPath, summaryContent);
  console.log(`Summary saved to: ${summaryPath}`);

  // 打印关键统计
  console.log(`\n=== Summary ===`);
  console.log(`Total: ${report.totalSites} | Success: ${report.successfulFetches} | Failed: ${report.failedFetches}`);
  console.log(`Risk distribution:`, report.aggregateStats.riskLevelDistribution);
  console.log(`\nTop WAFs:`, Object.entries(report.aggregateStats.wafDistribution)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 5)
    .map(([k, v]) => `${k}:${v}`)
    .join(", "));
}

function argValue(args: string[], ...names: string[]): string | undefined {
  for (const name of names) {
    const index = args.indexOf(name);
    if (index >= 0 && index + 1 < args.length) {
      return args[index + 1];
    }
  }
  return undefined;
}

main().catch((err) => {
  console.error("Analyzer failed:", err);
  process.exit(1);
});
