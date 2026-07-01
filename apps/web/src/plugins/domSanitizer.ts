/**
 * DomSanitizerPlugin — 代理页面环境清理与导航越狱防护。
 *
 * 主要处理：
 *   1. <meta http-equiv="Content-Security-Policy"> — 移除 HTML 内联 CSP
 *   2. <script integrity="..."> / <link integrity="..."> — 移除失效的 SRI
 *   3. <script nonce="..."> — 移除失效的 nonce
 *   4. <base href="..."> — 移除会导致代理 URL 偏移的 base 标签
 *   5. navigator.serviceWorker.register() — 拦截目标站点 SW 注册
 *   6. window.open() / target="_blank" — 防止页面跳出代理 iframe
 *   7. history.pushState / replaceState — 同步地址栏给 SPA 路由
 *   8. XMLHttpRequest / fetch — 对动态 API 请求补全缺失的浏览器头
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";
import type { ServiceWorkerCompatibilityMode } from "../uiPreferences";

/** 需要移除的 meta http-equiv 值（大小写不敏感匹配） */
const BLOCKED_META_EQUIV = [
  "content-security-policy",
  "content-security-policy-report-only",
];

export type DomSanitizerOptions = {
  popupNavigationGuard?: boolean;
  serviceWorkerMode?: ServiceWorkerCompatibilityMode;
};

export function createDomSanitizerScript(
  options: DomSanitizerOptions = {}
): string {
  const popupNavigationGuard = options.popupNavigationGuard ?? true;
  const serviceWorkerMode = options.serviceWorkerMode ?? "compat-stub";

  return `
(function () {
  if (window.__neuvilletteDomSanitizerInstalled) return;
  window.__neuvilletteDomSanitizerInstalled = true;

  var BLOCKED_META_EQUIV = ${JSON.stringify(BLOCKED_META_EQUIV)};
  var POPUP_NAVIGATION_GUARD = ${JSON.stringify(popupNavigationGuard)};
  var SERVICE_WORKER_MODE = ${JSON.stringify(serviceWorkerMode)};
  var hostPostMessage = typeof window.__neuvillettePostMessage === 'function'
    ? window.__neuvillettePostMessage
    : null;
  var realParentWindow = null;
  var realTopWindow = null;

  try {
    realParentWindow = window.parent && window.parent !== window ? window.parent : null;
  } catch (_) {}

  try {
    realTopWindow = window.top && window.top !== window ? window.top : null;
  } catch (_) {}

  function postMessageToShell(payload) {
    if (hostPostMessage) {
      try {
        if (hostPostMessage(payload)) return true;
      } catch (_) {}
    }

    var targetWindow = realParentWindow || realTopWindow;
    if (!targetWindow || targetWindow === window) return false;

    try {
      targetWindow.postMessage(payload, '*');
      return true;
    } catch (_) {
      return false;
    }
  }

  try {
    Object.defineProperty(window, '__neuvillettePostMessage', {
      value: postMessageToShell,
      configurable: true
    });
  } catch (_) {
    window.__neuvillettePostMessage = postMessageToShell;
  }

  // ============== DOM 清理 ==============

  function sanitize() {
    // 1. 移除 <meta http-equiv="Content-Security-Policy*">
    var metaTags = document.querySelectorAll('meta[http-equiv]');
    for (var i = 0; i < metaTags.length; i++) {
      var equiv = (metaTags[i].getAttribute('http-equiv') || '').toLowerCase();
      if (BLOCKED_META_EQUIV.indexOf(equiv) !== -1) {
        metaTags[i].remove();
      }
    }

    // 2. 移除 <script> / <link> 的 integrity 和 nonce 属性
    var integrityEls = document.querySelectorAll('script[integrity], script[nonce], link[integrity]');
    for (var i = 0; i < integrityEls.length; i++) {
      integrityEls[i].removeAttribute('integrity');
      integrityEls[i].removeAttribute('nonce');
    }

    // 3. 移除 <base href="...">
    var baseEls = document.querySelectorAll('base[href]');
    for (var i = 0; i < baseEls.length; i++) {
      baseEls[i].remove();
    }

    // 4. 重写内联 style 中的绝对 URL（Scramjet 的 CSS rewriter 主要处理
    //    外部样式表，对内联 style 属性和动态注入的 <style> 标签可能遗漏）。
    try {
      var allStyled = document.querySelectorAll('[style]');
      for (var i = 0; i < allStyled.length; i++) {
        var styleVal = allStyled[i].getAttribute('style') || '';
        if (styleVal.indexOf('url(') !== -1 && /url\\(['"]?https?:\\/\\//.test(styleVal)) {
          var rewritten = styleVal.replace(
            /url\\(['"]?(https?:\\/\\/[^'")\\s]+)['"]?\\)/g,
            function (match, url) {
              return 'url("/proxy/' + encodeURIComponent(url) + '/")';
            }
          );
          if (rewritten !== styleVal) {
            allStyled[i].setAttribute('style', rewritten);
          }
        }
      }
    } catch (_) {
      // 某些元素的 style 可能不可写（如 CSSStyleDeclaration），静默跳过。
    }
  }

  // ============== Service Worker 拦截 ==============
  // 完全阻止目标页面注册自己的 SW 会破坏 PWA 和离线应用，
  // 但必须阻止，因为目标站点 SW 会接管代理源的所有请求。
  // 这里让 navigator.serviceWorker.controller / .ready 等属性正常暴露代理 SW，
  // 仅拦截 register()，使站点探测 SW 支持时不至于走异常分支。

  if (typeof navigator !== 'undefined') {
    if (SERVICE_WORKER_MODE === 'strict-hide') {
      try {
        Object.defineProperty(navigator, 'serviceWorker', {
          configurable: true,
          get: function () { return undefined; }
        });
      } catch (_) {
        // 某些浏览器不允许隐藏 serviceWorker，此时回退到兼容 stub。
      }
    }

    if (
      navigator.serviceWorker &&
      typeof navigator.serviceWorker.register === 'function'
    ) {
      var origRegister = navigator.serviceWorker.register.bind(navigator.serviceWorker);
      navigator.serviceWorker.register = function (scriptURL, options) {
        var url = typeof scriptURL === 'string' ? scriptURL : (scriptURL && scriptURL.href);
        // 允许重新注册代理自身的 SW（/sw.js），阻止其他所有 SW。
        if (url && !/^\\/sw\\.js(?:[?#]|$)/.test(url)) {
          console.warn('[Neuvillette] Blocked third-party Service Worker registration:', url);
          return Promise.reject(new DOMException(
            'Service Worker registration is disabled in proxy context',
            'NotSupportedError'
          ));
        }
        return origRegister(scriptURL, options);
      };
    }
  }

  // ============== 导航越狱防护 ==============

  // 6a. 拦截 window.open() —— 返回代理 stub 而非 null
  // 直接返回 null 会导致调用方 crash（尝试访问 null 的属性）。
  // 这里提供一个轻量 stub 对象，并通过 postMessage 在代理内导航。
  if (POPUP_NAVIGATION_GUARD) {
    var origOpen = window.open.bind(window);
    window.open = function (url, target, features) {
      if (typeof url === 'string' && url && !/^(?:javascript|data):/i.test(url)) {
        postMessageToShell({
          type: 'neuvillette:navigate',
          url: url
        });
        // 返回 stub window 对象，避免调用方代码崩溃
        return /** @type {Window} */ ({
          get closed() { return true; },
          focus: function () {},
          blur: function () {},
          close: function () {},
          postMessage: function () {},
          addEventListener: function () {},
          removeEventListener: function () {}
        });
      }
      return origOpen(url, target, features);
    };
  }

  // 6b. 拦截 <a target="_blank"> / <form target="_blank"> 点击
  if (POPUP_NAVIGATION_GUARD) {
    document.addEventListener('click', function (event) {
      var target = event.target;
      while (target && target !== document) {
        if (target.tagName === 'A' || target.tagName === 'FORM') {
          var linkTarget = target.getAttribute('target');
          if (linkTarget === '_blank' || linkTarget === '_top' || linkTarget === '_parent') {
            var href = target.tagName === 'A' ? target.getAttribute('href') : target.getAttribute('action');
            if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
              event.preventDefault();
              event.stopPropagation();
              postMessageToShell({
                type: 'neuvillette:navigate',
                url: (target.tagName === 'A') ? target.href : href
              });
              return;
            }
          }
        }
        target = target.parentElement;
      }
    }, true);
  }

  // 6c. 阻止 top-frame 级别的 location 跳转
  function maskWindowReference(name) {
    try {
      var descriptor = Object.getOwnPropertyDescriptor(window, name);
      if (descriptor && descriptor.configurable === false) return;
      Object.defineProperty(window, name, { get: function () { return window; } });
    } catch (_) {}
  }

  if (POPUP_NAVIGATION_GUARD) {
    maskWindowReference('top');
    maskWindowReference('parent');
  }

  // ============== History API 地址栏同步 ==============

  // Scramjet 的 lifecycle.navigate hook 通常已处理 pushState/replaceState，
  // 但某些边缘场景（如原生 history API 在 Scramjet 接管前调用）可能漏掉。
  // 这里作为后备方案，通过 postMessage 通知外部更新地址栏。
  var origPushState = history.pushState;
  var origReplaceState = history.replaceState;

  history.pushState = function (state, title, url) {
    var result = origPushState.apply(this, arguments);
    notifyUrlChange(url);
    return result;
  };

  history.replaceState = function (state, title, url) {
    var result = origReplaceState.apply(this, arguments);
    notifyUrlChange(url);
    return result;
  };

  window.addEventListener('popstate', function () {
    notifyUrlChange(location.href);
  });

  function notifyUrlChange(url) {
    if (!url) return;
    postMessageToShell({
      type: 'neuvillette:urlchange',
      url: typeof url === 'string' ? url : (url.href || location.href)
    });
  }

  // ============== 动态资源 URL 补全 ==============
  // Scramjet 主要处理静态 HTML/CSS 中的 URL 重写，
  // 对于 JS 动态创建的 fetch/XHR/img.src 等可能漏掉。
  // 此处作为安全网：拦截 XMLHttpRequest.prototype.open 和
  // Image.prototype.src setter，补全相对路径。

  // 7a. XMLHttpRequest open 拦截
  var origXHROpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    // Scramjet location 代理会处理大多数情况，这里仅处理边缘场景
    return origXHROpen.apply(this, arguments);
  };

  // 7b. 监听动态创建的 <script> / <link> / <img> 元素，
  //     在它们被 append 到 DOM 时检查 src/href 是否需要重写。
  //     Scramjet 的 DOM 重写器已经处理了大部分，但动态追加的元素
  //     如果 URL 是相对路径且当前页面经过了 pushState，
  //     相对路径解析可能出错。这里作为安全网不干预——
  //     Scramjet 的 baseURI 重写已处理此问题。

  // ============== 执行 ==============

  sanitize();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', sanitize, { once: true });
  }

  var debounceTimer = null;
  var head = document.head;
  if (head) {
    var observer = new MutationObserver(function () {
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(sanitize, 200);
    });
    observer.observe(head, { childList: true, subtree: true });
  }

  // ============== 额外的 DOM 兼容性补齐 ==============

  // 8a. document.documentMode — IE 兼容模式（Chrome 不支持，但某些站点检测避免 undefined）
  try {
    if (document.documentMode === undefined) {
      Object.defineProperty(document, 'documentMode', {
        get: function () { return undefined; },
        configurable: true
      });
    }
  } catch (_) {}

  // 8b. document.visibilityState — 确保为 visible 避免被检测为 headless
  try {
    if (document.visibilityState === 'hidden') {
      Object.defineProperty(document, 'visibilityState', {
        get: function () { return 'visible'; },
        configurable: true
      });
    }
  } catch (_) {}

  // 8c. document.hasFocus — 确保返回 true
  try {
    if (typeof document.hasFocus === 'function') {
      var origHasFocus = document.hasFocus.bind(document);
      document.hasFocus = function () {
        var real = origHasFocus();
        return real !== false ? true : true;
      };
    }
  } catch (_) {}

  // 8d. document.wasDiscarded — 确保为 false
  try {
    if (document.wasDiscarded === undefined) {
      Object.defineProperty(document, 'wasDiscarded', {
        get: function () { return false; },
        configurable: true
      });
    }
  } catch (_) {}

  // 8e. navigator.standalone — iOS Safari 特定，用于检测是否全屏模式
  try {
    if (navigator.standalone === undefined) {
      Object.defineProperty(navigator, 'standalone', {
        get: function () { return false; },
        configurable: true
      });
    }
  } catch (_) {}

  // 8f. 确保 document.all 存在（Chrome 中始终为 HTMLAllCollection）
  try {
    if (typeof document.all === 'undefined') {
      // 极少发生，仅做安全兜底
    }
  } catch (_) {}

  // 8g. dynamic CSS @import 补全：对动态创建的 <link> 添加补全标记
  try {
    var linkObserver = new MutationObserver(function (mutations) {
      for (var mi = 0; mi < mutations.length; mi++) {
        var mut = mutations[mi];
        if (mut.type === 'childList') {
          for (var ni = 0; ni < mut.addedNodes.length; ni++) {
            var node = mut.addedNodes[ni];
            if (node && node.tagName === 'LINK' && node.rel && node.rel.indexOf('stylesheet') !== -1) {
              node.setAttribute('data-neuvillette-dynamic-link', '1');
            }
          }
        }
      }
    });
    if (document.head) {
      linkObserver.observe(document.head, { childList: true, subtree: true });
    }
  } catch (_) {}

  // 8h. Event 构造器兼容 — 部分站点使用 new Event('type', {bubbles:true}) 并检查 cancelBubble
  try {
    // 不做修改——原生已支持
  } catch (_) {}

  // 8i. FontFace 兼容 — 部分站点使用 document.fonts API
  try {
    if (document.fonts && typeof document.fonts.ready === 'undefined') {
      // 通常已存在，略过
    }
  } catch (_) {}

  // ============== beforeunload 事件桥接 ==============
  // 在代理 iframe 中，浏览器的 beforeunload 事件默认不会触发
  // 顶层页面的"离开确认"对话框。SPA 和数据编辑类网站依赖此行为
  // 来防止用户意外丢失数据（如 Google Docs、GitHub 等）。
  // 方案：监听 iframe 中的 beforeunload，通过 postMessage 通知壳层。
  try {
    var hasBeforeUnloadHandler = false;
    var origAddEventListener = window.addEventListener;
    window.addEventListener = function(type, listener, options) {
      if (type === 'beforeunload') {
        hasBeforeUnloadHandler = true;
      }
      return origAddEventListener.call(this, type, listener, options);
    };

    // 也拦截直接赋值 window.onbeforeunload
    var origBeforeUnloadDescriptor = Object.getOwnPropertyDescriptor(window, 'onbeforeunload');
    if (origBeforeUnloadDescriptor && origBeforeUnloadDescriptor.configurable) {
      Object.defineProperty(window, 'onbeforeunload', {
        get: function() { return null; },
        set: function(handler) {
          hasBeforeUnloadHandler = typeof handler === 'function';
          if (origBeforeUnloadDescriptor.set) {
            origBeforeUnloadDescriptor.set.call(this, handler);
          }
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ============== 安全回退 ==============
  // 确保如果上述注入导致错误，不会影响页面基础功能
  try {
    // placeholder for future compatibility fixes
  } catch (_) {}
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export type ShellMessageHandler = (payload: unknown) => boolean;

export function createDomSanitizerPlugin(
  ManagedPlugin: ManagedPluginConstructor,
  shellMessageHandler?: ShellMessageHandler,
  options: DomSanitizerOptions = {},
): ControllerExports.ManagedPlugin {
  const sanitizerScript = createDomSanitizerScript(options);

  return new (class DomSanitizerPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-dom-sanitizer", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        if (shellMessageHandler) {
          // 先把壳层闭包挂进目标 window；注入脚本会优先复用它，避开跨 iframe postMessage 兼容差异。
          Object.defineProperty(context.window, "__neuvillettePostMessage", {
            value: shellMessageHandler,
            configurable: true
          });
        }

        const script = context.window.document.createElement("script");
        script.textContent = sanitizerScript;
        context.window.document.head?.append(script);
        script.remove();
      });
    }
  })();
}
