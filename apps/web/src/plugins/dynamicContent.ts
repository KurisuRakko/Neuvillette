/**
 * DynamicContentPlugin — 标记动态插入的样式内容。
 *
 * Scramjet 已接管 fetch/XHR/WebSocket 等网络重写；这里不再重复改写 URL，
 * 避免把已编码的代理 URL 再次包成 /proxy/<encoded>/ 造成资源 404。
 *
 * 保留动态 <style> 标记，方便后续需要时识别站点运行期注入的 CSS。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

export function createDynamicContentScript(): string {
  return `
(function () {
  if (window.__neuvilletteDynamicContentInstalled) return;
  window.__neuvilletteDynamicContentInstalled = true;

  // ========== CSS @import / url() 动态插入监控 ==========
  // 监听 <style> 元素的内容变更

  var styleObserver = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var mutation = mutations[i];
      if (mutation.type === 'childList') {
        for (var j = 0; j < mutation.addedNodes.length; j++) {
          var node = mutation.addedNodes[j];
          if (node.tagName === 'STYLE' && node.textContent) {
            // 标记该 style 需要 Scramjet CSS 重写
            node.setAttribute('data-neuvillette-dynamic-style', '1');
          }
        }
      }
      if (mutation.type === 'characterData' && mutation.target.parentElement) {
        var parent = mutation.target.parentElement;
        if (parent.tagName === 'STYLE') {
          parent.setAttribute('data-neuvillette-dynamic-style', '1');
        }
      }
    }
  });

  if (document.head) {
    styleObserver.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  console.info('[Neuvillette] Dynamic style tracking enabled');
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createDynamicContentPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const script = createDynamicContentScript();

  return new (class DynamicContentPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-dynamic-content", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const scriptEl = context.window.document.createElement("script");
        scriptEl.textContent = script;
        context.window.document.head?.append(scriptEl);
        scriptEl.remove();
      });
    }
  })();
}
