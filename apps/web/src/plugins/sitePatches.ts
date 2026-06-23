/**
 * sitePatches — 站点补丁脚本生成器。
 *
 * 为 YouTube、X/Twitter、AO3、DuckDuckGo 提供轻量内联补丁脚本，
 * 作为 InjectionRule 接入 ScriptInjectorPlugin，不写进主框架逻辑。
 *
 * 每个 create*Patches 函数返回 InjectionRule[]，
 * 包含 hostPattern、内联 script、注入位置和时机。
 *
 * 补丁脚本通过 window.__neuvilletteReportIssue 向壳层报告兼容问题，
 * 该函数由 scriptInjector.ts 在注入规则前设置。
 */
import type { InjectionRule } from "./scriptInjector";

// ============ DuckDuckGo 补丁 ============

const DUCKDUCKGO_HOST_PATTERN = /(^|\.)duckduckgo\.com$/;

function duckDuckGoPatchScript(): string {
	return `
(function () {
  if (window.__neuvilletteDuckDuckGoBrandPatchInstalled) return;
  window.__neuvilletteDuckDuckGoBrandPatchInstalled = true;

  var BRAND = 'Neuvillette';

  function replaceBrand(value) {
    return typeof value === 'string'
      ? value.replace(/DuckDuckGo/g, BRAND)
      : value;
  }

  function patchElement(element) {
    if (!element) return;

    if (element.classList && element.classList.contains('header')) {
      if (element.textContent !== BRAND) {
        element.textContent = BRAND;
      }
    }

    var attributes = ['title', 'aria-label', 'alt', 'placeholder', 'value'];
    for (var i = 0; i < attributes.length; i++) {
      var name = attributes[i];
      if (element.hasAttribute && element.hasAttribute(name)) {
        var currentValue = element.getAttribute(name);
        var nextValue = replaceBrand(currentValue);
        if (nextValue !== currentValue) {
          element.setAttribute(name, nextValue);
        }
      }
    }
  }

  function patchTextNode(node) {
    if (!node || node.nodeType !== 3) return;

    var parent = node.parentElement;
    if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/i.test(parent.tagName)) {
      return;
    }

    var currentValue = node.nodeValue || '';
    var nextValue = replaceBrand(currentValue);
    if (nextValue !== currentValue) {
      node.nodeValue = nextValue;
    }
  }

  function markHiddenAd(element) {
    if (!element || !element.style) return;
    element.setAttribute('data-neuvillette-ad-hidden', '1');
    element.style.setProperty('display', 'none', 'important');
  }

  function isNumberedResultRow(row) {
    var text = (row && (row.innerText || row.textContent) || '').trim();
    return /^\\d+\\.\\s+/.test(text);
  }

  function hideSponsoredResult(element) {
    if (!element) return;

    var row = element.closest && element.closest('tr');
    if (row) {
      var current = row;
      var hiddenCount = 0;

      while (current && hiddenCount < 8) {
        if (hiddenCount > 0 && isNumberedResultRow(current)) break;

        markHiddenAd(current);
        hiddenCount += 1;
        current = current.nextElementSibling;
      }
      return;
    }

    var fallback = element.closest && element.closest('article, li, .result, [class*="result"], div, table');
    if (fallback && fallback !== document.body && fallback !== document.documentElement) {
      markHiddenAd(fallback);
    }
  }

  function patchSponsoredResults(root) {
    if (!root) return;

    // DuckDuckGo Lite 广告结果会带 Sponsored link 文案；这里隐藏整条结果块。
    if (root.nodeType === 3) {
      if (/Sponsored\\s+link/i.test(root.nodeValue || '')) {
        hideSponsoredResult(root.parentElement);
      }
      return;
    }

    if (root.nodeType !== 1) return;

    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var textNode = walker.nextNode();
    while (textNode) {
      if (/Sponsored\\s+link/i.test(textNode.nodeValue || '')) {
        hideSponsoredResult(textNode.parentElement);
      }
      textNode = walker.nextNode();
    }
  }

  function patchTree(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      patchTextNode(root);
      return;
    }
    if (root.nodeType !== 1) return;

    patchElement(root);

    var brandedElements = root.querySelectorAll
      ? root.querySelectorAll('.header, [title*="DuckDuckGo"], [aria-label*="DuckDuckGo"], [alt*="DuckDuckGo"], [placeholder*="DuckDuckGo"], [value*="DuckDuckGo"]')
      : [];
    for (var i = 0; i < brandedElements.length; i++) {
      patchElement(brandedElements[i]);
    }

    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var textNode = walker.nextNode();
    while (textNode) {
      patchTextNode(textNode);
      textNode = walker.nextNode();
    }
  }

  function patchDuckDuckGoBrand() {
    var nextTitle = replaceBrand(document.title);
    if (nextTitle !== document.title) {
      document.title = nextTitle;
    }

    var metaDescription = document.querySelector('meta[name="description"]');
    if (metaDescription) {
      patchElement(metaDescription);
      var currentDescription = metaDescription.getAttribute('content');
      var nextDescription = replaceBrand(currentDescription);
      if (nextDescription !== currentDescription) {
        metaDescription.setAttribute('content', nextDescription);
      }
    }

    var searchLink = document.querySelector('link[rel="search"][title]');
    if (searchLink) {
      patchElement(searchLink);
    }

    patchTree(document.documentElement);
    patchSponsoredResults(document.documentElement);
  }

  // DuckDuckGo Lite 的 logo 是普通 DOM 文本；初始化和后续替换都走同一逻辑。
  patchDuckDuckGoBrand();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', patchDuckDuckGoBrand, { once: true });
  }

  new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      if (mutations[i].type === 'characterData') {
        patchTextNode(mutations[i].target);
        patchSponsoredResults(mutations[i].target);
        continue;
      }

      var nodes = mutations[i].addedNodes;
      for (var j = 0; j < nodes.length; j++) {
        patchTree(nodes[j]);
        patchSponsoredResults(nodes[j]);
      }
    }
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true
  });
})();
`.trim();
}

export function createDuckDuckGoPatches(): InjectionRule[] {
	return [
		{
			hostPattern: DUCKDUCKGO_HOST_PATTERN,
			script: duckDuckGoPatchScript(),
			position: "head",
			timing: "immediate",
		},
	];
}

// ============ AO3 补丁 ============

const AO3_HOST_PATTERN = /(^|\.)(archiveofourown\.org|ao3\.org)$/;

function ao3PatchScript(): string {
	return `
(function () {
  if (window.__neuvilletteAo3PatchesInstalled) return;
  window.__neuvilletteAo3PatchesInstalled = true;

  var baseUrl = window.location.origin;
  var runtimeIssueReported = false;

  function reportAo3RuntimeIssue(message) {
    if (runtimeIssueReported) return;
    runtimeIssueReported = true;
    if (typeof window.__neuvilletteReportIssue !== 'function') return;
    try {
      window.__neuvilletteReportIssue({
        kind: 'render_failed',
        message: message,
        url: window.location && window.location.href
      });
    } catch (_) {}
  }

  function stringifyLogArgument(value) {
    if (typeof value === 'string') return value;
    if (value && typeof value.stack === 'string') return value.stack;
    if (value && typeof value.message === 'string') return value.message;
    try {
      return String(value);
    } catch (_) {
      return '';
    }
  }

  function isKnownLegacyJQueryNoise(args) {
    var text = '';
    for (var i = 0; i < args.length; i++) {
      text += ' ' + stringifyLogArgument(args[i]);
    }

    return /childNodes/i.test(text) &&
      /(ajax\\.googleapis\\.com(?:\\/|%2F)ajax(?:\\/|%2F)libs(?:\\/|%2F)jquery(?:\\/|%2F)1\\.9\\.0|jquery(?:\\/|%2F)1\\.9\\.0(?:\\/|%2F)jquery\\.min\\.js)/i.test(text);
  }

  function installLegacyScramjetErrorFilter() {
    if (typeof window.$scramerr !== 'function') return;
    if (window.$scramerr.__neuvilletteAo3NoiseFilter) return;

    var originalScramError = window.$scramerr;
    function filteredScramError() {
      // AO3 的 jQuery 1.9 会触发一个已捕获的 childNodes 能力探测异常；
      // Scramjet 会额外打印它。只过滤这条已知探测噪声，真实错误继续输出。
      if (isKnownLegacyJQueryNoise(arguments)) return;
      return originalScramError.apply(this, arguments);
    }

    try {
      Object.defineProperty(filteredScramError, '__neuvilletteAo3NoiseFilter', {
        value: true
      });
      window.$scramerr = filteredScramError;
    } catch (_) {}
  }

  function installLegacyCaughtErrorNoiseFilter() {
    if (!window.console || window.console.__neuvilletteAo3NoiseFilter) return;

    var originalWarn = window.console.warn;
    var originalError = window.console.error;

    if (typeof originalWarn === 'function') {
      window.console.warn = function () {
        if (isKnownLegacyJQueryNoise(arguments)) return;
        return originalWarn.apply(this, arguments);
      };
    }

    if (typeof originalError === 'function') {
      window.console.error = function () {
        if (isKnownLegacyJQueryNoise(arguments)) return;
        return originalError.apply(this, arguments);
      };
    }

    try {
      Object.defineProperty(window.console, '__neuvilletteAo3NoiseFilter', {
        value: true
      });
    } catch (_) {}
  }

  function installLegacyFunctionToStringGuard() {
    var currentToString = Function.prototype.toString;
    if (currentToString && currentToString.__neuvilletteAo3SafeToString) return;

    var objectToString = Object.prototype.toString;

    function fallbackFunctionSource(value) {
      var name = '';
      try {
        name = value && value.name ? ' ' + value.name : '';
      } catch (_) {}
      return 'function' + name + '() { [native code] }';
    }

    function shouldUseFallbackFunctionSource(source) {
      return !source || /^\\s*function\\s+proxy\\b/.test(source);
    }

    function safeFunctionToString() {
      if (typeof this !== 'function') {
        try {
          return objectToString.call(this);
        } catch (_) {
          return '[object Object]';
        }
      }

      // AO3 的 jQuery 1.9/Sizzle 会用 toString 做原生能力探测。
      // 先保留真实函数源码，避免 Scramjet 的 Function 代理把动态函数误当成 native code 重写。
      try {
        var source = currentToString.call(this);
        if (!shouldUseFallbackFunctionSource(source)) {
          return source;
        }
      } catch (_) {}

      // Scramjet 包装过的函数可能只暴露 proxy 外壳；这类函数再回退成旧库期望的原生形状。
      return fallbackFunctionSource(this);
    }

    try {
      Object.defineProperty(safeFunctionToString, '__neuvilletteAo3SafeToString', {
        value: true
      });
      Object.defineProperty(Function.prototype, 'toString', {
        value: safeFunctionToString,
        configurable: true,
        writable: true
      });
    } catch (_) {}
  }

  function installLegacySelectorProbeGuard() {
    if (typeof Element === 'undefined' || !Element.prototype) return;
    if (Element.prototype.__neuvilletteAo3SelectorProbeGuard) return;

    function isLegacyJQueryProbe(selector) {
      return selector === '*,:x' || selector === "[s!='']:x";
    }

    var nativeQuerySelectorAll = Element.prototype.querySelectorAll;
    if (typeof nativeQuerySelectorAll === 'function') {
      Element.prototype.querySelectorAll = function (selector) {
        // jQuery 1.9 会故意提交无效 selector 来检测浏览器缺陷；代理会把异常打到控制台。
        // 对 AO3 直接给这些探测返回空结果，正常 selector 仍交给浏览器处理。
        if (isLegacyJQueryProbe(selector)) return [];
        return nativeQuerySelectorAll.apply(this, arguments);
      };
    }

    var matchNames = [
      'matches',
      'webkitMatchesSelector',
      'mozMatchesSelector',
      'msMatchesSelector'
    ];
    for (var i = 0; i < matchNames.length; i++) {
      var name = matchNames[i];
      var nativeMatch = Element.prototype[name];
      if (typeof nativeMatch !== 'function') continue;

      Element.prototype[name] = (function (originalMatch) {
        return function (selector) {
          if (isLegacyJQueryProbe(selector)) return false;
          return originalMatch.apply(this, arguments);
        };
      })(nativeMatch);
    }

    try {
      Object.defineProperty(Element.prototype, '__neuvilletteAo3SelectorProbeGuard', {
        value: true
      });
    } catch (_) {}
  }

  function ensureAo3JQueryAlias() {
    if (typeof window.$j === 'function') return true;
    if (typeof window.jQuery !== 'function') return false;

    try {
      window.$j = typeof window.jQuery.noConflict === 'function'
        ? window.jQuery.noConflict()
        : window.jQuery;
      return typeof window.$j === 'function';
    } catch (_) {
      try {
        window.$j = window.jQuery;
        return typeof window.$j === 'function';
      } catch (__) {
        return false;
      }
    }
  }

  function verifyAo3Runtime() {
    if (ensureAo3JQueryAlias()) return;
    reportAo3RuntimeIssue('AO3 的 jQuery 运行时未能初始化，部分菜单、过滤器和弹窗可能无法使用');
  }

  installLegacyScramjetErrorFilter();
  installLegacyCaughtErrorNoiseFilter();
  installLegacyFunctionToStringGuard();
  installLegacySelectorProbeGuard();

  // 修正相对路径的表单 action（AO3 的搜索/过滤表单可能使用相对路径，
  // 在代理 iframe 中会解析到代理源而非 AO3 源）
  function fixFormAction(form) {
    if (!form || !form.action) return;
    try {
      var actionUrl = new URL(form.action, baseUrl);
      if (actionUrl.origin !== baseUrl) {
        form.action = baseUrl + actionUrl.pathname + actionUrl.search;
      }
    } catch (_) {}
  }

  // 修正所有表单
  document.addEventListener('DOMContentLoaded', function () {
    var forms = document.querySelectorAll('form');
    for (var i = 0; i < forms.length; i++) {
      fixFormAction(forms[i]);
    }
    // 动态添加的表单也处理
    new MutationObserver(function (mutations) {
      for (var j = 0; j < mutations.length; j++) {
        var added = mutations[j].addedNodes;
        for (var k = 0; k < added.length; k++) {
          var node = added[k];
          if (node.nodeType === 1) {
            if (node.tagName === 'FORM') fixFormAction(node);
            var childForms = node.querySelectorAll ? node.querySelectorAll('form') : [];
            for (var l = 0; l < childForms.length; l++) fixFormAction(childForms[l]);
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }, { once: true });

  // 修正分页链接：AO3 的 ?page=N 参数可能因 URL 重写而失效
  document.addEventListener('click', function (event) {
    var link = event.target.closest('a');
    if (!link || !link.href) return;
    try {
      var href = new URL(link.href, baseUrl);
      // 只处理同站的导航链接
      if (href.origin !== baseUrl) return;
      // 确保分页参数保留（Scramjet 可能改写 URL）
      if (href.searchParams.has('page')) {
        event.preventDefault();
        window.location.href = href.href;
      }
    } catch (_) {}
  }, true);

  ensureAo3JQueryAlias();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', verifyAo3Runtime, { once: true });
  } else {
    verifyAo3Runtime();
  }

  setTimeout(verifyAo3Runtime, 1500);
})();
`.trim();
}

export function createAo3Patches(): InjectionRule[] {
	return [
		{
			hostPattern: AO3_HOST_PATTERN,
			script: ao3PatchScript(),
			position: "head",
			timing: "immediate",
		},
	];
}

// ============ YouTube 补丁 ============

const YOUTUBE_HOST_PATTERN =
	/(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|ytimg\.com|ggpht\.com)$/;

function youTubePatchScript(): string {
	return `
(function () {
  if (window.__neuvilletteYouTubePatchesInstalled) return;
  window.__neuvilletteYouTubePatchesInstalled = true;

  var reportedErrors = {};

  function reportIssue(kind, message) {
    // 避免重复上报同一个错误类型
    var key = kind + ':' + message;
    if (reportedErrors[key]) return;
    reportedErrors[key] = true;
    if (typeof window.__neuvilletteReportIssue === 'function') {
      window.__neuvilletteReportIssue({ kind: kind, message: message });
    }
  }

  function stringifyLogArgument(value) {
    if (typeof value === 'string') return value;
    if (value && typeof value.stack === 'string') return value.stack;
    if (value && typeof value.message === 'string') return value.message;
    try {
      return String(value);
    } catch (_) {
      return '';
    }
  }

  function isKnownYouTubeLogoJsonNoise(args) {
    var text = '';
    for (var i = 0; i < args.length; i++) {
      text += ' ' + stringifyLogArgument(args[i]);
    }

    return /YOUTUBE_LOGO/.test(text) &&
      /not valid JSON|Unexpected token/i.test(text) &&
      /_deserializeValue|attributeChangedCallback|ytmainappweb|kevlar/i.test(text);
  }

  function installYouTubeCaughtErrorNoiseFilter() {
    if (window.console && !window.console.__neuvilletteYouTubeNoiseFilter) {
      var originalWarn = window.console.warn;
      var originalError = window.console.error;

      if (typeof originalWarn === 'function') {
        window.console.warn = function () {
          if (isKnownYouTubeLogoJsonNoise(arguments)) return;
          return originalWarn.apply(this, arguments);
        };
      }

      if (typeof originalError === 'function') {
        window.console.error = function () {
          if (isKnownYouTubeLogoJsonNoise(arguments)) return;
          return originalError.apply(this, arguments);
        };
      }

      try {
        Object.defineProperty(window.console, '__neuvilletteYouTubeNoiseFilter', {
          value: true
        });
      } catch (_) {}
    }

    if (typeof window.$scramerr !== 'function' || window.$scramerr.__neuvilletteYouTubeNoiseFilter) return;

    var originalScramError = window.$scramerr;
    function filteredScramError() {
      if (isKnownYouTubeLogoJsonNoise(arguments)) return;
      return originalScramError.apply(this, arguments);
    }

    try {
      Object.defineProperty(filteredScramError, '__neuvilletteYouTubeNoiseFilter', {
        value: true
      });
      window.$scramerr = filteredScramError;
    } catch (_) {}
  }

  function installPerformanceMarkGuard() {
    if (!window.performance || typeof window.performance.mark !== 'function') return;
    if (window.performance.mark.__neuvilletteYouTubeSafeMark) return;

    var originalMark = window.performance.mark.bind(window.performance);
    function safePerformanceMark(name, options) {
      if (
        options &&
        typeof options === 'object' &&
        typeof options.startTime === 'number' &&
        options.startTime < 0
      ) {
        // YouTube 播放器会把站点时间基准带入 performance.mark；
        // Scramjet 代理上下文中该基准偶尔会变成负数。只修正这个负时间，
        // 不改写其他 Performance API 行为。
        var safeOptions = {};
        for (var key in options) {
          safeOptions[key] = options[key];
        }
        safeOptions.startTime = 0;
        return originalMark(name, safeOptions);
      }

      return originalMark.apply(window.performance, arguments);
    }

    try {
      Object.defineProperty(safePerformanceMark, '__neuvilletteYouTubeSafeMark', {
        value: true
      });
      window.performance.mark = safePerformanceMark;
    } catch (_) {}
  }

  // 监听 video 元素错误（媒体段请求失败/DRM/格式不支持）
  function watchVideoErrors() {
    document.addEventListener('error', function (event) {
      var target = event.target;
      if (!target || target.tagName !== 'VIDEO') return;
      var error = target.error;
      if (!error) return;
      // MEDIA_ERR_SRC_NOT_SUPPORTED (4) → 格式/DRM 不支持
      // MEDIA_ERR_DECODE (3) → 解码失败
      if (error.code === 4) {
        reportIssue('media_limit',
          'YouTube 视频可能受 DRM 保护或使用不支持的编解码格式'
        );
      } else if (error.code === 3) {
        reportIssue('media_limit',
          'YouTube 视频解码失败，可能因媒体段请求不完整'
        );
      }
    }, true);

    // 检测 <video> 的网络状态异常
    document.addEventListener('loadedmetadata', function (event) {
      var video = event.target;
      if (video.tagName !== 'VIDEO') return;
      // 如果 networkState 停留在 NETWORK_NO_SOURCE (3)，说明所有源都加载失败
      setTimeout(function () {
        if (video.networkState === 3 && video.readyState === 0) {
          reportIssue('media_limit',
            'YouTube 视频源加载失败，可能受 DRM 保护或媒体段无法获取'
          );
        }
      }, 5000);
    }, true);
  }

  // 检测 streamingData 缺失（YouTube 反爬虫）
  function checkStreamingData() {
    if (typeof window.ytInitialPlayerResponse !== 'object') return;
    var response = window.ytInitialPlayerResponse;
    if (!response) return;
    // playabilityStatus 包含错误原因
    var status = response.playabilityStatus;
    if (status && status.status === 'ERROR') {
      var reason = status.reason || '未知错误';
      reportIssue('media_limit', 'YouTube 播放受限：' + reason);
      return;
    }
    // streamingData 缺失但状态不是 ERROR → 可能是反爬虫静默拦截
    if (!response.streamingData && status && status.status === 'OK') {
      reportIssue('media_limit',
        'YouTube 视频缺少流媒体数据，可能被站点风控检测'
      );
    }
  }

  // 修正导航链接：YouTube 内部的链接可能被 Scramjet 改写为代理源路径
  function fixNavigationLinks() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest('a');
      if (!link || !link.href) return;
      // 跳过 javascript: 等伪协议
      if (!/^https?:\\/\\//i.test(link.href)) return;
      // 让 Scramjet 处理同站链接，不做额外干预
    }, true);
  }

  installPerformanceMarkGuard();
  installYouTubeCaughtErrorNoiseFilter();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      watchVideoErrors();
      checkStreamingData();
      fixNavigationLinks();
    });
  } else {
    watchVideoErrors();
    checkStreamingData();
    fixNavigationLinks();
  }
})();
`.trim();
}

export function createYouTubePatches(): InjectionRule[] {
	return [
		{
			hostPattern: YOUTUBE_HOST_PATTERN,
			script: youTubePatchScript(),
			position: "head",
			timing: "immediate",
		},
	];
}

// ============ X / Twitter 补丁 ============

const X_HOST_PATTERN = /(^|\.)(twitter\.com|x\.com|twimg\.com)$/;

function xPatchScript(): string {
	return `
(function () {
  if (window.__neuvilletteXPatchesInstalled) return;
  window.__neuvilletteXPatchesInstalled = true;

  function reportIssue(kind, message) {
    if (typeof window.__neuvilletteReportIssue === 'function') {
      window.__neuvilletteReportIssue({ kind: kind, message: message });
    }
  }

  // 保护 X 的 fetch / XMLHttpRequest 认证头：
  // X 的 API 请求依赖 authorization / x-csrf-token / x-client-uuid，
  // 代理的 header 补齐逻辑不应覆盖这些已存在的头。
  // （这些头由 X 前端设置，Scramjet 的 fetch 拦截会保留自定义头）

  // 检测登录墙：X 未登录时页面 DOM 会包含登录相关元素
  function detectLoginWall() {
    // X 的登录提示特征元素
    var loginWallSelectors = [
      '[data-testid="loginButton"]',
      '[data-testid="signupButton"]',
      '[href="/login"]',
      '[href="/i/flow/login"]',
      'a[role="link"][href="/login"]',
    ];
    var loginTexts = [
      'sign in to x',
      'log in to x',
      'sign in to twitter',
      'new to x?',
      'join x today',
      'don\\'t miss what\\'s happening',
    ];

    var bodyText = (document.body && document.body.innerText || '').toLowerCase();

    for (var i = 0; i < loginWallSelectors.length; i++) {
      if (document.querySelector(loginWallSelectors[i])) {
        reportIssue('login_required',
          'X/Twitter 需要登录才能浏览内容，代理内可尝试登录后刷新'
        );
        return;
      }
    }

    for (var j = 0; j < loginTexts.length; j++) {
      if (bodyText.includes(loginTexts[j])) {
        reportIssue('login_required',
          'X/Twitter 检测到未登录状态，代理内登录后可继续浏览'
        );
        return;
      }
    }
  }

  // 监听页面加载后检测登录墙
  if (document.readyState === 'complete') {
    setTimeout(detectLoginWall, 1500);
  } else {
    window.addEventListener('load', function () {
      setTimeout(detectLoginWall, 1500);
    }, { once: true });
  }

  // 每 30 秒再检测一次（SPA 导航可能触发登录墙）
  setTimeout(function () {
    detectLoginWall();
  }, 30000);
})();
`.trim();
}

export function createXPatches(): InjectionRule[] {
	return [
		{
			hostPattern: X_HOST_PATTERN,
			script: xPatchScript(),
			position: "head",
			timing: "immediate",
		},
	];
}

// ============ 聚合导出 ============

/** 获取所有站点补丁规则（供 scramjet.ts 传入 ScriptInjectorPlugin） */
export function getAllSitePatches(): InjectionRule[] {
	return [
		...createDuckDuckGoPatches(),
		...createAo3Patches(),
		...createYouTubePatches(),
		...createXPatches(),
	];
}
