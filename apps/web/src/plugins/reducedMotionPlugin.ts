/**
 * reducedMotionPlugin — 让代理内页面默认进入减弱动效模式。
 *
 * 目标页面可能通过 JS 的 matchMedia 或 CSS 动画实现动效；这里同时覆盖
 * prefers-reduced-motion 查询和基础 CSS 动画/过渡，避免页面在 iframe 内持续闪动。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

export function createReducedMotionScript(): string {
  return `
(function () {
  if (window.__neuvilletteReducedMotionInstalled) return;
  window.__neuvilletteReducedMotionInstalled = true;

  function createReducedMotionQuery(query) {
    var normalized = String(query || '').toLowerCase();
    var isReducedQuery = normalized.indexOf('prefers-reduced-motion') !== -1;
    var matches = isReducedQuery
      ? normalized.indexOf('no-preference') === -1
      : false;
    return {
      media: String(query || ''),
      matches: matches,
      onchange: null,
      addListener: function () {},
      removeListener: function () {},
      addEventListener: function () {},
      removeEventListener: function () {},
      dispatchEvent: function () { return true; }
    };
  }

  try {
    var nativeMatchMedia = typeof window.matchMedia === 'function'
      ? window.matchMedia.bind(window)
      : null;
    window.matchMedia = function (query) {
      if (String(query || '').toLowerCase().indexOf('prefers-reduced-motion') !== -1) {
        return createReducedMotionQuery(query);
      }
      return nativeMatchMedia ? nativeMatchMedia(query) : createReducedMotionQuery(query);
    };
  } catch (_) {}

  function installStyle() {
    if (!document || document.getElementById('__neuvillette_reduced_motion')) return;
    var style = document.createElement('style');
    style.id = '__neuvillette_reduced_motion';
    style.textContent = '*,*::before,*::after{animation-duration:0.01ms!important;animation-iteration-count:1!important;transition-duration:0.01ms!important;scroll-behavior:auto!important;}';
    (document.head || document.documentElement || document.body || document).appendChild(style);
  }

  installStyle();
  if (document && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installStyle, { once: true });
  }
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createReducedMotionPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const script = createReducedMotionScript();

  return new (class ReducedMotionPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-reduced-motion", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.pre, (context) => {
        if (!context?.isTopLevel) return;

        const el = context.window.document.createElement("script");
        el.textContent = script;
        const parent = context.window.document.head
          || context.window.document.documentElement
          || context.window.document.body;
        if (parent) {
          parent.append(el);
          el.remove();
        }
      });
    }
  })();
}
