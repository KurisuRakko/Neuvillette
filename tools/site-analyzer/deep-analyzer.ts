/**
 * Deep-Dive JS Analyzer — 深入分析 Top 50 网站的 JavaScript 反机器人机制
 *
 * 对每个目标站点：
 *   1. 下载首页 HTML，提取所有 <script> 标签
 *   2. 下载关键 JS 文件（前 5 个同源脚本）
 *   3. 分析 JS 内容中的反机器人模式：
 *      - reCAPTCHA / hCaptcha / Turnstile 加载器
 *      - 浏览器指纹采集（Canvas, WebGL, AudioContext, Fonts）
 *      - Bot 检测 API（navigator.webdriver, headless 检测）
 *      - Cookie/Storage 挑战（__cf_bm, ak_bmsc 等）
 *      - 行为跟踪（鼠标移动、滚动、键盘事件）
 *      - 环境检测（PhantomJS, Selenium, Puppeteer, Playwright）
 *   4. 生成结构化报告，标记每个站点的检测策略和绕过难度
 *
 * 用法：
 *   npx tsx tools/site-analyzer/deep-analyzer.ts [--top=50]
 */

import * as https from "node:https";
import * as http from "node:http";
import * as fs from "node:fs";
import * as path from "node:path";

// ================================================================
// 类型定义
// ================================================================

interface ScriptInfo {
  url: string;
  isInline: boolean;
  isExternal: boolean;
  isSameOrigin: boolean;
  content?: string;
  size: number;
  patterns: AntiBotPattern[];
}

interface AntiBotPattern {
  category: AntiBotCategory;
  name: string;
  confidence: "high" | "medium" | "low";
  matched: string;
  description: string;
}

type AntiBotCategory =
  | "captcha_loader"        // CAPTCHA 加载脚本
  | "fingerprint"           // 浏览器指纹
  | "bot_detection"         // Bot/自动化检测
  | "behavior_tracking"     // 行为追踪
  | "environment_check"     // 环境检测
  | "cookie_challenge"      // Cookie 挑战
  | "js_challenge"          // JavaScript 挑战
  | "tls_fingerprint"       // TLS 指纹检查
  | "rate_limiting"         // 频率限制
  | "header_validation";    // 请求头验证

interface SiteDeepAnalysis {
  domain: string;
  rank: number;
  category: string;
  html: {
    size: number;
    scripts: ScriptInfo[];
    inlineScripts: number;
    externalScripts: number;
  };
  antiBotSummary: {
    totalPatterns: number;
    captchaLoaders: string[];
    fingerprintMethods: string[];
    botDetectionMethods: string[];
    challengeTypes: string[];
    bypassDifficulty: "easy" | "moderate" | "hard" | "extreme";
    recommendedPatches: string[];
  };
  scriptUrls: string[];
}

// ================================================================
// Top 50 关键站点
// ================================================================

const TOP_50_CRITICAL = [
  { rank: 1, domain: "google.com", category: "search" },
  { rank: 2, domain: "youtube.com", category: "video" },
  { rank: 3, domain: "facebook.com", category: "social" },
  { rank: 4, domain: "instagram.com", category: "social" },
  { rank: 5, domain: "x.com", category: "social" },
  { rank: 6, domain: "amazon.com", category: "commerce" },
  { rank: 7, domain: "wikipedia.org", category: "knowledge" },
  { rank: 8, domain: "reddit.com", category: "social" },
  { rank: 9, domain: "tiktok.com", category: "video" },
  { rank: 10, domain: "netflix.com", category: "video" },
  { rank: 11, domain: "linkedin.com", category: "social" },
  { rank: 12, domain: "microsoft.com", category: "developer" },
  { rank: 13, domain: "github.com", category: "developer" },
  { rank: 14, domain: "spotify.com", category: "music" },
  { rank: 15, domain: "twitch.tv", category: "video" },
  { rank: 16, domain: "discord.com", category: "messaging" },
  { rank: 17, domain: "whatsapp.com", category: "messaging" },
  { rank: 18, domain: "chatgpt.com", category: "ai" },
  { rank: 19, domain: "bing.com", category: "search" },
  { rank: 20, domain: "duckduckgo.com", category: "search" },
  { rank: 21, domain: "ebay.com", category: "commerce" },
  { rank: 22, domain: "paypal.com", category: "finance" },
  { rank: 23, domain: "stackoverflow.com", category: "developer" },
  { rank: 24, domain: "bbc.com", category: "news" },
  { rank: 25, domain: "nytimes.com", category: "news" },
  { rank: 26, domain: "cnn.com", category: "news" },
  { rank: 27, domain: "bloomberg.com", category: "news" },
  { rank: 28, domain: "wsj.com", category: "news" },
  { rank: 29, domain: "booking.com", category: "travel" },
  { rank: 30, domain: "airbnb.com", category: "travel" },
  { rank: 31, domain: "coinbase.com", category: "finance" },
  { rank: 32, domain: "stripe.com", category: "finance" },
  { rank: 33, domain: "shopify.com", category: "commerce" },
  { rank: 34, domain: "cloudflare.com", category: "developer" },
  { rank: 35, domain: "bilibili.com", category: "video" },
  { rank: 36, domain: "taobao.com", category: "commerce" },
  { rank: 37, domain: "baidu.com", category: "search" },
  { rank: 38, domain: "pinterest.com", category: "social" },
  { rank: 39, domain: "vimeo.com", category: "video" },
  { rank: 40, domain: "medium.com", category: "publishing" },
  { rank: 41, domain: "glassdoor.com", category: "jobs" },
  { rank: 42, domain: "monster.com", category: "jobs" },
  { rank: 43, domain: "webmd.com", category: "health" },
  { rank: 44, domain: "mayoclinic.org", category: "health" },
  { rank: 45, domain: "zillow.com", category: "realestate" },
  { rank: 46, domain: "wayfair.com", category: "commerce" },
  { rank: 47, domain: "temu.com", category: "commerce" },
  { rank: 48, domain: "shein.com", category: "commerce" },
  { rank: 49, domain: "steampowered.com", category: "gaming" },
  { rank: 50, domain: "canva.com", category: "design" },
];

// ================================================================
// 反机器人检测模式
// ================================================================

interface DetectionSignature {
  category: AntiBotCategory;
  name: string;
  patterns: RegExp[];
  description: string;
}

const ANTI_BOT_SIGNATURES: DetectionSignature[] = [
  // --- CAPTCHA Loaders ---
  {
    category: "captcha_loader",
    name: "reCAPTCHA v2/v3",
    patterns: [
      /www\.google\.com\/recaptcha\/api\.js/,
      /grecaptcha\.(?:ready|execute|render|getResponse|reset)/,
      /recaptcha\/(?:api|enterprise)\.js/,
      /__google_recaptcha_client__/,
      /data-sitekey\s*[=:]\s*["']/,
    ],
    description: "Google reCAPTCHA — 基于行为分析的验证码系统",
  },
  {
    category: "captcha_loader",
    name: "hCaptcha",
    patterns: [
      /hcaptcha\.com\/1\/api\.js/,
      /hcaptcha\.(?:render|execute|getResponse|reset)/,
      /data-hcaptcha-widget-id/,
      /hcaptcha\.onload/,
    ],
    description: "hCaptcha — reCAPTCHA 替代品，注重隐私",
  },
  {
    category: "captcha_loader",
    name: "Cloudflare Turnstile",
    patterns: [
      /challenges\.cloudflare\.com\/turnstile\/v\d\/api\.js/,
      /turnstile\.(?:render|ready|execute|reset)/,
      /cf-turnstile-response/,
      /_turnstileCb/,
    ],
    description: "Cloudflare Turnstile — 无交互验证码替代方案",
  },
  {
    category: "captcha_loader",
    name: "Arkose Labs / FunCaptcha",
    patterns: [
      /funcaptcha\.com\/fc\.js/,
      /arkoselabs\.com\/api\/v\d/,
      /arkose-enforcement/,
      /funcaptcha\.(?:get|set)Response/,
      /arkose\.run/,
    ],
    description: "Arkose Labs — 基于游戏/拼图的验证系统",
  },
  {
    category: "captcha_loader",
    name: "GeeTest CAPTCHA",
    patterns: [
      /geetest\.com\/get\.php/,
      /gt\.js\?v=/,
      /initGeetest/,
      /geetest_/,
    ],
    description: "GeeTest — 滑块验证码",
  },
  {
    category: "captcha_loader",
    name: "Kasada",
    patterns: [
      /kasada\.io\/sdk\//,
      /__kdt\(/,
      /kasada.*challenge/,
    ],
    description: "Kasada — 高级机器人检测平台",
  },
  {
    category: "captcha_loader",
    name: "DataDome",
    patterns: [
      /datadome\.co\/js\//,
      /DatadomeSDK/,
      /dd_captcha/,
      /datadome\.(?:token|challenge)/,
    ],
    description: "DataDome — 实时机器人保护",
  },

  // --- 浏览器指纹 ---
  {
    category: "fingerprint",
    name: "Canvas Fingerprinting",
    patterns: [
      /canvas\.getContext\s*\(\s*["'](?:2d|webgl|webgl2|bitmaprenderer)["']\s*\)/,
      /toDataURL\s*\(\s*\)/,
      /canvas\.(?:width|height)\s*=/,
      /fingerprint.*canvas/i,
    ],
    description: "Canvas 指纹 — 通过 2D/WebGL 渲染差异识别浏览器",
  },
  {
    category: "fingerprint",
    name: "WebGL Fingerprinting",
    patterns: [
      /getParameter\s*\(\s*(?:webgl|RENDERER|VENDOR|EXTENSIONS)/i,
      /getExtension\s*\(\s*["'](?:WEBGL_debug_renderer_info|EXT_texture_filter_anisotropic)["']\s*\)/,
      /webgl.*fingerprint/i,
    ],
    description: "WebGL 指纹 — 通过 GPU 渲染器信息识别设备",
  },
  {
    category: "fingerprint",
    name: "AudioContext Fingerprinting",
    patterns: [
      /AudioContext|OfflineAudioContext|webkitAudioContext/,
      /createOscillator|createDynamicsCompressor|createAnalyser/,
      /audio.*fingerprint/i,
    ],
    description: "AudioContext 指纹 — 通过音频处理差异识别浏览器",
  },
  {
    category: "fingerprint",
    name: "Font Enumeration",
    patterns: [
      /document\.fonts/,
      /font.*fingerprint|font.*detect|font.*enum/i,
      /queryLocalFonts/,
    ],
    description: "字体枚举 — 通过可用字体列表识别系统",
  },
  {
    category: "fingerprint",
    name: "WebRTC Leak Detection",
    patterns: [
      /RTCPeerConnection|webkitRTCPeerConnection|mozRTCPeerConnection/,
      /createDataChannel/,
      /onicecandidate/,
    ],
    description: "WebRTC — 获取本地 IP 地址泄漏检测",
  },
  {
    category: "fingerprint",
    name: "FingerprintJS",
    patterns: [
      /fingerprintjs/,
      /FingerprintJS/,
      /fp\.js/,
      /fingerprint\.js/,
    ],
    description: "FingerprintJS — 商业浏览器指纹库",
  },

  // --- Bot 检测 ---
  {
    category: "bot_detection",
    name: "WebDriver Detection",
    patterns: [
      /navigator\.webdriver/,
      /webdriver/,
      /__webdriver_/,
      /document\.\$cdc_/,
      /selenium|webdriver|chrome.*driver/i,
    ],
    description: "WebDriver 检测 — 检查自动化控制标志",
  },
  {
    category: "bot_detection",
    name: "Headless Chrome Detection",
    patterns: [
      /navigator\.plugins\.length\s*[=!]==\s*0/,
      /navigator\.languages\s*[=!]==?\s*["']/,
      /chrome\.runtime/,
      /headless/,
      /--headless/,
    ],
    description: "Headless Chrome 检测 — 检查无头模式特征",
  },
  {
    category: "bot_detection",
    name: "PhantomJS Detection",
    patterns: [
      /_phantom|phantomjs|__phantom/,
      /callPhantom/,
    ],
    description: "PhantomJS 检测",
  },
  {
    category: "bot_detection",
    name: "Puppeteer Detection",
    patterns: [
      /puppeteer|__puppeteer_/,
      /automationControlled/,
    ],
    description: "Puppeteer 检测",
  },
  {
    category: "bot_detection",
    name: "Playwright Detection",
    patterns: [
      /playwright|__playwright_/,
      /PW_/,
    ],
    description: "Playwright 检测",
  },
  {
    category: "bot_detection",
    name: "Function toString Detection",
    patterns: [
      /Function\.prototype\.toString/,
      /function\s*toString\s*\(\s*\)\s*\{\s*return\s*["']function/,
    ],
    description: "Function.prototype.toString 检测 — 检查原生函数是否被包装",
  },

  // --- 行为追踪 ---
  {
    category: "behavior_tracking",
    name: "Mouse Movement Tracking",
    patterns: [
      /(?:mouse|pointer)(?:move|down|up|enter|leave)/,
      /addEventListener\s*\(\s*["']mousemove["']/,
      /clientX|clientY|pageX|pageY/,
      /mouse.*track|track.*mouse/i,
    ],
    description: "鼠标移动追踪 — 分析人类鼠标行为模式",
  },
  {
    category: "behavior_tracking",
    name: "Scroll Tracking",
    patterns: [
      /scroll(?:Top|Left|Y|X)/,
      /addEventListener\s*\(\s*["']scroll["']/,
      /scroll.*track|track.*scroll/i,
    ],
    description: "滚动追踪 — 分析人类滚动行为",
  },
  {
    category: "behavior_tracking",
    name: "Keyboard Tracking",
    patterns: [
      /key(?:down|up|press)/,
      /keyboard.*track|track.*keyboard/i,
      /keyCode|which|charCode/,
    ],
    description: "键盘输入追踪 — 分析打字模式",
  },
  {
    category: "behavior_tracking",
    name: "Touch Event Tracking",
    patterns: [
      /touch(?:start|move|end|cancel)/,
      /ontouchstart/,
      /touch.*event|event.*touch/i,
    ],
    description: "触摸事件追踪",
  },

  // --- 环境检测 ---
  {
    category: "environment_check",
    name: "Screen Resolution Check",
    patterns: [
      /screen\.(?:width|height|availWidth|availHeight|colorDepth|pixelDepth)/,
      /window\.inner(?:Width|Height)/,
      /devicePixelRatio/,
    ],
    description: "屏幕分辨率检测 — 检查是否符合真实设备的屏幕尺寸",
  },
  {
    category: "environment_check",
    name: "Timezone/Locale Check",
    patterns: [
      /Intl\.DateTimeFormat/,
      /timezone|TimezoneOffset/,
      /navigator\.language/,
      /Accept-Language/,
    ],
    description: "时区/语言检测 — 检查时区与 IP 地址是否匹配",
  },
  {
    category: "environment_check",
    name: "Battery API",
    patterns: [
      /getBattery/,
      /navigator\.battery/,
      /BatteryManager/,
    ],
    description: "电池 API — 检测设备充电状态用于指纹",
  },
  {
    category: "environment_check",
    name: "Connection API",
    patterns: [
      /navigator\.connection|navigator\.mozConnection|navigator\.webkitConnection/,
      /effectiveType|downlink|rtt/,
    ],
    description: "网络连接 API — 检测网络类型用于指纹",
  },

  // --- Cookie 挑战 ---
  {
    category: "cookie_challenge",
    name: "Cloudflare Cookie Challenge",
    patterns: [
      /__cf_bm/,
      /cf_clearance/,
      /cf_chl_/,
      /cloudflare.*challenge/i,
    ],
    description: "Cloudflare Cookie 挑战 — 设置验证 Cookie 后再放行",
  },
  {
    category: "cookie_challenge",
    name: "Akamai Bot Manager",
    patterns: [
      /ak_bmsc/,
      /bm_sz/,
      /_abck/,
      /akamai.*bot/i,
    ],
    description: "Akamai Bot Manager Cookie — 机器人检测 Cookie",
  },
  {
    category: "cookie_challenge",
    name: "Imperva Incapsula",
    patterns: [
      /visid_incap_/,
      /incap_ses_/,
      /nlbi_/,
      /reese84/,
    ],
    description: "Imperva/Incapsula Cookie — 安全会话 Cookie",
  },
  {
    category: "cookie_challenge",
    name: "PerimeterX / HUMAN",
    patterns: [
      /_px\d?\s*=/,
      /pxcts/,
      /_pxCaptcha/,
      /perimeterx/i,
    ],
    description: "PerimeterX/HUMAN Cookie — 机器人检测",
  },

  // --- JS 挑战 ---
  {
    category: "js_challenge",
    name: "Cloudflare JS Challenge",
    patterns: [
      /setTimeout\s*\(\s*function\s*\(\s*\)\s*\{\s*(?:var|let|const).*=[^;]*location/,
      /challenge\s*platform/,
      /jschl/,
      /cRay|vRay|cf_chl_opt/,
      /document\.cookie\s*=\s*["']cf_/,
    ],
    description: "Cloudflare JS 挑战 — 浏览器执行 JS 后放行",
  },
  {
    category: "js_challenge",
    name: "JS Crypto Challenge",
    patterns: [
      /crypto\.subtle/,
      /SHA-?256|SHA-?384|SHA-?512/,
      /proof.of.work/i,
      /hashcash/,
    ],
    description: "JS 加密挑战 — 要求客户端完成工作量证明",
  },
  {
    category: "js_challenge",
    name: "Custom JS Obfuscation",
    patterns: [
      /eval\s*\(\s*function\s*\(/,
      /\\\\x[0-9a-fA-F]{2}/,
      /unescape\s*\(\s*["']/,
      /atob\s*\(\s*["']/,
      /_0x[a-f0-9]{4,}/,
    ],
    description: "JS 混淆 — 使用 eval/混淆来隐藏检测逻辑",
  },

  // --- TLS 指纹 ---
  {
    category: "tls_fingerprint",
    name: "JA3/JA4 Fingerprint",
    patterns: [
      /ja3|ja4/i,
      /tls.*fingerprint/i,
      /ssl.*fingerprint/i,
    ],
    description: "TLS 指纹 — 通过 TLS 握手特征识别客户端",
  },

  // --- 频率限制 ---
  {
    category: "rate_limiting",
    name: "Rate Limit Detection",
    patterns: [
      /rate.?limit|throttl|too.?many.?requests/i,
      /retry.?after/i,
      /429/,
      /x-rate-limit/i,
    ],
    description: "频率限制 — 检测请求频率控制",
  },

  // --- 请求头验证 ---
  {
    category: "header_validation",
    name: "Sec-Fetch Header Validation",
    patterns: [
      /sec-fetch-(?:dest|mode|site|user)/i,
      /fetch.*metadata.*header/i,
    ],
    description: "Sec-Fetch 头验证 — 验证浏览器发送的 Fetch Metadata",
  },
];

// ================================================================
// HTTP 工具
// ================================================================

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function fetchHtml(domain: string): Promise<{ body: string; finalUrl: string }> {
  const url = `https://${domain}/`;

  return new Promise((resolve, reject) => {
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
        // 跟踪重定向
        if (
          res.headers.location &&
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400
        ) {
          const redirectUrl = new URL(res.headers.location, url).href;
          res.destroy();
          // 只跟踪同域重定向
          try {
            if (new URL(redirectUrl).hostname.includes(domain.split(".").slice(-2).join("."))) {
              resolve(fetchHtml(new URL(redirectUrl).hostname));
              return;
            }
          } catch {}
          resolve({ body: "", finalUrl: redirectUrl });
          return;
        }

        const chunks: Buffer[] = [];
        let bytesRead = 0;
        const maxSize = 1024 * 1024;

        res.on("data", (chunk: Buffer) => {
          if (bytesRead < maxSize) {
            chunks.push(chunk.subarray(0, Math.min(chunk.length, maxSize - bytesRead)));
            bytesRead += chunk.length;
          }
        });

        res.on("end", () => {
          resolve({
            body: Buffer.concat(chunks).toString("utf8"),
            finalUrl: url,
          });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
    });
    req.on("error", (err) => {
      reject(err);
    });
    req.end();
  });
}

function extractScripts(html: string, baseDomain: string): ScriptInfo[] {
  const scripts: ScriptInfo[] = [];

  // 内联脚本
  const inlinePattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = inlinePattern.exec(html)) !== null) {
    const attrs = match[1];
    const content = match[2];
    // 跳过有 src 属性的
    if (/src\s*=/i.test(attrs)) continue;
    if (!content || content.trim().length === 0) continue;

    scripts.push({
      url: `inline:${baseDomain}`,
      isInline: true,
      isExternal: false,
      isSameOrigin: true,
      content: content.substring(0, 50000),
      size: content.length,
      patterns: [],
    });
  }

  // 外部脚本
  const srcPattern = /<script\b[^>]+src=["']([^"']+)["'][^>]*>/gi;
  while ((match = srcPattern.exec(html)) !== null) {
    const src = match[1];
    try {
      const scriptUrl = new URL(src, `https://${baseDomain}/`);
      const isSameOrigin = scriptUrl.hostname === baseDomain ||
        scriptUrl.hostname.endsWith(`.${baseDomain}`);

      scripts.push({
        url: scriptUrl.href,
        isInline: false,
        isExternal: true,
        isSameOrigin,
        size: 0,
        patterns: [],
      });
    } catch {
      // 无效 URL
    }
  }

  return scripts;
}

function analyzeScriptContent(content: string): AntiBotPattern[] {
  const patterns: AntiBotPattern[] = [];

  for (const sig of ANTI_BOT_SIGNATURES) {
    for (const pattern of sig.patterns) {
      const match = content.match(pattern);
      if (match) {
        patterns.push({
          category: sig.category,
          name: sig.name,
          confidence: "high",
          matched: match[0].substring(0, 100),
          description: sig.description,
        });
        break; // 每个签名只报告一次
      }
    }
  }

  return patterns;
}

function downloadExternalScript(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const client = parsed.protocol === "https:" ? https : http;

      const req = client.request(
        parsed,
        {
          method: "GET",
          timeout: 10000,
          headers: {
            "User-Agent": BROWSER_UA,
            Accept: "*/*",
          },
          rejectUnauthorized: false,
        },
        (res) => {
          const chunks: Buffer[] = [];
          let size = 0;
          const maxSize = 200 * 1024;

          res.on("data", (chunk: Buffer) => {
            if (size < maxSize) {
              chunks.push(chunk.subarray(0, Math.min(chunk.length, maxSize - size)));
              size += chunk.length;
            }
          });

          res.on("end", () => {
            resolve(Buffer.concat(chunks).toString("utf8"));
          });
        }
      );

      req.on("timeout", () => {
        req.destroy();
        resolve(null);
      });
      req.on("error", () => resolve(null));
      req.end();
    } catch {
      resolve(null);
    }
  });
}

function determineBypassDifficulty(patterns: AntiBotPattern[]): SiteDeepAnalysis["antiBotSummary"]["bypassDifficulty"] {
  const categories = new Set(patterns.map((p) => p.category));
  const names = new Set(patterns.map((p) => p.name));

  // 极端难度：多个验证码层 + JS 挑战 + 行为追踪 + 指纹
  if (
    names.has("reCAPTCHA v2/v3") &&
    (names.has("Cloudflare JS Challenge") || names.has("Cloudflare Cookie Challenge")) &&
    categories.has("fingerprint") &&
    categories.has("behavior_tracking")
  ) {
    return "extreme";
  }

  // 困难：CAPTCHA + JS 挑战或 行为追踪
  if (
    categories.has("captcha_loader") &&
    (categories.has("js_challenge") || categories.has("cookie_challenge")) &&
    (categories.has("fingerprint") || categories.has("behavior_tracking"))
  ) {
    return "hard";
  }

  // 中等：CAPTCHA 或 JS 挑战 或 行为追踪
  if (
    categories.has("captcha_loader") ||
    categories.has("js_challenge") ||
    (categories.has("fingerprint") && categories.has("behavior_tracking"))
  ) {
    return "moderate";
  }

  // 简单：仅有基础 bot 检测
  return "easy";
}

function generateRecommendations(patterns: AntiBotPattern[], domain: string): string[] {
  const recs: string[] = [];
  const names = new Set(patterns.map((p) => p.name));

  if (names.has("reCAPTCHA v2/v3")) {
    recs.push("需要处理 reCAPTCHA — 考虑在目标页面注入 reCAPTCHA 解算服务或提示用户在新窗口完成验证");
  }
  if (names.has("Cloudflare Turnstile")) {
    recs.push("Turnstile 验证 — 代理需要保留完整的浏览器上下文以通过无交互验证");
  }
  if (names.has("hCaptcha")) {
    recs.push("hCaptcha 检测 — 与 reCAPTCHA 类似，需要用户交互完成验证");
  }
  if (names.has("DataDome")) {
    recs.push("DataDome 检测 — 需要高度仿真的浏览器环境；考虑添加 DataDome 专用的 Header 伪造");
  }
  if (names.has("Cloudflare Cookie Challenge") || names.has("Cloudflare JS Challenge")) {
    recs.push("Cloudflare 挑战 — 代理需要在 Service Worker 层保留 __cf_bm/cf_clearance Cookie");
  }
  if (names.has("Akamai Bot Manager")) {
    recs.push("Akamai Bot Manager — 需要保留 ak_bmsc Cookie 和正确的 Sensor Data");
  }
  if (names.has("Canvas Fingerprinting")) {
    recs.push("Canvas 指纹检测 — 已有的 fingerprintGuard.ts 应该能处理，验证其有效性");
  }
  if (names.has("Function toString Detection")) {
    recs.push("Function.prototype.toString 检测 — 确保 Scramjet 的 Function 代理返回正确的原生字符串");
  }
  if (names.has("WebDriver Detection")) {
    recs.push("WebDriver 检测 — 确保 navigator.webdriver 返回 undefined/false");
  }
  if (names.has("FingerprintJS")) {
    recs.push("FingerprintJS 检测 — 商业指纹库，需要深度指纹扰动");
  }

  if (recs.length === 0) {
    recs.push("未检测到明确的反机器人机制，基础代理兼容性补丁应足够");
  }

  return recs;
}

// ================================================================
// 主分析函数
// ================================================================

async function deepAnalyzeSite(
  entry: (typeof TOP_50_CRITICAL)[0]
): Promise<SiteDeepAnalysis> {
  console.log(`  Analyzing ${entry.domain} (#${entry.rank})...`);

  try {
    // 1. 下载 HTML
    const { body: html, finalUrl } = await fetchHtml(entry.domain);

    if (!html || html.length < 100) {
      return {
        domain: entry.domain,
        rank: entry.rank,
        category: entry.category,
        html: { size: html.length, scripts: [], inlineScripts: 0, externalScripts: 0 },
        antiBotSummary: {
          totalPatterns: 0,
          captchaLoaders: [],
          fingerprintMethods: [],
          botDetectionMethods: [],
          challengeTypes: [],
          bypassDifficulty: "easy",
          recommendedPatches: ["无法获取有效 HTML 响应，站点可能完全屏蔽了非浏览器请求"],
        },
        scriptUrls: [],
      };
    }

    // 2. 提取脚本
    let allScripts = extractScripts(html, entry.domain);

    // 3. 分析内联脚本
    const inlineScripts = allScripts.filter((s) => s.isInline);
    for (const script of inlineScripts) {
      if (script.content) {
        script.patterns = analyzeScriptContent(script.content);
      }
    }

    // 4. 下载同源外部脚本（最多 5 个）
    const sameOriginScripts = allScripts.filter(
      (s) => s.isExternal && s.isSameOrigin
    );
    const externalScriptsToDownload = sameOriginScripts.slice(0, 5);

    for (const script of externalScriptsToDownload) {
      const content = await downloadExternalScript(script.url);
      if (content) {
        script.content = content;
        script.size = content.length;
        script.patterns = analyzeScriptContent(content);
      }
    }

    // 5. 汇总分析
    const allPatterns = allScripts.flatMap((s) => s.patterns);
    const uniqueNames = new Set(allPatterns.map((p) => p.name));

    const captchaLoaders = allPatterns
      .filter((p) => p.category === "captcha_loader")
      .map((p) => p.name);
    const fingerprintMethods = allPatterns
      .filter((p) => p.category === "fingerprint")
      .map((p) => p.name);
    const botDetectionMethods = allPatterns
      .filter((p) => p.category === "bot_detection" || p.category === "environment_check")
      .map((p) => p.name);
    const challengeTypes = allPatterns
      .filter((p) =>
        ["cookie_challenge", "js_challenge", "tls_fingerprint"].includes(p.category)
      )
      .map((p) => p.name);

    const bypassDifficulty = determineBypassDifficulty(allPatterns);
    const recommendedPatches = generateRecommendations(allPatterns, entry.domain);

    return {
      domain: entry.domain,
      rank: entry.rank,
      category: entry.category,
      html: {
        size: html.length,
        scripts: allScripts.filter((s) => s.patterns.length > 0),
        inlineScripts: inlineScripts.length,
        externalScripts: allScripts.filter((s) => s.isExternal).length,
      },
      antiBotSummary: {
        totalPatterns: allPatterns.length,
        captchaLoaders: [...new Set(captchaLoaders)],
        fingerprintMethods: [...new Set(fingerprintMethods)],
        botDetectionMethods: [...new Set(botDetectionMethods)],
        challengeTypes: [...new Set(challengeTypes)],
        bypassDifficulty,
        recommendedPatches,
      },
      scriptUrls: allScripts.filter((s) => s.isExternal).map((s) => s.url),
    };
  } catch (err) {
    console.error(`  Error analyzing ${entry.domain}:`, err instanceof Error ? err.message : err);
    return {
      domain: entry.domain,
      rank: entry.rank,
      category: entry.category,
      html: { size: 0, scripts: [], inlineScripts: 0, externalScripts: 0 },
      antiBotSummary: {
        totalPatterns: 0,
        captchaLoaders: [],
        fingerprintMethods: [],
        botDetectionMethods: [],
        challengeTypes: [],
        bypassDifficulty: "hard",
        recommendedPatches: [`分析失败: ${err instanceof Error ? err.message : String(err)}`],
      },
      scriptUrls: [],
    };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const topN = parseInt(args.find((a) => a.startsWith("--top="))?.split("=")[1] || "50", 10);
  const sites = TOP_50_CRITICAL.slice(0, topN);

  console.log(`=== Neuvillette Deep JS Analyzer — Top ${sites.length} Sites ===\n`);

  const results: SiteDeepAnalysis[] = [];
  for (const site of sites) {
    const result = await deepAnalyzeSite(site);
    results.push(result);

    // 打印摘要
    const s = result.antiBotSummary;
    console.log(`    Patterns: ${s.totalPatterns} | CAPTCHA: [${s.captchaLoaders.join(",") || "none"}]`);
    console.log(`    Fingerprint: [${s.fingerprintMethods.join(",") || "none"}] | Bot: [${s.botDetectionMethods.join(",") || "none"}]`);
    console.log(`    Challenges: [${s.challengeTypes.join(",") || "none"}] | Difficulty: ${s.bypassDifficulty}`);
    console.log();
  }

  // 生成报告
  const __filename = new URL(import.meta.url).pathname;
  const __dirname = path.dirname(__filename);
  const outputDir = path.join(__dirname, "output");

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const reportPath = path.join(outputDir, "deep-analysis-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`Full deep analysis saved to: ${reportPath}`);

  // 汇总统计
  const difficultyCount: Record<string, number> = {};
  const captchaCount: Record<string, number> = {};
  const fingerprintCount: Record<string, number> = {};
  const recommendedPatchTypes = new Set<string>();

  for (const result of results) {
    const s = result.antiBotSummary;
    difficultyCount[s.bypassDifficulty] = (difficultyCount[s.bypassDifficulty] || 0) + 1;
    for (const c of s.captchaLoaders) captchaCount[c] = (captchaCount[c] || 0) + 1;
    for (const f of s.fingerprintMethods) fingerprintCount[f] = (fingerprintCount[f] || 0) + 1;
    for (const r of s.recommendedPatches) recommendedPatchTypes.add(r);
  }

  console.log("\n=== 汇总统计 ===");
  console.log(`绕过难度分布:`, difficultyCount);
  console.log(`\nCAPTCHA 类型分布:`);
  for (const [name, count] of Object.entries(captchaCount).sort(([, a], [, b]) => b - a)) {
    console.log(`  ${name}: ${count}`);
  }
  console.log(`\n指纹方法分布:`);
  for (const [name, count] of Object.entries(fingerprintCount).sort(([, a], [, b]) => b - a)) {
    console.log(`  ${name}: ${count}`);
  }
  console.log(`\n推荐补丁类型: ${recommendedPatchTypes.size} 种`);

  // 生成补丁建议文件
  const patchesPath = path.join(outputDir, "recommended-patches.md");
  let patchMd = [
    "# Neuvillette 针对性补丁建议",
    `\n基于 Top ${sites.length} 网站 JavaScript 深度分析`,
    "\n## 按绕过难度分组\n",
  ];

  for (const difficulty of ["extreme", "hard", "moderate", "easy"] as const) {
    const sitesAtLevel = results.filter(
      (r) => r.antiBotSummary.bypassDifficulty === difficulty
    );
    if (sitesAtLevel.length === 0) continue;
    patchMd.push(`\n### ${difficulty.toUpperCase()} (${sitesAtLevel.length} 个站点)`);
    for (const site of sitesAtLevel) {
      const s = site.antiBotSummary;
      patchMd.push(`\n- **${site.domain}** (#${site.rank})`);
      patchMd.push(`  - CAPTCHA: ${s.captchaLoaders.join(", ") || "无"}`);
      patchMd.push(`  - 指纹: ${s.fingerprintMethods.join(", ") || "无"}`);
      patchMd.push(`  - 挑战: ${s.challengeTypes.join(", ") || "无"}`);
      patchMd.push(`  - 建议:`);
      for (const rec of s.recommendedPatches) {
        patchMd.push(`    - ${rec}`);
      }
    }
  }

  fs.writeFileSync(patchesPath, patchMd.join("\n"));
  console.log(`\n补丁建议保存到: ${patchesPath}`);
}

main().catch((err) => {
  console.error("Deep analyzer failed:", err);
  process.exit(1);
});
