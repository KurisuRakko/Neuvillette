/**
 * FaviconPlugin — 从代理页面提取 favicon 并上报壳层。
 *
 * 在页面加载完成后获取 <link rel="icon"> 的 href，解析为绝对 URL 后
 * 通过 postMessage 发送给壳层。若页面未提供 favicon，使用 Google 服务
 * 的默认 favicon URL 作为兜底。
 *
 * 通过 MutationObserver 监听 <head> 中新增的 icon 链接（SPA 动态加载）。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

function createFaviconObserverScript(): string {
  return `
(function () {
  if (window.__neuvilletteFaviconInstalled) return;
  window.__neuvilletteFaviconInstalled = true;

  var lastReportedIcon = '';
  var targetHostname = window.__neuvilletteTargetHostname || location.hostname;
  var currentPageUrl = window.location.href;

  function getBestFavicon() {
    var links = document.querySelectorAll('link[rel*="icon"]');
    // 优先使用最大尺寸的 favicon
    var best = null;
    var bestSize = 0;
    for (var i = 0; i < links.length; i++) {
      var href = links[i].href;
      if (!href) continue;
      var sizes = links[i].getAttribute('sizes') || '';
      var sizeMatch = sizes.match(/(\\d+)x\\d+/);
      var size = sizeMatch ? parseInt(sizeMatch[1], 10) : 0;
      if (size > bestSize || !best) {
        best = href;
        bestSize = size;
      }
    }
    if (best) return best;
    // 兜底：Google favicon 服务
    return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(targetHostname) + '&sz=32';
  }

  function reportFavicon() {
    var iconUrl = getBestFavicon();
    if (iconUrl === lastReportedIcon) return;
    lastReportedIcon = iconUrl;
    try {
      window.parent.postMessage({
        type: 'neuvillette:favicon',
        iconUrl: iconUrl,
        pageUrl: currentPageUrl
      }, '*');
    } catch (_) {}
  }

  // 初始上报
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', reportFavicon, { once: true });
  } else {
    reportFavicon();
  }
  // load 事件后重试（部分 SPA 延迟注入 icon 链接）
  window.addEventListener('load', function () {
    setTimeout(reportFavicon, 500);
  }, { once: true });

  // MutationObserver 监听 head 中新增的 icon 链接
  var head = document.querySelector('head');
  if (head) {
    var observer = new MutationObserver(function () {
      reportFavicon();
    });
    observer.observe(head, { childList: true, subtree: true });
  }
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createFaviconPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const script = createFaviconObserverScript();

  return new (class FaviconPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-favicon", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const doc = context.window.document;
        const parent = doc.head || doc.documentElement || doc.body;
        if (!parent) return;

        const s = doc.createElement("script");
        s.textContent = script;
        parent.append(s);
        s.remove();
      });
    }
  })();
}
