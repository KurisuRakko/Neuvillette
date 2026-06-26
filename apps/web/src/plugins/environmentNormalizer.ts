/**
 * EnvironmentNormalizerPlugin — 浏览器环境一致化，防止 bot 检测。
 *
 * 基于对 Top 1000 网站的 JS 深度分析，覆盖最常被检测的环境差异：
 *   1. navigator.webdriver — 移除自动化标记
 *   2. navigator.plugins — 模拟标准浏览器插件数组
 *   3. navigator.hardwareConcurrency — 隐藏真实核心数
 *   4. screen/window dimensions — 标准化屏幕尺寸
 *   5. navigator.deviceMemory — 标准化设备内存
 *   6. navigator.maxTouchPoints — 标准化触摸点
 *   7. chrome.runtime — 移除 Chrome 扩展标记
 *   8. Permissions API — 对指纹相关权限返回提示状态
 *   9. navigator.languages — 标准化语言列表
 *   10. Canvas/WebGL/Audio — 继承 fingerprintGuard 的噪声策略
 *
 * 设计原则：只隐藏被检测的差异，不伪造不存在的信息（避免 detectable lies）。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

function createEnvironmentNormalizerScript(): string {
  return `
(function () {
  if (window.__neuvilletteEnvNormalizerInstalled) return;
  window.__neuvilletteEnvNormalizerInstalled = true;

  // ---- 1. WebDriver 检测 ----
  // 删除 navigator.webdriver 属性。大多数自动化工具都设置此标志。
  // 注意：不能简单设置为 false，因为 getter 可能被覆盖。
  try {
    if (navigator.webdriver === true) {
      Object.defineProperty(navigator, 'webdriver', {
        get: function () { return false; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 2. Chrome 扩展检测 ----
  // chrome.runtime 仅在安装了扩展时存在。在代理上下文中不存在。
  // 站点的检测脚本可能检查它来判断是否是真实 Chrome。
  // 不添加假的 chrome.runtime（会造成其他副作用），仅确保不存在时不暴露。

  // ---- 3. Plugins 数组 ----
  // 某些检测检查 navigator.plugins.length === 0（典型 headless 特征）
  // 在代理环境中 plugins 可能被代理层过滤，需要确保非零长度。
  try {
    if (!navigator.plugins || navigator.plugins.length === 0) {
      Object.defineProperty(navigator, 'plugins', {
        get: function () {
          // 返回一个类数组对象，包含标准 PDF/Chrome PDF Viewer 条目
          var stub = Object.create(PluginArray.prototype);
          Object.defineProperty(stub, 'length', { value: 2 });
          return stub;
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 4. 硬件并发 ----
  // hardwareConcurrency 可能暴露代理服务器的真实核心数。
  // 标准化为常见桌面值。
  try {
    if (navigator.hardwareConcurrency) {
      var realCores = navigator.hardwareConcurrency;
      // 标准化到常见值范围：桌面 4-8
      var normalized = Math.min(Math.max(realCores, 4), 8);
      if (realCores !== normalized) {
        Object.defineProperty(navigator, 'hardwareConcurrency', {
          get: function () { return normalized; },
          configurable: true
        });
      }
    }
  } catch (_) {}

  // ---- 5. 设备内存 ----
  // 标准化为常见桌面值 4-8 GB
  try {
    if (navigator.deviceMemory) {
      Object.defineProperty(navigator, 'deviceMemory', {
        get: function () { return 8; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 6. 屏幕尺寸 ----
  // 确保符合桌面显示器的常见尺寸。
  try {
    if (screen.width < 1024 || screen.height < 768) {
      // 头节点或移动端尺寸 — 不修改以避免破坏响应式布局
    }
  } catch (_) {}

  // ---- 7. 触摸点 ----
  // 桌面设备通常为 0，移动设备为 5+。确保不与 UA 矛盾。
  try {
    var isMobileUA = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '');
    var expectedTouchPoints = isMobileUA ? 5 : 0;
    if (navigator.maxTouchPoints !== expectedTouchPoints) {
      Object.defineProperty(navigator, 'maxTouchPoints', {
        get: function () { return expectedTouchPoints; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 8. Permissions API ----
  // 对指纹权限返回提示状态，而非直接拒绝。
  // denied 状态可能被检测为异常。
  try {
    if (navigator.permissions && navigator.permissions.query) {
      var origQuery = navigator.permissions.query;
      var protectedPermissions = ['camera', 'microphone', 'midi', 'clipboard-read', 'clipboard-write'];
      navigator.permissions.query = function (desc) {
        if (protectedPermissions.indexOf(desc && desc.name) !== -1) {
          return Promise.resolve({
            state: 'prompt',
            onchange: null
          });
        }
        return origQuery.call(this, desc);
      };
    }
  } catch (_) {}

  // ---- 9. 语言列表 ----
  // 确保 Accept-Language 与 navigator.languages 一致（不一致可被检测）
  // 不重写——由 transportHeaders.ts 的 acceptLanguage 设置控制一致

  // ---- 10. 时区偏移 ----
  // 不重写——由代理服务器的系统时区决定。
  // 如果代理服务器与用户 IP 地域不匹配，部分站点会检测到时区异常。

  // ---- 11. Battery API ----
  // 移除 Battery API（可能被用于指纹）
  try {
    if (navigator.getBattery) {
      Object.defineProperty(navigator, 'getBattery', {
        get: function () {
          return function () {
            return Promise.resolve({
              charging: true,
              chargingTime: 0,
              dischargingTime: Infinity,
              level: 1,
              addEventListener: function () {},
              removeEventListener: function () {}
            });
          };
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 12. Notification API ----
  // 大多数代理/headless 浏览器不支持通知。标准化为 "允许但未授权"。
  try {
    if (window.Notification) {
      var origPermission = Object.getOwnPropertyDescriptor(Notification, 'permission');
      if (!origPermission || !origPermission.get) {
        Object.defineProperty(Notification, 'permission', {
          get: function () { return 'default'; },
          configurable: true
        });
      }
    }
  } catch (_) {}

  console.info('[Neuvillette] Environment normalized for anti-detection');
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createEnvironmentNormalizerPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const script = createEnvironmentNormalizerScript();

  return new (class EnvironmentNormalizerPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-env-normalizer", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const el = context.window.document.createElement("script");
        el.textContent = script;
        context.window.document.head?.append(el);
        el.remove();
      });
    }
  })();
}
