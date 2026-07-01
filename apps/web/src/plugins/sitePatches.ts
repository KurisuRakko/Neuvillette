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
import { createYouTubePatches } from "./youtubePatches";
import { getAllAntiBotPatches } from "./antiBotPatches";
import { getExtraSitePatches } from "./extraSitePatches";

export { createYouTubePatches } from "./youtubePatches";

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

// 共享的 Function.prototype.toString 守护脚本：
// Scramjet 的 Function 代理可能把非函数对象（如 navigator）暴露给
// Function.prototype.toString.call()，导致浏览器抛出 TypeError。
// 此守护拦截 toString 调用，对非函数 receiver 回退到 Object.prototype.toString，
// 对 Scramjet proxy 包装过的函数回退到标准的 "[native code]" 字符串，
// 从而兼容依赖 toString 做原生能力探测的旧版库（如 jQuery 1.9/Sizzle）。
function createLegacyFunctionToStringGuardScript(): string {
  return `
function installLegacyFunctionToStringGuard() {
  var currentToString = Function.prototype.toString;
  if (currentToString && currentToString.__neuvilletteSafeToString) return;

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

    try {
      var source = currentToString.call(this);
      if (!shouldUseFallbackFunctionSource(source)) {
        return source;
      }
    } catch (_) {}

    return fallbackFunctionSource(this);
  }

  try {
    Object.defineProperty(safeFunctionToString, '__neuvilletteSafeToString', {
      value: true
    });
    Object.defineProperty(Function.prototype, 'toString', {
      value: safeFunctionToString,
      configurable: true,
      writable: true
    });
  } catch (_) {}
}
`.trim();
}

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
    if (Array.isArray(value)) {
      var parts = [];
      for (var i = 0; i < value.length; i++) {
        parts.push(stringifyLogArgument(value[i]));
      }
      return parts.join(' ');
    }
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

  ${createLegacyFunctionToStringGuardScript()}
  installLegacyFunctionToStringGuard();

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

  // ─── 阅读优化：暗色模式 + 排版 + 广告/横幅隐藏 ─────────────────
  function injectAo3ReadingStyles() {
    if (typeof document.getElementById !== 'function' ||
        typeof document.createElement !== 'function' ||
        typeof document.head === 'undefined') return;

    var styleId = 'neuvillette-ao3-reading-styles';
    if (document.getElementById(styleId)) return;

    var style = document.createElement('style');
    style.id = styleId;
    style.textContent = [
      // 隐藏捐赠横幅和系统通知
      '.announcement { display: none !important; }',
      '.system .notice, .system .news { display: none !important; }',
      '.donate-banner, .donation-banner, .fundraiser, [id*="donate"], [class*="donation"] { display: none !important; }',

      // 阅读区域排版优化
      '.userstuff {',
      '  font-size: 1.05rem;',
      '  line-height: 1.85;',
      '  word-break: break-word;',
      '  overflow-wrap: break-word;',
      '}',

      '.userstuff p { margin: 1em 0; }',
      '.userstuff h1, .userstuff h2, .userstuff h3, .userstuff h4, .userstuff h5, .userstuff h6 {',
      '  margin-top: 1.5em;',
      '  margin-bottom: 0.5em;',
      '  line-height: 1.3;',
      '}',

      // 改进章节导航下拉框
      '#selected_id, select[name="selected_id"], .chapter_select, #chapter_select {',
      '  max-width: 100%;',
      '  font-size: 0.95rem;',
      '  padding: 6px 8px;',
      '}',

      // Entire Work 视图下章节间距优化
      '.work .chapter {',
      '  margin-bottom: 2.5em;',
      '}',

      // 作品头部信息优化
      '.work .header, .chapter .header {',
      '  margin-bottom: 1.25em;',
      '}',

      // 评论区文本域大小优化
      '#comment_content_for_work, #comment_content_for_chapter, textarea[name*="comment"] {',
      '  font-size: 1rem;',
      '  line-height: 1.6;',
      '}',

      // 暗色模式：根据父文档主题自动适配
      '@media (prefers-color-scheme: dark) {',
      '  body, #outer, #main {',
      '    background: #1a1a1a !important;',
      '    color: #d4c8b6 !important;',
      '  }',

      '  .userstuff {',
      '    color: #d4c8b6;',
      '  }',

      '  .userstuff a, .userstuff a:link {',
      '    color: #a8c4e0;',
      '  }',

      '  .userstuff a:visited {',
      '    color: #c0a8d0;',
      '  }',

      '  .work .header, .chapter .header,',
      '  .work .summary, .work .notes,',
      '  .chapter .summary, .chapter .notes {',
      '    background: #242424;',
      '    border-color: #3a3a3a;',
      '  }',

      '  .work, .chapter, .module, .wrapper {',
      '    background: transparent;',
      '    border-color: #3a3a3a;',
      '  }',

      '  h1, h2, h3, h4, h5, h6,',
      '  .title, .heading, .landmark.heading {',
      '    color: #e8dcc8;',
      '  }',

      '  input, select, textarea, button {',
      '    background: #2a2a2a;',
      '    color: #d4c8b6;',
      '    border-color: #4a4a4a;',
      '  }',

      '  .flash, .notice, .comment_notice, .caution, .error {',
      '    background: #2a2218;',
      '    border-color: #5a4a2a;',
      '  }',

      '  .actions a, .actions button {',
      '    color: #a8c4e0;',
      '  }',

      '  blockquote, .userstuff blockquote {',
      '    background: #222;',
      '    border-left-color: #555;',
      '    color: #c0b8a8;',
      '  }',

      '  hr { border-color: #3a3a3a; }',
      '}',
    ].join('\\n');

    document.head.appendChild(style);
  }

  // 确保 Entire Work 模式和分页链接在代理环境下正常工作
  function patchAo3Navigation() {
    // 修复 view_full_work 和 view_adult 参数在代理 URL 中丢失的问题
    document.addEventListener('click', function (event) {
      var link = event.target.closest('a');
      if (!link || !link.href) return;
      try {
        var href = new URL(link.href, baseUrl);
        if (href.origin !== baseUrl) return;

        // Entire Work 切换链接
        if (href.searchParams.has('view_full_work') ||
            href.searchParams.has('view_adult')) {
          event.preventDefault();
          window.location.href = href.href;
        }
      } catch (_) {}
    }, true);
  }

  injectAo3ReadingStyles();
  patchAo3Navigation();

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

// ============ X / Twitter 补丁 ============

const X_HOST_PATTERN = /(^|\.)(twitter\.com|x\.com|twimg\.com)$/;

function xPatchScript(): string {
	return `
(function () {
  if (window.__neuvilletteXPatchesInstalled) return;
  window.__neuvilletteXPatchesInstalled = true;

  // 修复 Function.prototype.toString 在 Scramjet 代理下的兼容性：
  // X.com 的前端代码会对 navigator 等非函数对象调用 toString 做能力探测，
  // Scramjet 的 Function 代理会导致 TypeError。此处安装守护使 toString
  // 对非函数 receiver 安全回退，避免页面初始化阶段崩溃。
  ${createLegacyFunctionToStringGuardScript()}
  installLegacyFunctionToStringGuard();

  // 抑制 Scramjet URL 重写器的无害警告：
  // X.com 使用 data: URI 内联 SVG 及外部字体文件（abs.twimg.com），
  // Scramjet 的 unrewriteUrl 在回读未经过代理前缀的原始 URL 时会输出
  // "unrewriteurl: unexpected url" 警告。这些不影响页面功能，仅污染控制台。
  (function installConsoleNoiseFilter() {
    if (!window.console || window.console.__neuvilletteXNoiseFilter) return;
    var originalError = window.console.error;
    if (typeof originalError !== 'function') return;
    window.console.error = function () {
      var msg = arguments[0];
      if (typeof msg === 'string' && /unrewriteurl: unexpected url/i.test(msg)) return;
      return originalError.apply(this, arguments);
    };
    try {
      Object.defineProperty(window.console, '__neuvilletteXNoiseFilter', {
        value: true
      });
    } catch (_) {}
  })();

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

// ============ Google 服务补丁（Gmail, Drive, Maps 等） ============

const GOOGLE_SERVICES_HOST_PATTERN =
  /(^|\.)(mail\.google\.com|drive\.google\.com|docs\.google\.com|sheets\.google\.com|slides\.google\.com|maps\.google\.com|photos\.google\.com|calendar\.google\.com|meet\.google\.com|translate\.google\.com|news\.google\.com|scholar\.google\.com|books\.google\.com|earth\.google\.com|gemini\.google\.com)$/;

function googleServicesPatchScript(): string {
  return `
(function(){
  if (window.__neuvilletteGoogleServicesPatchInstalled) return;
  window.__neuvilletteGoogleServicesPatchInstalled = true;

  // 检测 Google 登录墙（重定向到 accounts.google.com）
  function detectGoogleLoginWall(){
    if (location.hostname.indexOf('accounts.google.com') !== -1){
      if (typeof window.__neuvilletteReportIssue === 'function'){
        window.__neuvilletteReportIssue({
          kind: "login_required",
          message: "Google 服务需要登录才能使用，请在弹出窗口中完成登录后刷新页面",
          url: location.href,
          source: "dom"
        });
      }
    }
  }

  // 检测 reCAPTCHA 挑战页面
  function detectRecaptchaChallenge(){
    if (document.querySelector('#recaptcha') ||
        document.querySelector('.g-recaptcha') ||
        document.querySelector('form[action*="Recaptcha"]') ||
        (document.body && document.body.innerText &&
         /sorry.*automated|unusual traffic|verify.*human/i.test(document.body.innerText))){
      if (typeof window.__neuvilletteReportIssue === 'function'){
        window.__neuvilletteReportIssue({
          kind: "captcha",
          message: "Google 检测到异常流量，需要人机验证，代理内无法完成验证",
          url: location.href,
          source: "dom"
        });
      }
    }
  }

  setTimeout(detectGoogleLoginWall, 1500);
  setTimeout(detectRecaptchaChallenge, 2000);
  setTimeout(detectRecaptchaChallenge, 5000);
})();`;
}

export function createGoogleServicesPatches(): InjectionRule[] {
  return [
    {
      hostPattern: GOOGLE_SERVICES_HOST_PATTERN,
      script: googleServicesPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ Microsoft 365 补丁 ============

const MICROSOFT365_HOST_PATTERN =
  /(^|\.)(outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|office\.com|onedrive\.live\.com|onedrive\.com|teams\.microsoft\.com|teams\.live\.com|sharepoint\.com)$/;

function microsoft365PatchScript(): string {
  return `
(function(){
  if (window.__neuvilletteMicrosoft365PatchInstalled) return;
  window.__neuvilletteMicrosoft365PatchInstalled = true;

  function detectLoginWall(){
    // Microsoft 365 登录重定向
    if (location.hostname.indexOf('login.microsoftonline.com') !== -1 ||
        location.hostname.indexOf('login.live.com') !== -1){
      if (typeof window.__neuvilletteReportIssue === 'function'){
        window.__neuvilletteReportIssue({
          kind: "login_required",
          message: "Microsoft 365 需要登录才能使用，请在弹出窗口中完成登录后刷新页面",
          url: location.href,
          source: "dom"
        });
      }
    }

    // 检测未登录状态的页面元素
    var signInEl = document.querySelector('[data-testid="signin"]') ||
      document.querySelector('a[href*="login"]');
    if (signInEl && document.body && document.body.innerText &&
        /sign in/i.test(document.body.innerText.substring(0, 200))){
      if (typeof window.__neuvilletteReportIssue === 'function'){
        window.__neuvilletteReportIssue({
          kind: "login_required",
          message: "Microsoft 365 需要登录才能使用，请在弹出窗口中登录",
          url: location.href,
          source: "dom"
        });
      }
    }
  }

  setTimeout(detectLoginWall, 2000);
  setTimeout(detectLoginWall, 10000);
})();`;
}

export function createMicrosoft365Patches(): InjectionRule[] {
  return [
    {
      hostPattern: MICROSOFT365_HOST_PATTERN,
      script: microsoft365PatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ LinkedIn 补丁 ============

const LINKEDIN_HOST_PATTERN = /(^|\.)(linkedin\.com|lnkd\.in)$/;

function linkedinPatchScript(): string {
  return `
(function(){
  if (window.__neuvilletteLinkedInPatchInstalled) return;
  window.__neuvilletteLinkedInPatchInstalled = true;

  function detectLoginWall(){
    var loginSelectors = [
      '[data-tracking-control-name="guest_homepage-login"]',
      '[data-tracking-control-name="guest_homepage-join"]',
      '.sign-in-form',
      '.join-form',
      '#username',
    ];

    for (var i = 0; i < loginSelectors.length; i++){
      var el = document.querySelector(loginSelectors[i]);
      if (el){
        if (typeof window.__neuvilletteReportIssue === 'function'){
          window.__neuvilletteReportIssue({
            kind: "login_required",
            message: "LinkedIn 需要登录才能浏览完整内容，代理内可尝试登录后刷新",
            url: location.href,
            source: "dom"
          });
        }
        return;
      }
    }

    // 检查是否被重定向到登录页
    if (location.pathname.indexOf('/login') === 0 ||
        location.pathname.indexOf('/signup') === 0){
      if (typeof window.__neuvilletteReportIssue === 'function'){
        window.__neuvilletteReportIssue({
          kind: "login_required",
          message: "LinkedIn 需要登录才能浏览，请在弹出窗口中登录后刷新",
          url: location.href,
          source: "dom"
        });
      }
    }
  }

  setTimeout(detectLoginWall, 1500);
  setTimeout(detectLoginWall, 10000);
})();`;
}

export function createLinkedInPatches(): InjectionRule[] {
  return [
    {
      hostPattern: LINKEDIN_HOST_PATTERN,
      script: linkedinPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ 通用 CAPTCHA + API 守卫补丁 ============

/**
 * 对所有已知受限站点注入通用 CAPTCHA 检测和浏览器 API 守卫。
 * 这是一个低开销、无副作用的通用补丁，适合广泛部署。
 */
const CAPTCHA_GUARD_HOST_PATTERN =
  /(^|\.)(google\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|facebook\.com|instagram\.com|reddit\.com|linkedin\.com|amazon\.com|netflix\.com|spotify\.com|tiktok\.com|discord\.com|github\.com|cloudflare\.com|microsoft\.com|outlook\.com|office\.com|live\.com|whatsapp\.com|telegram\.org|pinterest\.com|twitch\.tv|vimeo\.com|dailymotion\.com|ebay\.com|etsy\.com|walmart\.com|target\.com|bbc\.com|cnn\.com|nytimes\.com|bloomberg\.com|paypal\.com|coinbase\.com|steampowered\.com|bilibili\.com|baidu\.com|naver\.com|yahoo\.com|apple\.com|icloud\.com|taobao\.com|tmall\.com|jd\.com|weibo\.com|zhihu\.com|csdn\.net|aliyun\.com|huawei\.com|rakuten\.co\.jp|yahoo\.co\.jp|amazon\.co\.jp|flipkart\.com|shopee\.com|lazada\.com|mercadolibre\.com|yandex\.ru|mail\.ru|vk\.com|ozon\.ru|wordpress\.com|wix\.com|squarespace\.com|shopify\.com|webflow\.com|weebly\.com|blogspot\.com|substack\.com|ghost\.io|medium\.com|notion\.so|figma\.com|canva\.com|slack\.com|zoom\.us|dropbox\.com|mega\.nz|stripe\.com|airbnb\.com|booking\.com|expedia\.com|tripadvisor\.com|glassdoor\.com|indeed\.com|zillow\.com|webmd\.com|mayoclinic\.org|nih\.gov|cdc\.gov|nasa\.gov|khanacademy\.org|coursera\.org|udemy\.com|change\.org|gofundme\.com|patreon\.com|deviantart\.com|behance\.net|dribbble\.com|wikihow\.com|genius\.com|last\.fm|bandcamp\.com|deezer\.com|godaddy\.com|namecheap\.com|w3schools\.com|geeksforgeeks\.org|tutorialspoint\.com|freecodecamp\.org|codecademy\.com|udacity\.com|pluralsight\.com|datacamp\.com|leetcode\.com|hackerrank\.com|topcoder\.com|stackoverflow\.com|serverfault\.com|superuser\.com|askubuntu\.com|mathoverflow\.net|stackexchange\.com|gitlab\.com|bitbucket\.org|sourceforge\.net|docker\.com|kubernetes\.io|terraform\.io|heroku\.com|netlify\.com|vercel\.com|firebase\.com|readthedocs\.io|codepen\.io|replit\.com|codesandbox\.io|glitch\.com|npmjs\.com|pypi\.org|crates\.io|nuget\.org|rubygems\.org|archlinux\.org|ubuntu\.com|debian\.org|fedoraproject\.org|kernel\.org|apache\.org|mozilla\.org|gnu\.org|gnome\.org|kde\.org|freedesktop\.org|chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|gemini\.google\.com|perplexity\.ai|deepseek\.com|poe\.com|character\.ai|huggingface\.co|disneyplus\.com|hulu\.com|max\.com|hbomax\.com|primevideo\.com|crunchyroll\.com|pluto\.tv|paramountplus\.com|peacocktv\.com|tubitv\.com|roku\.com|aliexpress\.com|alibaba\.com|aliexpress\.ru|temu\.com|shein\.com|wildberries\.ru|bestbuy\.com|homedepot\.com|costco\.com|lowes\.com|ikea\.com|nike\.com|adidas\.com|hm\.com|zara\.com|asos\.com|wayfair\.com|etsy\.com|rakuten\.com|mercari\.com|coupang\.com|gmarket\.co\.kr|11st\.co\.kr|flipkart\.com|shopee\.com|lazada\.com|jd\.com|taobao\.com|tmall\.com|aliexpress\.com|pinduoduo\.com|meituan\.com|alibaba\.com|binance\.com|kraken\.com|robinhood\.com|fidelity\.com|vanguard\.com|schwab\.com|chase\.com|bankofamerica\.com|wellsfargo\.com|citibank\.com|capitalone\.com|americanexpress\.com|discover\.com|barclays\.co\.uk|hsbc\.com|lloydsbank\.com|natwest\.com|rbcroyalbank\.com|td\.com|scotiabank\.com|commbank\.com\.au|westpac\.com\.au|anz\.com\.au|nab\.com\.au|icicibank\.com|hdfcbank\.com|sbi\.co\.in|dbs\.com\.sg|ocbc\.com|uob\.com\.sg|paytm\.com|phonepe\.com|stripe\.com|squareup\.com|transferwise\.com|remitly\.com|zellepay\.com|venmo\.com|cash\.app|chime\.com|sofi\.com|betterment\.com|wealthfront\.com|acorns\.com|marcus\.com|ally\.com|synchrony\.com|truist\.com|pnc\.com|usbank\.com|key\.com|regions\.com|fifththird\.com|huntington\.com|m\.t\.com|evernote\.com|todoist\.com|clickup\.com|monday\.com|asana\.com|basecamp\.com|airtable\.com|miro\.com|lucid\.app|linear\.app|obsidian\.md|grammarly\.com|zapier\.com|ifttt\.com|make\.com|twilio\.com|sendgrid\.com|mailchimp\.com|hubspot\.com|constantcontact\.com|salesforce\.com|oracle\.com|ibm\.com|sap\.com|adobe\.com|intuit\.com|workday\.com|servicenow\.com|atlassian\.com|trello\.com|confluence\.com|jira\.com|gitlab\.com|bitbucket\.org|circleci\.com|travis-ci\.com|jenkins\.io|ansible\.com|puppet\.com|chef\.io|newrelic\.com|datadoghq\.com|splunk\.com|elastic\.co|grafana\.com|prometheus\.io|sumologic\.com|dynatrace\.com|appdynamics\.com|logdna\.com|papertrail\.com|rollbar\.com|sentry\.io|bugsnag\.com|honeybadger\.io|airbrake\.io|raygun\.com|pingdom\.com|statuspage\.io|pagerduty\.com|opsgenie\.com|victorops\.com|xmatters\.com|servicenow\.com|freshservice\.com|zendesk\.com|intercom\.com|drift\.com|crisp\.chat|tawk\.to|livechat\.com|olark\.com|helpscout\.net|freshdesk\.com|kayako\.com|groovehq\.com|front\.com|missiveapp\.com|helpshift\.com|uservoice\.com|canny\.io|productboard\.com|aha\.io|roadmunk\.com|prodpad\.com|craft\.io|notion\.so|coda\.io|quip\.com|slite\.com|paper\.dropbox\.com|bear\.app|ulysses\.app|ia\.net|roamresearch\.com|logseq\.com|reflect\.app|super\.so|tettra\.com|slab\.com|gitbook\.com|readme\.com|archbee\.io|document360\.io|helpjuice\.com|knowledgeowl\.com|sherlock\.stackexchange\.com|bloomberg\.com|reuters\.com|apnews\.com|npr\.org|washingtonpost\.com|nytimes\.com|wsj\.com|economist\.com|newyorker\.com|theatlantic\.com|vox\.com|vice\.com|buzzfeed\.com|huffpost\.com|buzzfeednews\.com|thedailybeast\.com|salon\.com|slate\.com|motherjones\.com|propublica\.org|theintercept\.com|thedailybeast\.com|politico\.com|axios\.com|thehill\.com|rollcall\.com|cq\.com|nationaljournal\.com|fivethirtyeight\.com|realclearpolitics\.com|breitbart\.com|dailycaller\.com|foxnews\.com|msnbc\.com|abcnews\.com|cbsnews\.com|nbcnews\.com|abc\.net\.au|smh\.com\.au|news\.com\.au|theguardian\.com|independent\.co\.uk|telegraph\.co\.uk|thetimes\.co\.uk|dailymail\.co\.uk|mirror\.co\.uk|thesun\.co\.uk|express\.co\.uk|standard\.co\.uk|metro\.co\.uk|lemonde\.fr|lefigaro\.fr|france24\.com|franceinfo\.fr|liberation\.fr|leparisien\.fr|lesechos\.fr|spiegel\.de|bild\.de|zeit\.de|faz\.net|sueddeutsche\.de|welt\.de|focus\.de|stern\.de|handelsblatt\.com|corriere\.it|repubblica\.it|lastampa\.it|ilsole24ore\.com|ansa\.it|elpais\.com|elmundo\.es|abc\.es|lavanguardia\.com|elconfidencial\.com|20minutos\.es|publico\.es|globo\.com|uol\.com\.br|folha\.uol\.com\.br|estadao\.com\.br|clarin\.com|lanacion\.com\.ar|eluniversal\.com\.mx|xinhuanet\.com|people\.com\.cn|chinadaily\.com\.cn|scmp\.com|straitstimes\.com|thestar\.com\.my|khaleejtimes\.com|gulfnews\.com|arabnews\.com|aljazeera\.com|aljazeera\.net|alarabiya\.net|middleeasteye\.net|trtworld\.com|aninews\.in|thehindu\.com|hindustantimes\.com|timesofindia\.com|indianexpress\.com|ndtv\.com|scroll\.in|theprint\.in|thewire\.in|newslaundry\.com|firstpost\.com|moneycontrol\.com|livemint\.com|businesstoday\.in|businesstoday\.in|fortune\.com|forbes\.com|businessinsider\.com|techcrunch\.com|theverge\.com|wired\.com|arstechnica\.com|engadget\.com|gizmodo\.com|mashable\.com|lifehacker\.com|cnet\.com|zdnet\.com|techradar\.com|tomshardware\.com|anandtech\.com|digitaltrends\.com|gsmarena\.com|phonearena\.com|xda-developers\.com|9to5mac\.com|9to5google\.com|macrumors\.com|appleinsider\.com|androidcentral\.com|windowscentral\.com|neowin\.net|bleepingcomputer\.com|krebsonsecurity\.com|schneier\.com|threatpost\.com|darkreading\.com|securityweek\.com|cyberscoop\.com|therecord\.media|hackerone\.com|bugcrowd\.com|intigriti\.com|yeswehack\.com|immunefi\.com|code4rena\.com|sherlock\.xyz|certik\.com|trailofbits\.com|openzeppelin\.com|quantstamp\.com|consensys\.net|halborn\.com|peckshield\.com|slowmist\.com)$/;

function captchaGuardScript(): string {
  return `
(function(){
  if (window.__neuvilletteCaptchaGuardInstalled) return;
  window.__neuvilletteCaptchaGuardInstalled = true;

  // 浏览器 API 安全存根化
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

  // CAPTCHA 容器检测
  var __captchaSelectors = [
    '#g-recaptcha', '.g-recaptcha', '[data-sitekey]',
    '#h-captcha', '.h-captcha',
    '#cf-turnstile', '.cf-turnstile',
    '#px-captcha',
    '#funcaptcha', '.funcaptcha',
    'iframe[src*="recaptcha"]', 'iframe[src*="hcaptcha"]',
    'iframe[src*="challenges.cloudflare.com"]',
    'script[src*="recaptcha/api.js"]',
    'script[src*="hcaptcha.com/1/api.js"]',
    'script[src*="challenges.cloudflare.com/turnstile"]'
  ];

  var __captchaReported = false;
  function __checkCaptcha(){
    if (__captchaReported) return;
    for (var i = 0; i < __captchaSelectors.length; i++){
      if (document.querySelector(__captchaSelectors[i])){
        __captchaReported = true;
        if (typeof window.__neuvilletteReportIssue === 'function'){
          window.__neuvilletteReportIssue({
            kind: "captcha",
            message: "目标站点包含人机验证(CAPTCHA)，代理内可能无法完成验证，建议直接打开目标站点",
            url: location.href,
            source: "dom"
          });
        }
        return;
      }
    }
  }

  [2000, 5000, 15000].forEach(function(ms){
    setTimeout(__checkCaptcha, ms);
  });

  var __captchaObserver = new MutationObserver(function(){
    __checkCaptcha();
  });
  setTimeout(function(){
    __captchaObserver.observe(document.documentElement, { childList: true, subtree: true });
  }, 1000);
})();`;
}

export function createCaptchaGuardPatches(): InjectionRule[] {
  return [
    {
      hostPattern: CAPTCHA_GUARD_HOST_PATTERN,
      script: captchaGuardScript(),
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
    ...createGoogleServicesPatches(),
    ...createMicrosoft365Patches(),
    ...createLinkedInPatches(),
    ...createCaptchaGuardPatches(),
    // 反机器人系统深度补丁
    ...getAllAntiBotPatches(),
    // 补充站点补丁
    ...getExtraSitePatches(),
  ];
}
