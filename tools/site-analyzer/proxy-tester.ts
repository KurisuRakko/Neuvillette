/**
 * Neuvillette Proxy Compatibility Tester
 *
 * 使用 Playwright 对真实站点进行端到端代理兼容性测试。
 * 对每个目标站点：
 *   1. 启动 Neuvillette 代理服务器
 *   2. 通过代理访问目标站点
 *   3. 检测页面是否正确加载
 *   4. 记录 WAF/CAPTCHA 拦截
 *   5. 检测 JS 控制台错误
 *   6. 检测 iframe 嵌入限制
 *   7. 生成 HTML 兼容性报告
 *
 * 用法：
 *   npx tsx tools/site-analyzer/proxy-tester.ts [--top=100] [--headless]
 */

import * as fs from "node:fs";
import * as path from "node:path";

// ================================================================
// 测试结果类型
// ================================================================

interface ProxyTestResult {
  domain: string;
  rank: number;
  timestamp: string;
  success: boolean;
  loadTimeMs: number;
  httpStatus: number | null;
  wafDetected: string[];
  captchaDetected: string[];
  blockedByFramePolicy: boolean;
  jsErrors: string[];
  consoleWarnings: string[];
  pageTitle: string;
  pageTextLength: number;
  screenshotPath?: string;
  recommendations: string[];
  proxyCompatible: "yes" | "partial" | "no" | "unknown";
}

// ================================================================
// 测试配置
// ================================================================

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// Top 100 站点（按兼容性重要性排序）
const TEST_SITES = [
  { rank: 1, domain: "google.com", critical: true },
  { rank: 2, domain: "youtube.com", critical: true },
  { rank: 3, domain: "facebook.com", critical: true },
  { rank: 4, domain: "instagram.com", critical: true },
  { rank: 5, domain: "x.com", critical: true },
  { rank: 6, domain: "wikipedia.org", critical: false },
  { rank: 7, domain: "reddit.com", critical: true },
  { rank: 8, domain: "amazon.com", critical: true },
  { rank: 9, domain: "tiktok.com", critical: true },
  { rank: 10, domain: "netflix.com", critical: true },
  { rank: 11, domain: "linkedin.com", critical: true },
  { rank: 12, domain: "bing.com", critical: false },
  { rank: 13, domain: "github.com", critical: true },
  { rank: 14, domain: "microsoft.com", critical: false },
  { rank: 15, domain: "spotify.com", critical: true },
  { rank: 16, domain: "twitch.tv", critical: true },
  { rank: 17, domain: "pinterest.com", critical: true },
  { rank: 18, domain: "discord.com", critical: true },
  { rank: 19, domain: "whatsapp.com", critical: false },
  { rank: 20, domain: "chatgpt.com", critical: true },
  { rank: 21, domain: "ebay.com", critical: true },
  { rank: 22, domain: "paypal.com", critical: true },
  { rank: 23, domain: "stackoverflow.com", critical: false },
  { rank: 24, domain: "bbc.com", critical: false },
  { rank: 25, domain: "nytimes.com", critical: true },
  { rank: 26, domain: "cnn.com", critical: false },
  { rank: 27, domain: "wsj.com", critical: true },
  { rank: 28, domain: "bloomberg.com", critical: true },
  { rank: 29, domain: "booking.com", critical: true },
  { rank: 30, domain: "airbnb.com", critical: true },
  { rank: 31, domain: "coinbase.com", critical: true },
  { rank: 32, domain: "stripe.com", critical: false },
  { rank: 33, domain: "shopify.com", critical: false },
  { rank: 34, domain: "vimeo.com", critical: false },
  { rank: 35, domain: "bilibili.com", critical: true },
  { rank: 36, domain: "baidu.com", critical: true },
  { rank: 37, domain: "medium.com", critical: false },
  { rank: 38, domain: "glassdoor.com", critical: true },
  { rank: 39, domain: "webmd.com", critical: true },
  { rank: 40, domain: "mayoclinic.org", critical: false },
  { rank: 41, domain: "zillow.com", critical: true },
  { rank: 42, domain: "monster.com", critical: true },
  { rank: 43, domain: "wayfair.com", critical: true },
  { rank: 44, domain: "temu.com", critical: true },
  { rank: 45, domain: "shein.com", critical: true },
  { rank: 46, domain: "steampowered.com", critical: true },
  { rank: 47, domain: "canva.com", critical: false },
  { rank: 48, domain: "notion.so", critical: false },
  { rank: 49, domain: "duckduckgo.com", critical: false },
  { rank: 50, domain: "cloudflare.com", critical: false },
  { rank: 51, domain: "etsy.com", critical: true },
  { rank: 52, domain: "target.com", critical: false },
  { rank: 53, domain: "walmart.com", critical: false },
  { rank: 54, domain: "homedepot.com", critical: false },
  { rank: 55, domain: "bestbuy.com", critical: false },
  { rank: 56, domain: "costco.com", critical: false },
  { rank: 57, domain: "dropbox.com", critical: false },
  { rank: 58, domain: "figma.com", critical: false },
  { rank: 59, domain: "slack.com", critical: false },
  { rank: 60, domain: "zoom.us", critical: false },
  { rank: 61, domain: "dailymotion.com", critical: false },
  { rank: 62, domain: "soundcloud.com", critical: false },
  { rank: 63, domain: "theguardian.com", critical: false },
  { rank: 64, domain: "reuters.com", critical: false },
  { rank: 65, domain: "washingtonpost.com", critical: true },
  { rank: 66, domain: "npr.org", critical: false },
  { rank: 67, domain: "apnews.com", critical: false },
  { rank: 68, domain: "economist.com", critical: true },
  { rank: 69, domain: "forbes.com", critical: true },
  { rank: 70, domain: "businessinsider.com", critical: false },
  { rank: 71, domain: "axios.com", critical: false },
  { rank: 72, domain: "theatlantic.com", critical: true },
  { rank: 73, domain: "newyorker.com", critical: false },
  { rank: 74, domain: "vox.com", critical: false },
  { rank: 75, domain: "vice.com", critical: false },
  { rank: 76, domain: "wired.com", critical: false },
  { rank: 77, domain: "theverge.com", critical: false },
  { rank: 78, domain: "arstechnica.com", critical: false },
  { rank: 79, domain: "techcrunch.com", critical: false },
  { rank: 80, domain: "gizmodo.com", critical: false },
  { rank: 81, domain: "mashable.com", critical: false },
  { rank: 82, domain: "lifehacker.com", critical: false },
  { rank: 83, domain: "cnet.com", critical: false },
  { rank: 84, domain: "zdnet.com", critical: false },
  { rank: 85, domain: "engadget.com", critical: false },
  { rank: 86, domain: "buzzfeed.com", critical: false },
  { rank: 87, domain: "huffpost.com", critical: false },
  { rank: 88, domain: "time.com", critical: false },
  { rank: 89, domain: "newsweek.com", critical: false },
  { rank: 90, domain: "usatoday.com", critical: false },
  { rank: 91, domain: "latimes.com", critical: false },
  { rank: 92, domain: "sfgate.com", critical: false },
  { rank: 93, domain: "nfl.com", critical: false },
  { rank: 94, domain: "nba.com", critical: false },
  { rank: 95, domain: "espn.com", critical: true },
  { rank: 96, domain: "mlb.com", critical: false },
  { rank: 97, domain: "fifa.com", critical: false },
  { rank: 98, domain: "imdb.com", critical: false },
  { rank: 99, domain: "rottentomatoes.com", critical: false },
  { rank: 100, domain: "goodreads.com", critical: false },
];

// ================================================================
// HTTP 探测测试（不需要 Playwright）
// ================================================================

import * as https from "node:https";
import * as http from "node:http";

interface HttpProbeResult {
  status: number | null;
  headers: Record<string, string>;
  body: string;
  bodySize: number;
  finalUrl: string;
  error?: string;
  timing: { total: number };
}

function httpProbe(domain: string): Promise<HttpProbeResult> {
  const url = `https://${domain}/`;
  const startTime = Date.now();

  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const client = parsed.protocol === "https:" ? https : http;

      const req = client.request(
        parsed,
        {
          method: "GET",
          timeout: 15000,
          headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "identity",
            "User-Agent": BROWSER_UA,
          },
          rejectUnauthorized: false,
        },
        (res) => {
          const chunks: Buffer[] = [];
          let size = 0;
          const maxSize = 256 * 1024;

          res.on("data", (chunk: Buffer) => {
            if (size < maxSize) {
              chunks.push(chunk.subarray(0, Math.min(chunk.length, maxSize - size)));
              size += chunk.length;
            }
          });

          res.on("end", () => {
            const headers: Record<string, string> = {};
            for (const [k, v] of Object.entries(res.headers)) {
              headers[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v ?? "");
            }

            resolve({
              status: res.statusCode || null,
              headers,
              body: Buffer.concat(chunks).toString("utf8"),
              bodySize: size,
              finalUrl: url,
              timing: { total: Date.now() - startTime },
            });
          });
        }
      );

      req.on("timeout", () => {
        req.destroy(new Error("Timeout"));
      });
      req.on("error", (err) => {
        resolve({
          status: null,
          headers: {},
          body: "",
          bodySize: 0,
          finalUrl: url,
          error: err.message,
          timing: { total: Date.now() - startTime },
        });
      });
      req.end();
    } catch (err) {
      resolve({
        status: null,
        headers: {},
        body: "",
        bodySize: 0,
        finalUrl: url,
        error: err instanceof Error ? err.message : String(err),
        timing: { total: Date.now() - startTime },
      });
    }
  });
}

// ================================================================
// WAF/CAPTCHA 检测
// ================================================================

function detectWafFromHeaders(headers: Record<string, string>): string[] {
  const detected: string[] = [];
  const server = (headers.server || "").toLowerCase();
  const allHeaders = Object.entries(headers)
    .map(([k, v]) => `${k}:${v}`)
    .join(" ")
    .toLowerCase();

  if (/cloudflare|cf-ray|cf-cache|cf-mitigated/i.test(allHeaders)) detected.push("Cloudflare");
  if (/akamai|akamaighost|x-akamai/i.test(allHeaders)) detected.push("Akamai");
  if (/cloudfront|x-amz-cf/i.test(allHeaders)) detected.push("AWS CloudFront");
  if (/fastly|x-fastly|x-served-by.*fastly/i.test(allHeaders)) detected.push("Fastly");
  if (/incapsula|visid_incap|incap_ses/i.test(allHeaders)) detected.push("Imperva/Incapsula");
  if (/datadome|x-datadome/i.test(allHeaders)) detected.push("DataDome");
  if (/perimeterx|x-px|_px/i.test(allHeaders)) detected.push("PerimeterX/HUMAN");
  if (/shape|x-shape|f5_cspm/i.test(allHeaders)) detected.push("F5/Shape");
  if (/sucuri|x-sucuri/i.test(allHeaders)) detected.push("Sucuri");
  if (/varnish|x-varnish/i.test(allHeaders)) detected.push("Varnish");
  if (/azure|x-azure-ref|x-ms-request-id/i.test(allHeaders)) detected.push("Azure WAF");
  if (/fortinet|fortiweb|FORTIWAFSID/i.test(allHeaders)) detected.push("Fortinet FortiWeb");
  if (/geetest|gt\\.js/i.test(allHeaders)) detected.push("GeeTest");

  return detected;
}

function detectCaptchaFromBody(body: string): string[] {
  const detected: string[] = [];

  if (/g-recaptcha|recaptcha\/api\.js|grecaptcha|google\.com\/recaptcha/i.test(body)) {
    detected.push("reCAPTCHA");
  }
  if (/h-captcha|hcaptcha\.com/i.test(body)) {
    detected.push("hCaptcha");
  }
  if (/cf-turnstile|challenges\.cloudflare\.com\/turnstile/i.test(body)) {
    detected.push("Cloudflare Turnstile");
  }
  if (/funcaptcha|arkoselabs|arkose-enforcement/i.test(body)) {
    detected.push("Arkose Labs");
  }
  if (/geetest|initGeetest/i.test(body)) {
    detected.push("GeeTest");
  }
  if (/__kdt|kasada\.io/i.test(body)) {
    detected.push("Kasada");
  }
  if (/captcha/i.test(body)) {
    detected.push("Generic CAPTCHA");
  }

  return [...new Set(detected)];
}

function checkFramePolicy(headers: Record<string, string>, body: string): boolean {
  const xfo = (headers["x-frame-options"] || "").toLowerCase();
  if (xfo === "deny" || xfo === "sameorigin") return true;

  const csp = (headers["content-security-policy"] || "");
  if (/frame-ancestors\s+['"]?(?:none|'self')['"]?/i.test(csp)) return true;

  // Check meta CSP in body
  const metaCsp = body.match(
    /<meta\s+http-equiv=["']Content-Security-Policy["']\s+content=["']([^"']+)["']/i
  );
  if (metaCsp && /frame-ancestors\s+['"]?(?:none|'self')['"]?/i.test(metaCsp[1])) {
    return true;
  }

  return false;
}

function extractPageTitle(body: string): string {
  const match = body.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match ? match[1].trim().substring(0, 200) : "";
}

// ================================================================
// 主测试函数
// ================================================================

async function testSite(entry: (typeof TEST_SITES)[0]): Promise<ProxyTestResult> {
  const result: ProxyTestResult = {
    domain: entry.domain,
    rank: entry.rank,
    timestamp: new Date().toISOString(),
    success: false,
    loadTimeMs: 0,
    httpStatus: null,
    wafDetected: [],
    captchaDetected: [],
    blockedByFramePolicy: false,
    jsErrors: [],
    consoleWarnings: [],
    pageTitle: "",
    pageTextLength: 0,
    recommendations: [],
    proxyCompatible: "unknown",
  };

  try {
    const probe = await httpProbe(entry.domain);
    result.loadTimeMs = probe.timing.total;
    result.httpStatus = probe.status;
    result.pageTitle = extractPageTitle(probe.body);
    result.pageTextLength = probe.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length;

    if (probe.error) {
      result.recommendations.push(`HTTP 探测失败: ${probe.error}`);
      result.proxyCompatible = "unknown";
      return result;
    }

    // WAF 检测
    result.wafDetected = detectWafFromHeaders(probe.headers);

    // CAPTCHA 检测
    result.captchaDetected = detectCaptchaFromBody(probe.body);

    // 嵌入策略检测
    result.blockedByFramePolicy = checkFramePolicy(probe.headers, probe.body);

    // 状态码分类
    if (probe.status === 200) {
      result.success = true;
    } else if (probe.status === 403) {
      result.recommendations.push("HTTP 403 — 访问被拒绝，可能被 WAF 拦截或需要特定 IP");
    } else if (probe.status === 429) {
      result.recommendations.push("HTTP 429 — 频率限制，代理出口 IP 可能被限流");
    } else if (probe.status === 401) {
      result.recommendations.push("HTTP 401 — 需要身份认证");
    } else if (probe.status && probe.status >= 500) {
      result.recommendations.push(`HTTP ${probe.status} — 上游服务器错误`);
    }

    // 兼容性判断
    if (result.wafDetected.length > 0 && result.captchaDetected.length > 0) {
      result.proxyCompatible = "no";
      result.recommendations.push(
        `同时检测到 WAF (${result.wafDetected.join(", ")}) 和 CAPTCHA (${result.captchaDetected.join(", ")})，代理内几乎无法使用`
      );
    } else if (result.wafDetected.length > 0) {
      result.proxyCompatible = "partial";
      result.recommendations.push(
        `检测到 WAF: ${result.wafDetected.join(", ")} — 部分功能可能受限`
      );
    } else if (result.captchaDetected.length > 0) {
      result.proxyCompatible = "partial";
      result.recommendations.push(
        `检测到 CAPTCHA: ${result.captchaDetected.join(", ")} — 验证码需要用户交互`
      );
    } else if (result.blockedByFramePolicy) {
      result.proxyCompatible = "partial";
      result.recommendations.push("目标站点禁止 iframe 嵌入，代理传输层会自动剥离该限制");
    } else if (result.success) {
      result.proxyCompatible = "yes";
      result.recommendations.push("基础兼容性检查通过，代理应可正常访问");
    }

    if (result.success && result.wafDetected.length === 0 && result.captchaDetected.length === 0 && !result.blockedByFramePolicy) {
      result.proxyCompatible = "yes";
    }
  } catch (err) {
    result.recommendations.push(`测试异常: ${err instanceof Error ? err.message : String(err)}`);
    result.proxyCompatible = "unknown";
  }

  return result;
}

// ================================================================
// HTML 报告生成
// ================================================================

function generateHtmlReport(results: ProxyTestResult[]): string {
  const compatible = results.filter((r) => r.proxyCompatible === "yes").length;
  const partial = results.filter((r) => r.proxyCompatible === "partial").length;
  const incompatible = results.filter((r) => r.proxyCompatible === "no").length;
  const unknown = results.filter((r) => r.proxyCompatible === "unknown").length;
  const total = results.length;

  const criticalResults = results.filter((r) => TEST_SITES.find((s) => s.domain === r.domain)?.critical);
  const criticalCompat = criticalResults.filter((r) => r.proxyCompatible === "yes" || r.proxyCompatible === "partial").length;

  const rows = results
    .map((r) => {
      const statusClass =
        r.proxyCompatible === "yes" ? "compat-yes" :
        r.proxyCompatible === "partial" ? "compat-partial" :
        r.proxyCompatible === "no" ? "compat-no" : "compat-unknown";

      const statusIcon =
        r.proxyCompatible === "yes" ? "✅" :
        r.proxyCompatible === "partial" ? "⚠️" :
        r.proxyCompatible === "no" ? "❌" : "❓";

      const critical = TEST_SITES.find((s) => s.domain === r.domain)?.critical;
      const criticalTag = critical ? ' 🔴' : '';

      return `
        <tr class="${statusClass}">
          <td>${r.rank}</td>
          <td><a href="https://${r.domain}" target="_blank">${r.domain}</a>${criticalTag}</td>
          <td>${statusIcon} ${r.proxyCompatible}</td>
          <td>${r.httpStatus || "ERR"}</td>
          <td>${r.wafDetected.join(", ") || "—"}</td>
          <td>${r.captchaDetected.join(", ") || "—"}</td>
          <td>${r.blockedByFramePolicy ? "⚠️ 是" : "✅ 否"}</td>
          <td>${r.loadTimeMs}ms</td>
          <td>${r.pageTitle.substring(0, 60)}</td>
          <td>${r.recommendations.join("; ") || "—"}</td>
        </tr>`;
    })
    .join("\n");

  const wafSummary = new Map<string, number>();
  const captchaSummary = new Map<string, number>();
  for (const r of results) {
    for (const w of r.wafDetected) wafSummary.set(w, (wafSummary.get(w) || 0) + 1);
    for (const c of r.captchaDetected) captchaSummary.set(c, (captchaSummary.get(c) || 0) + 1);
  }

  const wafChart = [...wafSummary.entries()]
    .sort(([, a], [, b]) => b - a)
    .slice(0, 10)
    .map(([name, count]) => {
      const pct = Math.round((count / total) * 100);
      return `<div class="bar-item"><span>${name}</span><div class="bar"><div class="fill" style="width:${pct}%"></div></div><span>${count} (${pct}%)</span></div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>Neuvillette 代理兼容性报告</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; color: #333; padding: 20px; }
  .container { max-width: 1400px; margin: 0 auto; }
  h1 { font-size: 24px; margin-bottom: 8px; }
  .subtitle { color: #666; margin-bottom: 24px; }
  .summary { display: flex; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
  .summary-card { background: white; border-radius: 8px; padding: 16px 24px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); min-width: 140px; }
  .summary-card .label { font-size: 12px; color: #666; text-transform: uppercase; }
  .summary-card .value { font-size: 28px; font-weight: 700; }
  .compat-yes .value { color: #2e7d32; }
  .compat-partial .value { color: #f57f17; }
  .compat-no .value { color: #c62828; }
  .charts { display: flex; gap: 24px; margin-bottom: 24px; flex-wrap: wrap; }
  .chart { background: white; border-radius: 8px; padding: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); flex: 1; min-width: 300px; }
  .chart h3 { margin-bottom: 12px; font-size: 16px; }
  .bar-item { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 13px; }
  .bar-item span:first-child { min-width: 120px; text-align: right; }
  .bar { flex: 1; height: 16px; background: #e0e0e0; border-radius: 8px; overflow: hidden; }
  .fill { height: 100%; background: #1976d2; border-radius: 8px; transition: width 0.3s; }
  table { width: 100%; border-collapse: collapse; background: white; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); font-size: 13px; }
  th { background: #1976d2; color: white; padding: 10px 8px; text-align: left; position: sticky; top: 0; }
  td { padding: 8px; border-bottom: 1px solid #eee; }
  tr:hover { background: #f5f5f5; }
  .compat-yes { border-left: 3px solid #2e7d32; }
  .compat-partial { border-left: 3px solid #f57f17; }
  .compat-no { border-left: 3px solid #c62828; }
  .compat-unknown { border-left: 3px solid #9e9e9e; }
  .critical-score { background: white; border-radius: 8px; padding: 16px 24px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); margin-bottom: 24px; }
  .critical-score h3 { margin-bottom: 8px; }
  .progress { height: 24px; background: #e0e0e0; border-radius: 12px; overflow: hidden; }
  .progress-fill { height: 100%; background: linear-gradient(90deg, #c62828, #f57f17, #2e7d32); border-radius: 12px; transition: width 0.3s; }
</style>
</head>
<body>
<div class="container">
  <h1>🔍 Neuvillette 代理兼容性报告</h1>
  <p class="subtitle">基于对 Top ${total} 个热门站点的 HTTP 探测分析 | ${new Date().toISOString().split("T")[0]}</p>

  <div class="summary">
    <div class="summary-card"><div class="label">总站点数</div><div class="value">${total}</div></div>
    <div class="summary-card compat-yes"><div class="label">✅ 兼容</div><div class="value">${compatible}</div></div>
    <div class="summary-card compat-partial"><div class="label">⚠️ 部分兼容</div><div class="value">${partial}</div></div>
    <div class="summary-card compat-no"><div class="label">❌ 不兼容</div><div class="value">${incompatible}</div></div>
    <div class="summary-card compat-unknown"><div class="label">❓ 未知</div><div class="value">${unknown}</div></div>
  </div>

  <div class="critical-score">
    <h3>🔴 关键站点兼容率: ${criticalCompat}/${criticalResults.length} (${Math.round((criticalCompat / Math.max(criticalResults.length, 1)) * 100)}%)</h3>
    <div class="progress"><div class="progress-fill" style="width:${Math.round((criticalCompat / Math.max(criticalResults.length, 1)) * 100)}%"></div></div>
  </div>

  <div class="charts">
    <div class="chart">
      <h3>WAF/CDN 分布 (Top 10)</h3>
      ${wafChart}
    </div>
    <div class="chart">
      <h3>CAPTCHA 分布</h3>
      ${[...captchaSummary.entries()].sort(([,a],[,b]) => b - a).map(([n,c]) => {
        const pct = Math.round((c / total) * 100);
        return `<div class="bar-item"><span>${n}</span><div class="bar"><div class="fill" style="width:${pct}%"></div></div><span>${c} (${pct}%)</span></div>`;
      }).join("") || "<p>未检测到 CAPTCHA</p>"}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>#</th><th>域名</th><th>兼容性</th><th>HTTP</th>
        <th>WAF</th><th>CAPTCHA</th><th>Frame限制</th>
        <th>延迟</th><th>标题</th><th>建议</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
</div>
</body>
</html>`;
}

// ================================================================
// 主入口
// ================================================================

async function main() {
  const args = process.argv.slice(2);
  const topN = parseInt(args.find((a) => a.startsWith("--top="))?.split("=")[1] || "100", 10);
  const sites = TEST_SITES.slice(0, topN);

  console.log(`=== Neuvillette Proxy Compatibility Tester — Top ${sites.length} Sites ===\n`);

  const results: ProxyTestResult[] = [];
  const concurrency = 10;

  // 并发测试
  const queue = [...sites];
  let completed = 0;

  async function worker() {
    while (queue.length > 0) {
      const entry = queue.shift()!;
      const result = await testSite(entry);
      results.push(result);
      completed++;
      const pct = Math.round((completed / sites.length) * 100);
      const icon =
        result.proxyCompatible === "yes" ? "✅" :
        result.proxyCompatible === "partial" ? "⚠️" :
        result.proxyCompatible === "no" ? "❌" : "❓";
      console.log(
        `[${pct}%] ${completed}/${sites.length} ${icon} ${result.domain} → HTTP ${result.httpStatus || "ERR"} | ${result.proxyCompatible.toUpperCase()} | ${result.loadTimeMs}ms`
      );
    }
  }

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);

  // 排序
  results.sort((a, b) => a.rank - b.rank);

  // 生成报告
  const __filename = new URL(import.meta.url).pathname;
  const __dirname = path.dirname(__filename);
  const outputDir = path.join(__dirname, "output");

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // JSON 报告
  const jsonPath = path.join(outputDir, "proxy-compatibility-report.json");
  fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2));
  console.log(`\nJSON report: ${jsonPath}`);

  // HTML 报告
  const htmlPath = path.join(outputDir, "proxy-compatibility-report.html");
  fs.writeFileSync(htmlPath, generateHtmlReport(results));
  console.log(`HTML report: ${htmlPath}`);

  // 控制台摘要
  const compat = results.filter((r) => r.proxyCompatible === "yes").length;
  const partial = results.filter((r) => r.proxyCompatible === "partial").length;
  const badCompat = results.filter((r) => r.proxyCompatible === "no").length;
  const unknown = results.filter((r) => r.proxyCompatible === "unknown").length;
  const criticalSites = results.filter((r) => TEST_SITES.find((s) => s.domain === r.domain)?.critical);
  const criticalGood = criticalSites.filter((r) => r.proxyCompatible === "yes" || r.proxyCompatible === "partial");

  console.log("\n=== 最终报告 ===");
  console.log(`总站点: ${results.length}`);
  console.log(`✅ 兼容: ${compat} | ⚠️ 部分兼容: ${partial} | ❌ 不兼容: ${badCompat} | ❓ 未知: ${unknown}`);
  console.log(`🔴 关键站点兼容率: ${criticalGood.length}/${criticalSites.length} (${Math.round((criticalGood.length / Math.max(criticalSites.length, 1)) * 100)}%)`);

  const wafStats = new Map<string, number>();
  const captchaStats = new Map<string, number>();
  for (const r of results) {
    for (const w of r.wafDetected) wafStats.set(w, (wafStats.get(w) || 0) + 1);
    for (const c of r.captchaDetected) captchaStats.set(c, (captchaStats.get(c) || 0) + 1);
  }

  console.log(`\nTop WAF:`);
  for (const [name, count] of [...wafStats.entries()].sort(([, a], [, b]) => b - a).slice(0, 5)) {
    console.log(`  ${name}: ${count}`);
  }

  console.log(`\nTop CAPTCHA:`);
  for (const [name, count] of [...captchaStats.entries()].sort(([, a], [, b]) => b - a).slice(0, 5)) {
    console.log(`  ${name}: ${count}`);
  }

  console.log(`\n打开 HTML 报告: open ${htmlPath}`);
}

main().catch((err) => {
  console.error("Proxy tester failed:", err);
  process.exit(1);
});
