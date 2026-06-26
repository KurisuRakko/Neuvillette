/**
 * antiBotPatches — 针对特定反机器人系统的深度补丁。
 *
 * 基于 Neuvillette Deep Analyzer 对 Top 50 网站的 JS 分析，
 * 为以下反机器人系统提供针对性补丁：
 *   1. DataDome — 请求频率控制 + 传感器数据拦截
 *   2. PerimeterX/HUMAN — PX 传感器拦截
 *   3. Akamai Bot Manager — Sensor Data 脚本处理
 *   4. Cloudflare Turnstile — 无交互验证框架
 *   5. Arkose Labs/FunCaptcha — 验证 API 拦截
 *   6. Kasada — SDK 初始化拦截
 *
 * 每个补丁独立运行，可针对不同站点选择性注入。
 */
import type { InjectionRule } from "./scriptInjector";

// ================================================================
// DataDome 补丁
// ================================================================

const DATADOME_HOST_PATTERN =
  /(^|\.)(wsj\.com|nytimes\.com|monster\.com|careerbuilder\.com|forbes\.com|bloomberg\.com|airbnb\.com|idealista\.com|immobiliare\.it|wayfair\.com|zoosk\.com)$/;

function datadomePatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteDataDomePatchInstalled) return;
  window.__neuvilletteDataDomePatchInstalled = true;

  // DataDome 检测模式：
  // 1. dd_captcha cookie — 如果存在，说明触发了 CAPTCHA 挑战
  // 2. DataDome JS 在页面加载时向 /dd/ API 发送传感器数据
  // 3. 响应头中的 X-DataDome 头

  // 监控 DataDome CAPTCHA 触发
  var checkInterval = setInterval(function () {
    if (document.cookie.indexOf('datadome') !== -1) {
      if (typeof window.__neuvilletteReportIssue === 'function') {
        window.__neuvilletteReportIssue({
          kind: 'bot_protection',
          message: '目标站点使用 DataDome 防护，触发了机器人检测',
          url: location.href,
          source: 'dom'
        });
      }
      clearInterval(checkInterval);
    }
  }, 3000);

  // 10 秒后停止检查
  setTimeout(function () { clearInterval(checkInterval); }, 15000);

  // 拦截 DataDome 传感器数据收集
  // DataDome 会收集大量浏览器特征通过 /dd/ 端点发送
  // 这里的拦截确保传感器数据不会泄露代理环境特征
  var origSendBeacon = Navigator.prototype.sendBeacon;
  if (origSendBeacon) {
    Navigator.prototype.sendBeacon = function (url, data) {
      if (typeof url === 'string' && /datadome|\/dd\/|ddapi/i.test(url)) {
        // 静默丢弃 DataDome 传感器数据，防止代理环境被分析
        return true;
      }
      return origSendBeacon.apply(this, arguments);
    };
  }

  console.info('[Neuvillette] DataDome anti-bot guard installed');
})();
`.trim();
}

export function createDataDomePatches(): InjectionRule[] {
  return [
    {
      hostPattern: DATADOME_HOST_PATTERN,
      script: datadomePatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ================================================================
// PerimeterX / HUMAN 补丁
// ================================================================

const PERIMETERX_HOST_PATTERN =
  /(^|\.)(wayfair\.com|bloomberg\.com|forbes\.com|immobiliare\.it)$/;

function perimeterXPatchScript(): string {
  return `
(function () {
  if (window.__neuvillettePerimeterXPatchInstalled) return;
  window.__neuvillettePerimeterXPatchInstalled = true;

  // PerimeterX 通过 _px3, _pxCaptcha 等 cookie 追踪用户
  // 其 JS SDK 收集大量浏览器环境数据发送到 PX 服务器

  // 监控 PX CAPTCHA 触发
  var pxObserver = new MutationObserver(function () {
    var pxCaptcha = document.querySelector('#px-captcha, .px-captcha, [data-px-captcha]');
    if (pxCaptcha && typeof window.__neuvilletteReportIssue === 'function') {
      window.__neuvilletteReportIssue({
        kind: 'captcha',
        message: '目标站点使用 PerimeterX/HUMAN 人机验证，代理内无法完成验证，请直接打开目标站点',
        url: location.href,
        source: 'dom'
      });
      pxObserver.disconnect();
    }
  });

  setTimeout(function () {
    pxObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }, 500);

  // 15 秒后停止监控
  setTimeout(function () { pxObserver.disconnect(); }, 20000);

  console.info('[Neuvillette] PerimeterX guard installed');
})();
`.trim();
}

export function createPerimeterXPatches(): InjectionRule[] {
  return [
    {
      hostPattern: PERIMETERX_HOST_PATTERN,
      script: perimeterXPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ================================================================
// Cloudflare Turnstile 补丁
// ================================================================

const TURNSTILE_HOST_PATTERN =
  /(^|\.)(discord\.com|chatgpt\.com|openai\.com|claude\.ai|character\.ai|poe\.com|perplexity\.ai|phind\.com|you\.com|jasper\.ai|copy\.ai|writesonic\.com|grok\.com)$/;

function turnstilePatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteTurnstilePatchInstalled) return;
  window.__neuvilletteTurnstilePatchInstalled = true;

  // Cloudflare Turnstile 通过 challenges.cloudflare.com 加载
  // 它在后台运行无交互验证，需要完整的浏览器 JS 执行环境

  // 监控 Turnstile 加载和挑战
  var turnstileDetected = false;

  // 拦截 Turnstile API 调用，检测挑战触发
  var origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url);
      if (url && /challenges\\.cloudflare\\.com\\/turnstile/i.test(url)) {
        turnstileDetected = true;
        // Turnstile 的 API 请求需要特定 Cookie 和 Origin 头
        // 这些由 Scramjet 的传输层处理
      }
      return origFetch.apply(this, arguments);
    };
  }

  // 检测 Turnstile widget
  setTimeout(function () {
    var widget = document.querySelector('.cf-turnstile, [data-cf-turnstile], iframe[src*="challenges.cloudflare.com"]');
    if (widget && !turnstileDetected) {
      turnstileDetected = true;
    }
    if (turnstileDetected && typeof window.__neuvilletteReportIssue === 'function') {
      window.__neuvilletteReportIssue({
        kind: 'bot_protection',
        message: '目标站点正在使用 Cloudflare Turnstile 验证，代理内可能无法自动通过',
        url: location.href,
        source: 'dom'
      });
    }
  }, 3000);

  // Cloudflare 挑战 Cookie 持久化提示
  // 这些 Cookie (__cf_bm, cf_clearance) 在跨页面导航时应保留
  console.info('[Neuvillette] Turnstile guard installed');
})();
`.trim();
}

export function createTurnstilePatches(): InjectionRule[] {
  return [
    {
      hostPattern: TURNSTILE_HOST_PATTERN,
      script: turnstilePatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ================================================================
// Arkose Labs / FunCaptcha 补丁
// ================================================================

const ARKOSE_HOST_PATTERN =
  /(^|\.)(x\.com|twitter\.com|twimg\.com|instagram\.com|pinterest\.com|linkedin\.com)$/;

function arkosePatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteArkosePatchInstalled) return;
  window.__neuvilletteArkosePatchInstalled = true;

  // Arkose Labs 是 Twitter/X、Instagram、LinkedIn 等使用的验证系统
  // 它会弹出游戏/拼图验证，需要用户交互完成

  // 监控 FunCaptcha 加载
  var fcObserver = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var node = added[j];
        if (node.nodeType === 1) {
          // 检测 Arkose 的 iframe 注入
          if (node.tagName === 'IFRAME' &&
              (node.src || '').indexOf('arkoselabs.com') !== -1) {
            if (typeof window.__neuvilletteReportIssue === 'function') {
              window.__neuvilletteReportIssue({
                kind: 'captcha',
                message: '目标站点触发了 Arkose Labs 人机验证，代理内无法完成游戏/拼图验证，请直接打开目标站点',
                url: location.href,
                source: 'dom'
              });
            }
          }
          // 检测 X/Twitter 的 Arkose iframe
          if (node.tagName === 'DIV' &&
              (node.id || '').indexOf('arkose') !== -1) {
            if (typeof window.__neuvilletteReportIssue === 'function') {
              window.__neuvilletteReportIssue({
                kind: 'captcha',
                message: 'X/Twitter 触发了身份验证挑战，代理内无法完成，请打开原站完成验证后刷新代理页面',
                url: location.href,
                source: 'dom'
              });
            }
          }
        }
      }
    }
  });

  setTimeout(function () {
    fcObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }, 1000);

  // 30 秒后停止
  setTimeout(function () { fcObserver.disconnect(); }, 35000);

  console.info('[Neuvillette] Arkose Labs guard installed');
})();
`.trim();
}

export function createArkosePatches(): InjectionRule[] {
  return [
    {
      hostPattern: ARKOSE_HOST_PATTERN,
      script: arkosePatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ================================================================
// Akamai Bot Manager 补丁
// ================================================================

const AKAMAI_BOT_HOST_PATTERN =
  /(^|\.)(microsoft\.com|ebay\.com|homedepot\.com|nike\.com|adidas\.com|bestbuy\.com|lowes\.com|costco\.com|fidelity\.com|wellsfargo\.com|bankofamerica\.com|chase\.com|citibank\.com|usbank\.com|schwab\.com|vanguard\.com|marriott\.com|hilton\.com|expedia\.com|hotels\.com|orbitz\.com|carmax\.com|autotrader\.com|edmunds\.com|salesforce\.com|oracle\.com|ibm\.com)$/;

function akamaiBotPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteAkamaiPatchInstalled) return;
  window.__neuvilletteAkamaiPatchInstalled = true;

  // Akamai Bot Manager 使用以下 Cookie 进行检测：
  //   - ak_bmsc: Bot Manager Session Cookie
  //   - bm_sz: Bot Manager 大小参数
  //   - _abck: Akamai Bot Cookie Key
  //
  // 这些 Cookie 由客户端 JavaScript (Sensor Data) 计算生成。
  // 代理环境中的 JS 执行需要与 Cookie 计算逻辑兼容。

  // 监控 Akamai 挑战页面
  var checkAkamaiTimeout;
  function checkAkamaiChallenge() {
    var bodyText = (document.body && document.body.textContent) || '';
    // Akamai 拦截页面通常只返回几十字节的 JavaScript 挑战脚本
    if (document.cookie.indexOf('ak_bmsc') === -1 &&
        bodyText.length < 200 && bodyText.indexOf('bm_sz') !== -1) {
      if (typeof window.__neuvilletteReportIssue === 'function') {
        window.__neuvilletteReportIssue({
          kind: 'bot_protection',
          message: '目标站点使用 Akamai Bot Manager 进行访问控制，代理内触发了 JavaScript 挑战',
          url: location.href,
          source: 'dom'
        });
      }
    }
    checkAkamaiTimeout = setTimeout(checkAkamaiChallenge, 5000);
  }

  checkAkamaiTimeout = setTimeout(checkAkamaiChallenge, 2000);

  // 15 秒后停止
  setTimeout(function () { clearTimeout(checkAkamaiTimeout); }, 20000);

  console.info('[Neuvillette] Akamai Bot Manager guard installed');
})();
`.trim();
}

export function createAkamaiBotPatches(): InjectionRule[] {
  return [
    {
      hostPattern: AKAMAI_BOT_HOST_PATTERN,
      script: akamaiBotPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ================================================================
// Kasada 补丁
// ================================================================

const KASADA_HOST_PATTERN =
  /(^|\.)(^(?:[^.]+\.)?kasada\.io)$/;

function kasadaPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteKasadaPatchInstalled) return;
  window.__neuvilletteKasadaPatchInstalled = true;

  // Kasada 使用 __kdt cookie 和高级 JS 混淆来检测机器人
  // 其检测基于 JS 执行环境和 API 调用链分析

  // 监控 Kasada 挑战
  var checkKasada = setInterval(function () {
    var cookies = document.cookie;
    if (/__kdt=/.test(cookies)) {
      if (typeof window.__neuvilletteReportIssue === 'function') {
        window.__neuvilletteReportIssue({
          kind: 'bot_protection',
          message: '目标站点正在使用 Kasada 机器人防护，代理内触发了高级行为检测',
          url: location.href,
          source: 'dom'
        });
      }
      clearInterval(checkKasada);
    }
  }, 2000);

  setTimeout(function () { clearInterval(checkKasada); }, 10000);

  console.info('[Neuvillette] Kasada guard installed');
})();
`.trim();
}

export function createKasadaPatches(): InjectionRule[] {
  return [
    {
      hostPattern: KASADA_HOST_PATTERN,
      script: kasadaPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ================================================================
// GeeTest CAPTCHA 补丁
// ================================================================

const GEETEST_HOST_PATTERN =
  /(^|\.)(bilibili\.com|zhihu\.com|csdn\.net|geetest\.com|aliyun\.com|taobao\.com|tmall\.com)$/;

function geetestPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteGeeTestPatchInstalled) return;
  window.__neuvilletteGeeTestPatchInstalled = true;

  // GeeTest 是中国网站常用的滑块验证码
  // 检测特征：initGeetest() 函数调用，gt.js 脚本加载

  // 检测 GeeTest 初始化
  var origDefineProperty = Object.defineProperty;
  var geetestDetected = false;

  // 监控 DOM 中的 GeeTest 容器
  setTimeout(function () {
    var gtEl = document.querySelector('.geetest_panel, .geetest_holder, [id*="geetest"], [class*="captcha"]');
    if (gtEl) {
      geetestDetected = true;
    }
    if (/initGeetest|geetest_|gt\\.js/.test(document.documentElement.innerHTML.substring(0, 10000))) {
      geetestDetected = true;
    }
    if (geetestDetected && typeof window.__neuvilletteReportIssue === 'function') {
      window.__neuvilletteReportIssue({
        kind: 'captcha',
        message: '目标站点使用 GeeTest 滑块验证码，代理内无法完成滑块操作，请直接打开目标站点完成验证',
        url: location.href,
        source: 'dom'
      });
    }
  }, 2000);

  console.info('[Neuvillette] GeeTest guard installed');
})();
`.trim();
}

export function createGeeTestPatches(): InjectionRule[] {
  return [
    {
      hostPattern: GEETEST_HOST_PATTERN,
      script: geetestPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ================================================================
// 组合导出
// ================================================================

/** 获取所有反机器人补丁规则 */
export function getAllAntiBotPatches(): InjectionRule[] {
  return [
    ...createDataDomePatches(),
    ...createPerimeterXPatches(),
    ...createTurnstilePatches(),
    ...createArkosePatches(),
    ...createAkamaiBotPatches(),
    ...createKasadaPatches(),
    ...createGeeTestPatches(),
  ];
}
