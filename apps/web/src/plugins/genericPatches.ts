/**
 * genericPatches — 通用站点兼容补丁工具库。
 *
 * 从 sitePatches.ts 和 youtubePatches.ts 中提取可复用的补丁模式：
 *   - caughtErrorNoiseFilter: 捕获异常噪声过滤器
 *   - loginWallDetector: 登录墙检测器
 *   - formActionFixer: 表单 action 修正器
 *   - navigationBridge: 同源导航桥接器
 *
 * 这些工具函数可被 sitePatches.ts 中的站点补丁复用，
 * 也可直接用于生成通用补丁规则。
 */
// CompatibilityIssueKind 类型从 ../compatibility 导入，但本文件的补丁生成器
// 返回字符串脚本，不直接引用 TypeScript 类型，因此省略导入以避免跨目录引用。

// ====================================================================
// 捕获异常噪声过滤器
// ====================================================================

export interface CaughtErrorNoiseRule {
  /** 在错误消息中匹配的正则（支持多个交替模式） */
  pattern: RegExp;
  /** 人类可读的说明（仅用于注释） */
  description: string;
}

/**
 * 生成拦截 console.warn/console.error/$scramerr 的脚本片段，
 * 用于抑制目标站点已知的无害捕获异常。
 *
 * 用法示例：
 *   const noiseScript = buildCaughtErrorNoiseFilter([
 *     { pattern: /json parse/i, description: "JSON 解析探测" },
 *     { pattern: /illegal invocation/i, description: "非法调用探测" },
 *   ]);
 */
export function buildCaughtErrorNoiseFilter(rules: CaughtErrorNoiseRule[]): string {
  if (rules.length === 0) return "";

  const serialized = JSON.stringify(rules.map((r) => ({
    pattern: r.pattern.source,
    flags: r.pattern.flags,
  })));

  return `
(function(){
  var __noiseRules = ${serialized}.map(function(r){
    return new RegExp(r.pattern, r.flags);
  });
  var __isNoise = function(args){
    for (var i = 0; i < args.length; i++){
      var arg = args[i];
      if (typeof arg === 'string' || (arg && arg.message)){
        var msg = typeof arg === 'string' ? arg : String(arg.message || '');
        for (var j = 0; j < __noiseRules.length; j++){
          if (__noiseRules[j].test(msg)) return true;
        }
      }
    }
    return false;
  };

  var __origWarn = console.warn;
  console.warn = function(){
    if (__isNoise(arguments)) return;
    return __origWarn.apply(console, arguments);
  };

  var __origError = console.error;
  console.error = function(){
    if (__isNoise(arguments)) return;
    return __origError.apply(console, arguments);
  };

  if (typeof window.$scramerr === 'function'){
    var __origScramerr = window.$scramerr;
    window.$scramerr = function(){
      if (__isNoise(arguments)) return;
      return __origScramerr.apply(window, arguments);
    };
  }
})();`;
}

// ====================================================================
// 登录墙检测器
// ====================================================================

export interface LoginWallSelector {
  /** CSS 选择器 */
  selector: string;
  /** 可选：匹配后检查文本内容 */
  textMatch?: string;
}

export interface LoginWallConfig {
  /** DOM 选择器列表，任意匹配即触发 */
  selectors?: LoginWallSelector[];
  /** body 文本中检测的字符串列表 */
  bodyTextPatterns?: string[];
  /** 延迟检测时间（毫秒），用于 SPA 渲染后检测 */
  detectionDelayMs?: number;
  /** 二次检测时间（毫秒），用于 SPA 导航后检测 */
  secondPassDelayMs?: number;
  /** 目标站点名称（用于报告消息） */
  siteName: string;
}

/**
 * 生成通用的登录墙检测脚本。
 * 在页面加载后检查 DOM 中是否存在登录/注册相关元素，
 * 如果发现则向壳层报告 login_required 兼容问题。
 */
export function buildLoginWallDetector(config: LoginWallConfig): string {
  const selectors = config.selectors ?? [];
  const bodyTexts = config.bodyTextPatterns ?? [];
  const delay = config.detectionDelayMs ?? 1500;
  const secondDelay = config.secondPassDelayMs ?? 30000;

  const serializedSelectors = JSON.stringify(selectors);
  const serializedBodyTexts = JSON.stringify(bodyTexts);
  const safeSiteName = JSON.stringify(config.siteName);

  if (selectors.length === 0 && bodyTexts.length === 0) return "";

  return `
(function(){
  var __selectors = ${serializedSelectors};
  var __bodyTexts = ${serializedBodyTexts};
  var __siteName = ${safeSiteName};
  var __reported = false;

  function __detectLoginWall(){
    if (__reported) return true;

    // 检查 DOM 选择器
    for (var i = 0; i < __selectors.length; i++){
      var rule = __selectors[i];
      var el = document.querySelector(rule.selector);
      if (el){
        if (!rule.textMatch || el.textContent && el.textContent.indexOf(rule.textMatch) !== -1){
          __reported = true;
          return true;
        }
      }
    }

    // 检查 body 文本
    if (__bodyTexts.length > 0){
      var bodyText = (document.body && document.body.textContent) || '';
      var lowerBody = bodyText.toLowerCase();
      for (var j = 0; j < __bodyTexts.length; j++){
        if (lowerBody.indexOf(__bodyTexts[j].toLowerCase()) !== -1){
          __reported = true;
          return true;
        }
      }
    }

    return false;
  }

  function __report(){
    if (typeof window.__neuvilletteReportIssue === 'function'){
      window.__neuvilletteReportIssue({
        kind: "login_required",
        message: __siteName + " 需要登录才能继续访问，请在弹出窗口中登录后刷新页面",
        url: location.href,
        source: "dom"
      });
    }
  }

  // 第一轮检测：页面初始渲染后
  setTimeout(function(){
    if (__detectLoginWall()) __report();
  }, ${delay});

  // 第二轮检测：SPA 导航后
  setTimeout(function(){
    if (__detectLoginWall()) __report();
  }, ${secondDelay});
})();`;
}

// ====================================================================
// 表单 action 修正器
// ====================================================================

/**
 * 生成修正表单 action 为绝对路径的脚本。
 * 服务端渲染的页面可能使用相对 action 路径，
 * 在代理 iframe 中会解析到代理源而非目标源。
 */
export function buildFormActionFixer(hostPattern: string): string {
  return `
(function(){
  var __hostPattern = ${JSON.stringify(hostPattern)};

  function __fixFormActions(){
    var forms = document.querySelectorAll('form[action]');
    for (var i = 0; i < forms.length; i++){
      var form = forms[i];
      var action = form.getAttribute('action');
      if (!action) continue;
      try {
        var absUrl = new URL(action, window.__neuvilletteTargetOrigin || location.origin);
        form.action = absUrl.href;
      } catch(e){}
    }
  }

  // 初始修复
  if (document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', __fixFormActions);
  } else {
    __fixFormActions();
  }

  // 动态添加的表单也修复
  var __observer = new MutationObserver(function(mutations){
    for (var i = 0; i < mutations.length; i++){
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++){
        if (added[j].nodeType === 1){
          if (added[j].tagName === 'FORM' && added[j].hasAttribute('action')){
            try {
              var absUrl = new URL(added[j].getAttribute('action'), window.__neuvilletteTargetOrigin || location.origin);
              added[j].action = absUrl.href;
            } catch(e){}
          }
        }
      }
    }
  });
  __observer.observe(document.documentElement, { childList: true, subtree: true });
})();`;
}

// ====================================================================
// 通用 CAPTCHA/reCAPTCHA 容器检测器
// ====================================================================

/**
 * 检测页面中是否存在已知的 CAPTCHA 容器元素，
 * 如果发现则向壳层报告 captcha 兼容问题。
 */
export function buildCaptchaDetector(): string {
  return `
(function(){
  var __captchaSelectors = [
    '#g-recaptcha', '.g-recaptcha', '[data-sitekey]',
    '#h-captcha', '.h-captcha',
    '#cf-turnstile', '.cf-turnstile',
    '#px-captcha', '.px-captcha',
    '#funcaptcha', '.funcaptcha',
    'iframe[src*="recaptcha"]', 'iframe[src*="hcaptcha"]',
    'iframe[src*="challenges.cloudflare.com"]',
    'script[src*="recaptcha/api.js"]',
    'script[src*="hcaptcha.com"]',
    'script[src*="challenges.cloudflare.com/turnstile"]'
  ];
  var __reported = false;

  function __check(){
    if (__reported) return;
    for (var i = 0; i < __captchaSelectors.length; i++){
      if (document.querySelector(__captchaSelectors[i])){
        __reported = true;
        if (typeof window.__neuvilletteReportIssue === 'function'){
          window.__neuvilletteReportIssue({
            kind: "captcha",
            message: "目标站点包含人机验证 (CAPTCHA)，代理内可能无法完成验证",
            url: location.href,
            source: "dom"
          });
        }
        return;
      }
    }
  }

  // 多次检测以适应 SPA 延迟渲染
  [2000, 5000, 15000].forEach(function(ms){
    setTimeout(__check, ms);
  });

  // MutationObserver 持续监控
  var __mo = new MutationObserver(function(){
    __check();
  });
  setTimeout(function(){
    __mo.observe(document.documentElement, { childList: true, subtree: true });
  }, 1000);
})();`;
}

// ====================================================================
// 被禁止的 API 调用拦截器（防止因 API 不存在而崩溃）
// ====================================================================

/**
 * 拦截对可能被代理环境禁用的浏览器 API 的调用，
 * 防止站点因 API 不可用而崩溃。
 * 例如：navigator.mediaDevices.getUserMedia、RTCPeerConnection 等。
 */
export function buildBlockedApiGuard(): string {
  return `
(function(){
  // 安全地存根化可能被代理拦截的 API
  if (typeof WebSocket === 'undefined'){
    window.WebSocket = function(){ throw new Error('WebSocket not available in proxy context'); };
  }
  // 防止 navigator.mediaDevices 不存在导致站点崩溃
  if (!navigator.mediaDevices){
    try {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: function(){ return Promise.reject(new Error('Not supported')); },
          enumerateDevices: function(){ return Promise.resolve([]); },
          getDisplayMedia: function(){ return Promise.reject(new Error('Not supported')); }
        },
        configurable: true, writable: true
      });
    } catch(e){}
  }
  // 防止 navigator.permissions 不存在导致站点崩溃
  if (!navigator.permissions){
    try {
      Object.defineProperty(navigator, 'permissions', {
        value: {
          query: function(){ return Promise.resolve({ state: 'denied', onchange: null }); }
        },
        configurable: true, writable: true
      });
    } catch(e){}
  }
})();`;
}

// ====================================================================
// 组合补丁生成器
// ====================================================================

export interface GenericPatchConfig {
  loginWall?: LoginWallConfig;
  caughtErrorRules?: CaughtErrorNoiseRule[];
  fixFormActions?: boolean;
  detectCaptcha?: boolean;
  blockedApiGuard?: boolean;
}

/**
 * 根据配置生成一个组合的通用补丁脚本。
 * 所有启用的功能合并为一个脚本注入，减少注入点数量。
 */
export function buildGenericPatchScript(config: GenericPatchConfig): string {
  const parts: string[] = [];

  if (config.blockedApiGuard) {
    parts.push(buildBlockedApiGuard());
  }

  if (config.caughtErrorRules && config.caughtErrorRules.length > 0) {
    parts.push(buildCaughtErrorNoiseFilter(config.caughtErrorRules));
  }

  if (config.loginWall) {
    parts.push(buildLoginWallDetector(config.loginWall));
  }

  if (config.detectCaptcha) {
    parts.push(buildCaptchaDetector());
  }

  if (config.fixFormActions) {
    parts.push(buildFormActionFixer(".*"));
  }

  return parts.join("\n");
}
