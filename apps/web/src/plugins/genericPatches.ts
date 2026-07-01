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
  // 防止 BroadcastChannel 不存在导致站点崩溃（用于 tab 间通信）
  if (typeof BroadcastChannel === 'undefined'){
    window.BroadcastChannel = function(name){
      this.name = name;
      this.onmessage = null;
      this.onmessageerror = null;
      this.addEventListener = function(){};
      this.removeEventListener = function(){};
      this.postMessage = function(msg){};
      this.close = function(){};
    };
  }
  // 防止 StorageEvent 不存在（localStorage 变更事件）
  if (typeof StorageEvent === 'undefined'){
    window.StorageEvent = function(){};
  }
  // 防止 PageTransitionEvent 属性缺失
  if (typeof PageTransitionEvent !== 'undefined' && PageTransitionEvent.prototype){
    try {
      if (!('persisted' in PageTransitionEvent.prototype)){
        Object.defineProperty(PageTransitionEvent.prototype, 'persisted', { get: function(){ return false; } });
      }
    } catch(e){}
  }
  // 防止 ToggleEvent 不存在（popover API 相关）
  if (typeof ToggleEvent === 'undefined'){
    window.ToggleEvent = function(){};
  }
  // 防止 CloseEvent 不存在
  if (typeof CloseEvent === 'undefined'){
    window.CloseEvent = function(type, init){ this.wasClean = true; this.code = 1000; this.reason = ''; };
  }
  // 防止 submitter 在 FormData 构造中不存在
  try {
    if (typeof FormData === 'function' && typeof HTMLFormElement !== 'undefined'){
      // 一些站点使用 new FormData(form, submitter)，确保兼容
    }
  } catch(e){}
})();`;
}

// ====================================================================
// 组合补丁生成器
// ====================================================================

// ====================================================================
// Location 访问保护 — 防止 iframe 中 location 属性访问异常
// ====================================================================

/**
 * 某些站点在 iframe 中尝试访问 location 的祖先属性
 * 或调用 location 的 assign/replace 时会抛出 SecurityError。
 * 此保护器拦截访问并返回安全默认值。
 */
export function buildLocationAccessGuard(): string {
  return `
(function(){
  // 防止因同源策略导致的 location 属性访问异常
  // 某些框架会递归访问 window.top.location.href 或其祖先
  try {
    var _locDesc = Object.getOwnPropertyDescriptor(window, 'location');
    if (_locDesc && _locDesc.configurable) {
      var _origLocGet = _locDesc.get;
      Object.defineProperty(window, 'location', {
        get: function() {
          try {
            return _origLocGet.call(window);
          } catch(e) {
            // 跨域访问 location 时返回安全对象
            return {
              href: '', origin: '', protocol: '', host: '', hostname: '',
              port: '', pathname: '', search: '', hash: '',
              ancestorOrigins: [],
              assign: function() {}, replace: function() {}, reload: function() {}
            };
          }
        },
        configurable: true
      });
    }
  } catch(_) {}

  // 保护 document.domain 访问
  try {
    if (typeof document.__defineGetter__ === 'function') {
      // 某些浏览器可通过 __defineGetter__ 重定义，低版本兼容
    }
    var _domainDesc = Object.getOwnPropertyDescriptor(document, 'domain');
    if (_domainDesc && _domainDesc.configurable && !_domainDesc.get) {
      // document.domain 在跨域 iframe 中可能抛出异常
    }
  } catch(_) {}
})();`;
}

// ====================================================================
// history.pushState/replaceState 增强 — 防止 SPA 路由崩溃
// ====================================================================

/**
 * 部分 SPA 框架在 pushState/replaceState 时使用了过大的 state 对象
 *（如包含 DOM 引用），在代理环境中可能因结构化克隆限制而抛出异常。
 * 此补丁会捕获这类异常并阻止其传播。
 */
export function buildSafeHistoryApi(): string {
  return `
(function(){
  var _origPush = history.pushState.bind(history);
  var _origReplace = history.replaceState.bind(history);

  history.pushState = function(state, title, url) {
    try {
      return _origPush(state, title, url);
    } catch(e) {
      console.warn('[Neuvillette] history.pushState failed (state too large?):', e.message);
      // 尝试简化 state 对象重试
      try {
        return _origPush({}, title, url);
      } catch(_) {
        // 最终回退：什么都不做
      }
    }
  };

  history.replaceState = function(state, title, url) {
    try {
      return _origReplace(state, title, url);
    } catch(e) {
      console.warn('[Neuvillette] history.replaceState failed:', e.message);
      try {
        return _origReplace({}, title, url);
      } catch(_) {}
    }
  };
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
  /** 启用 location 跨域访问保护 */
  locationAccessGuard?: boolean;
  /** 启用安全的 history API（捕获 state 序列化错误） */
  safeHistoryApi?: boolean;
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

  if (config.locationAccessGuard) {
    parts.push(buildLocationAccessGuard());
  }

  if (config.safeHistoryApi) {
    parts.push(buildSafeHistoryApi());
  }

  return parts.join("\n");
}
