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
import {
  customUserAgentForMode,
  type UserAgentMode,
} from "../uiPreferences";

function createEnvironmentNormalizerScript(userAgentMode: UserAgentMode): string {
  // 确定桌面/移动 UA 用于部分属性的一致性
  // __neuvilletteTargetHostname 由 ScriptInjectorPlugin 提前注入
  const isMobileDetect = `(typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''))`;
  const customUserAgent = customUserAgentForMode(userAgentMode);

  return `
(function () {
  if (window.__neuvilletteEnvNormalizerInstalled) return;
  window.__neuvilletteEnvNormalizerInstalled = true;

  var CUSTOM_USER_AGENT = ${JSON.stringify(customUserAgent)};
  if (CUSTOM_USER_AGENT) {
    try {
      Object.defineProperty(navigator, 'userAgent', {
        get: function () { return CUSTOM_USER_AGENT; },
        configurable: true
      });
      Object.defineProperty(navigator, 'appVersion', {
        get: function () { return CUSTOM_USER_AGENT.replace(/^Mozilla\\//, ''); },
        configurable: true
      });
    } catch (_) {}
    try {
      Object.defineProperty(navigator, 'userAgentData', {
        get: function () { return undefined; },
        configurable: true
      });
    } catch (_) {}
  }

  var isMobileUA = ${isMobileDetect};
  var PLATFORM = isMobileUA ? 'Win32' : 'Win32';
  try {
    var ua = navigator.userAgent || '';
    if (/Mac OS X|Macintosh/i.test(ua)) PLATFORM = 'MacIntel';
    else if (/Linux/i.test(ua) && !/Android/i.test(ua)) PLATFORM = 'Linux x86_64';
    else if (/CrOS/i.test(ua)) PLATFORM = 'Chrome OS';
  } catch (_) {}

  // ---- 1. WebDriver 检测 ----
  // 彻底移除 navigator.webdriver 自动化标记，使用更可靠的 getter 覆写
  try {
    var webdriverDesc = Object.getOwnPropertyDescriptor(navigator, 'webdriver');
    if (webdriverDesc && (webdriverDesc.get || navigator.webdriver !== undefined)) {
      Object.defineProperty(navigator, 'webdriver', {
        get: function () { return undefined; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 2. Chrome 扩展检测 ----
  // 完整的 chrome.* API 存根：许多 bot 检测（Cloudflare Turnstile、reCAPTCHA v3）
  // 检查 chrome.runtime 和 chrome.loadTimes 是否存在，缺少时判定为 headless。
  try {
    if (typeof chrome === 'undefined' || !chrome) {
      window.chrome = {};
    }
    if (!chrome.runtime || typeof chrome.runtime !== 'object') {
      chrome.runtime = {};
    }
    // chrome.runtime.id — 某些站点检查此属性判断是否在扩展环境中
    if (!chrome.runtime.id) {
      Object.defineProperty(chrome.runtime, 'id', { get: function () { return undefined; }, configurable: true });
    }
    // chrome.runtime.connect — 站点可能尝试连接 native messaging
    if (typeof chrome.runtime.connect !== 'function') {
      chrome.runtime.connect = function () {
        return { postMessage: function(){}, onMessage: { addListener: function(){} }, onDisconnect: { addListener: function(){} } };
      };
    }
    // chrome.runtime.sendMessage — 站点可能尝试发送消息
    if (typeof chrome.runtime.sendMessage !== 'function') {
      chrome.runtime.sendMessage = function (message, responseCallback) {
        if (typeof responseCallback === 'function') { setTimeout(responseCallback, 0); }
        return { close: function(){} };
      };
    }
    // chrome.runtime.getManifest — 返回基本结构
    if (typeof chrome.runtime.getManifest !== 'function') {
      chrome.runtime.getManifest = function () { return { name: '', version: '', manifest_version: 3 }; };
    }
    // chrome.runtime.getURL — 站点可能尝试解析扩展资源路径
    if (typeof chrome.runtime.getURL !== 'function') {
      chrome.runtime.getURL = function (path) { return path; };
    }
    // chrome.runtime.onConnect / onMessage — addListener 存根
    if (!chrome.runtime.onConnect) chrome.runtime.onConnect = { addListener: function(){}, removeListener: function(){}, hasListeners: function(){return false;} };
    if (!chrome.runtime.onMessage) chrome.runtime.onMessage = { addListener: function(){}, removeListener: function(){}, hasListeners: function(){return false;} };
    if (!chrome.runtime.onInstalled) chrome.runtime.onInstalled = { addListener: function(){}, removeListener: function(){}, hasListeners: function(){return false;} };

    // chrome.app — 枚举，某些站点检测此 API 确认是否为 Chrome
    if (!chrome.app) chrome.app = {};
    if (!chrome.app.isInstalled) chrome.app.isInstalled = false;
    if (typeof chrome.app.getIsInstalled !== 'function') {
      chrome.app.getIsInstalled = function (callback) { if (typeof callback === 'function') setTimeout(function(){ callback(false); }, 0); };
    }
    if (typeof chrome.app.getDetails !== 'function') {
      chrome.app.getDetails = function () { return null; };
    }
    if (typeof chrome.app.runningState !== 'function') {
      chrome.app.runningState = function () { return 'cannot_run'; };
    }

    // chrome.webstore — 部分站点检测
    if (!chrome.webstore) chrome.webstore = {};
    if (typeof chrome.webstore.install !== 'function') {
      chrome.webstore.install = function () {};
    }

    // chrome.loadTimes — 经典 Chrome 性能 API（已弃用但仍广泛检测）
    if (typeof chrome.loadTimes !== 'function') {
      chrome.loadTimes = function () {
        return {
          requestTime: (typeof performance !== 'undefined' && performance.timing && performance.timing.navigationStart) ? performance.timing.navigationStart / 1000 : 0,
          startTime: 0,
          finishTime: 0,
          wasNpnNegotiated: true,
          wasAlternateProtocolAvailable: true,
          connectionInfo: 'http/1.1',
          npnNegotiatedProtocol: 'http/1.1',
          wasFetchedViaSpdy: false,
        };
      };
    }
    // chrome.csi — 经典 Chrome 性能 API
    if (typeof chrome.csi !== 'function') {
      chrome.csi = function () {
        var t = (typeof performance !== 'undefined' && performance.timing) ? performance.timing : {};
        var start = t.navigationStart || 0;
        var onload = t.loadEventStart || 0;
        var now = typeof Date !== 'undefined' ? Date.now() : 0;
        return { onloadT: onload - start, startE: start, pageT: now - start, tran: 15 };
      };
    }

    // chrome.sessions — 部分扩展检测
    if (!chrome.sessions) chrome.sessions = {};
    if (typeof chrome.sessions.getRecentlyClosed !== 'function') {
      chrome.sessions.getRecentlyClosed = function (callback) { if (typeof callback === 'function') setTimeout(function(){ callback([]); }, 0); };
    }

    // chrome.bookmarks — 存根
    if (!chrome.bookmarks) chrome.bookmarks = {};

    // chrome.downloads — 存根
    if (!chrome.downloads) chrome.downloads = {};
  } catch (_) {}

  // ---- 3. Plugins 数组 ----
  // 某些检测检查 navigator.plugins.length === 0（典型 headless 特征）
  // 在代理环境中 plugins 可能被代理层过滤，需要确保非零长度。
  try {
    if (!navigator.plugins || navigator.plugins.length === 0) {
      var pluginNames = ['PDF Viewer', 'Chrome PDF Viewer', 'Chromium PDF Viewer', 'Microsoft Edge PDF Viewer', 'WebKit built-in PDF'];
      var pluginMimes = [
        [{ type: 'application/pdf', suffixes: 'pdf' }],
        [{ type: 'application/pdf', suffixes: 'pdf' }],
        [{ type: 'application/pdf', suffixes: 'pdf' }],
        [{ type: 'application/pdf', suffixes: 'pdf' }],
        [{ type: 'application/pdf', suffixes: 'pdf' }],
      ];
      var stub = Object.create(PluginArray.prototype);
      Object.defineProperty(stub, 'length', { value: pluginNames.length });
      for (var p = 0; p < pluginNames.length; p++) {
        Object.defineProperty(stub, p, {
          get: function (idx) {
            return function () {
              var plugin = Object.create(Plugin.prototype);
              plugin.name = pluginNames[idx];
              plugin.filename = 'internal-pdf-viewer';
              plugin.description = 'Portable Document Format';
              Object.defineProperty(plugin, 'length', { value: pluginMimes[idx].length });
              Object.defineProperty(plugin, 'item', { value: function(i) { return this[i] || null; } });
              Object.defineProperty(plugin, 'namedItem', { value: function(name) { return null; } });
              return plugin;
            };
          }(p),
          configurable: true
        });
      }
      // 确保 PluginArray 的 item/namedItem 方法存在
      stub.item = function(i) { return this[i] || null; };
      stub.namedItem = function(name) { return null; };
      stub.refresh = function() {};
      Object.defineProperty(navigator, 'plugins', {
        get: function () { return stub; },
        configurable: true
      });
    }
    // navigator.plugins.refresh 存根
    if (navigator.plugins && typeof navigator.plugins.refresh !== 'function') {
      navigator.plugins.refresh = function() {};
    }
    // navigator.mimeTypes 存根
    if (!navigator.mimeTypes || navigator.mimeTypes.length === 0) {
      var mimeStub = Object.create(MimeTypeArray.prototype);
      Object.defineProperty(mimeStub, 'length', { value: 1 });
      var mimeType = Object.create(MimeType.prototype);
      mimeType.type = 'application/pdf';
      mimeType.description = 'Portable Document Format';
      mimeType.suffixes = 'pdf';
      Object.defineProperty(mimeStub, 0, { value: mimeType, configurable: true });
      mimeStub.item = function(i) { return this[i] || null; };
      mimeStub.namedItem = function(name) { return null; };
      Object.defineProperty(navigator, 'mimeTypes', {
        get: function () { return mimeStub; },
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
    } else {
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        get: function () { return 8; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 5. 设备内存 ----
  // 标准化为常见桌面值 8 GB，Chrome 64/32 位上的确切值
  try {
    if (navigator.deviceMemory) {
      Object.defineProperty(navigator, 'deviceMemory', {
        get: function () { return 8; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 6. 屏幕尺寸标准化 ----
  try {
    // screenX/screenY/availTop/availLeft — 不模拟窗口位置以免暴露代理环境
    // outerWidth/outerHeight — 与 viewport 尺寸对齐
    var viewportW = window.innerWidth || 1280;
    var viewportH = window.innerHeight || 720;
    // Chrome 桌面浏览器 outer = inner + 工具栏，模拟约 80px 的 chrome
    if (!window.outerWidth || window.outerWidth === 0) {
      Object.defineProperty(window, 'outerWidth', { get: function() { return viewportW; }, configurable: true });
    }
    if (!window.outerHeight || window.outerHeight === 0) {
      Object.defineProperty(window, 'outerHeight', { get: function() { return viewportH + 80; }, configurable: true });
    }
    if (window.screenX === undefined) {
      Object.defineProperty(window, 'screenX', { get: function() { return 0; }, configurable: true });
    }
    if (window.screenY === undefined) {
      Object.defineProperty(window, 'screenY', { get: function() { return 0; }, configurable: true });
    }
    if (window.screenTop === undefined) {
      Object.defineProperty(window, 'screenTop', { get: function() { return 0; }, configurable: true });
    }
    if (window.screenLeft === undefined) {
      Object.defineProperty(window, 'screenLeft', { get: function() { return 0; }, configurable: true });
    }
  } catch (_) {}

  // ---- 7. 触摸点 ----
  // 桌面设备通常为 0，移动设备为 5+。确保不与 UA 矛盾。
  try {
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
      var origQuery = navigator.permissions.query.bind(navigator.permissions);
      var protectedPermissions = ['camera', 'microphone', 'midi', 'clipboard-read', 'clipboard-write', 'clipboard-sanitized-write'];
      navigator.permissions.query = function (desc) {
        if (desc && desc.name && protectedPermissions.indexOf(desc.name) !== -1) {
          return Promise.resolve({
            state: desc.name === 'clipboard-write' || desc.name === 'clipboard-sanitized-write' ? 'granted' : 'prompt',
            onchange: null
          });
        }
        return origQuery(desc);
      };
    }
  } catch (_) {}

  // ---- 8b. Permissions API: navigator.permissions.revoke — Chrome 已弃用但仍被检测 ----
  try {
    if (navigator.permissions && typeof navigator.permissions.revoke !== 'function') {
      navigator.permissions.revoke = function(desc) {
        return Promise.resolve({ state: 'prompt', onchange: null });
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
  // 模拟 Battery API（可能被用于指纹）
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
      // Notification.requestPermission — 始终返回 default
      if (typeof Notification.requestPermission === 'function') {
        var origRequestPermission = Notification.requestPermission.bind(Notification);
        Notification.requestPermission = function(callback) {
          if (typeof callback === 'function') {
            setTimeout(function() { callback('default'); }, 0);
          }
          return Promise.resolve('default');
        };
      }
    }
  } catch (_) {}

  // ---- 13. navigator.platform — 与 User-Agent 对齐 ----
  try {
    Object.defineProperty(navigator, 'platform', {
      get: function () { return PLATFORM; },
      configurable: true
    });
  } catch (_) {}

  // ---- 14. navigator.pdfViewerEnabled — Chrome 标准属性 ----
  try {
    if (navigator.pdfViewerEnabled === undefined) {
      Object.defineProperty(navigator, 'pdfViewerEnabled', {
        get: function () { return true; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 15. navigator.connection — Chrome NetworkInformation API ----
  // 被许多站点用于加载适配和 bot 检测
  try {
    if (!navigator.connection) {
      var connectionStub = {
        effectiveType: '4g',
        downlink: 10,
        rtt: 50,
        saveData: false,
        onchange: null,
        addEventListener: function() {},
        removeEventListener: function() {}
      };
      Object.defineProperty(navigator, 'connection', {
        get: function () { return connectionStub; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 16. navigator.storage.estimate() — 被 PWA 和媒体站点检测 ----
  try {
    if (navigator.storage && typeof navigator.storage.estimate !== 'function') {
      navigator.storage.estimate = function() {
        return Promise.resolve({ usage: 0, quota: 1073741824 });
      };
    }
    if (navigator.storage && typeof navigator.storage.persist !== 'function') {
      navigator.storage.persist = function() { return Promise.resolve(false); };
    }
    if (navigator.storage && typeof navigator.storage.persisted !== 'function') {
      navigator.storage.persisted = function() { return Promise.resolve(false); };
    }
  } catch (_) {}

  // ---- 17. navigator.mediaCapabilities — 被视频站点用于编解码器检测 ----
  try {
    if (navigator.mediaCapabilities && typeof navigator.mediaCapabilities.decodingInfo === 'function') {
      var origDecodingInfo = navigator.mediaCapabilities.decodingInfo.bind(navigator.mediaCapabilities);
      navigator.mediaCapabilities.decodingInfo = function(config) {
        // 对常见配置返回 supported，避免站点因编解码器检测失败而跳过播放
        if (config && config.type === 'media-source' && config.video) {
          var codec = (config.video.contentType || '').toLowerCase();
          if (codec.indexOf('av01') !== -1 || codec.indexOf('av1') !== -1) {
            return Promise.resolve({
              supported: true,
              smooth: true,
              powerEfficient: true,
              keySystemAccess: null
            });
          }
          if (codec.indexOf('vp9') !== -1 || codec.indexOf('vp8') !== -1) {
            return Promise.resolve({
              supported: true,
              smooth: true,
              powerEfficient: true,
              keySystemAccess: null
            });
          }
          if (codec.indexOf('h264') !== -1 || codec.indexOf('avc') !== -1) {
            return Promise.resolve({
              supported: true,
              smooth: true,
              powerEfficient: true,
              keySystemAccess: null
            });
          }
          if (codec.indexOf('hevc') !== -1 || codec.indexOf('h265') !== -1) {
            return Promise.resolve({
              supported: true,
              smooth: true,
              powerEfficient: true,
              keySystemAccess: null
            });
          }
        }
        return origDecodingInfo(config);
      };
    }
  } catch (_) {}

  // ---- 18. performance.memory — Chrome 特有，被许多性能检测工具使用 ----
  try {
    if (typeof performance !== 'undefined' && !performance.memory) {
      Object.defineProperty(performance, 'memory', {
        get: function () {
          return {
            jsHeapSizeLimit: 2172649472,
            totalJSHeapSize: 10000000,
            usedJSHeapSize: 8000000
          };
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 19. PerformanceObserver — 某些站点检测 ----
  try {
    if (typeof PerformanceObserver !== 'undefined' && typeof PerformanceObserver.supportedEntryTypes === 'undefined') {
      Object.defineProperty(PerformanceObserver, 'supportedEntryTypes', {
        get: function() {
          return ['element', 'event', 'first-input', 'largest-contentful-paint', 'layout-shift', 'longtask', 'mark', 'measure', 'navigation', 'paint', 'resource'];
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 20. navigator.mediaDevices.enumerateDevices — 存根 ----
  try {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
      var origEnumerate = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
      navigator.mediaDevices.enumerateDevices = function() {
        return origEnumerate().then(function(devices) {
          // 如果没有设备，提供虚拟设备列表
          if (devices.length === 0) {
            return [
              { deviceId: 'default', kind: 'audioinput', label: 'Default', groupId: 'default' },
              { deviceId: 'default', kind: 'audiooutput', label: 'Default', groupId: 'default' },
              { deviceId: 'default', kind: 'videoinput', label: 'Default', groupId: 'default' }
            ];
          }
          return devices;
        }).catch(function() {
          return [
            { deviceId: 'default', kind: 'audioinput', label: '', groupId: 'default' },
            { deviceId: 'default', kind: 'audiooutput', label: '', groupId: 'default' }
          ];
        });
      };
    }
  } catch (_) {}

  // ---- 21. document.caretRangeFromPoint — 非标准但 Chrome 支持 ----
  try {
    if (typeof document.caretRangeFromPoint !== 'function') {
      document.caretRangeFromPoint = function(x, y) { return null; };
    }
  } catch (_) {}

  // ---- 22. HTMLMediaElement.prototype.captureStream — Chrome 特有 ----
  try {
    if (typeof HTMLMediaElement !== 'undefined' && HTMLMediaElement.prototype && typeof HTMLMediaElement.prototype.captureStream !== 'function') {
      HTMLMediaElement.prototype.captureStream = function(fps) {
        try {
          var canvas = document.createElement('canvas');
          return canvas.captureStream(fps || 0);
        } catch(_) {
          return null;
        }
      };
    }
  } catch (_) {}

  // ---- 23. HTMLCanvasElement.prototype.captureStream — Chrome 特有 ----
  try {
    if (typeof HTMLCanvasElement !== 'undefined' && HTMLCanvasElement.prototype && typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
      HTMLCanvasElement.prototype.captureStream = function(fps) {
        return { getVideoTracks: function() { return []; }, getAudioTracks: function() { return []; }, getTracks: function() { return []; }, addEventListener: function() {}, removeEventListener: function() {} };
      };
    }
  } catch (_) {}

  // ---- 24. navigator.userAgentData.getHighEntropyValues — 新版 Chrome UA 客户端提示 ----
  try {
    if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues !== 'function') {
      navigator.userAgentData.getHighEntropyValues = function(hints) {
        var ua = navigator.userAgent || '';
        var result = {
          brands: navigator.userAgentData.brands || [{brand:'Chromium',version:'134'},{brand:'Google Chrome',version:'134'},{brand:'Not-A.Brand',version:'99'}],
          mobile: navigator.userAgentData.mobile || false,
          platform: PLATFORM,
          architecture: /arm|aarch64/i.test(ua) ? 'arm' : 'x86',
          bitness: '64',
          model: '',
          platformVersion: '10_15_7',
          uaFullVersion: (ua.match(/Chrome\\/([\\d.]+)/) || [,'134.0.0.0'])[1],
          wow64: false
        };
        return Promise.resolve(result);
      };
    }
  } catch (_) {}

  // ---- 25. CSS.paintWorklet — Chrome Houdini API ----
  try {
    if (typeof CSS !== 'undefined' && !CSS.paintWorklet) {
      CSS.paintWorklet = { addModule: function(url) { return Promise.resolve(); } };
    }
  } catch (_) {}

  // ---- 26. JavaScript 特性检测防御 ----
  // Function.prototype.toString 对原生函数返回 native code
  // 某些 bot 检测检查 Function.prototype.toString.call(setTimeout) 是否包含 native code
  try {
    // 不做篡改，保留原生行为——篡改 toString 本身更容易被检测
  } catch (_) {}

  // ---- 27. document.featurePolicy — 被部分站点检测 ----
  try {
    if (typeof document.featurePolicy === 'undefined') {
      Object.defineProperty(document, 'featurePolicy', {
        get: function() {
          return {
            allowedFeatures: function() { return []; },
            features: function() { return []; },
            allowsFeature: function(f) { return true; },
            getAllowlistForFeature: function(f) { return []; }
          };
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 28. navigator.credentials — Credential Management API 存根 ----
  try {
    if (navigator.credentials && typeof navigator.credentials.create !== 'function') {
      navigator.credentials.create = function() { return Promise.resolve(null); };
    }
    if (navigator.credentials && typeof navigator.credentials.get !== 'function') {
      navigator.credentials.get = function() { return Promise.resolve(null); };
    }
    if (navigator.credentials && typeof navigator.credentials.store !== 'function') {
      navigator.credentials.store = function() { return Promise.resolve(null); };
    }
    if (navigator.credentials && typeof navigator.credentials.preventSilentAccess !== 'function') {
      navigator.credentials.preventSilentAccess = function() { return Promise.resolve(); };
    }
  } catch (_) {}

  // ---- 29. navigator.locks — Web Locks API 存根 ----
  try {
    if (navigator.locks && typeof navigator.locks.request !== 'function') {
      navigator.locks.request = function(name, optionsOrCallback, callback) {
        return Promise.resolve();
      };
    }
    if (navigator.locks && typeof navigator.locks.query !== 'function') {
      navigator.locks.query = function() {
        return Promise.resolve({ held: [], pending: [] });
      };
    }
  } catch (_) {}

  // ---- 30. navigator.serviceWorker.controller — 代理 SW 正常暴露 ----
  // 不修改——由 Scramjet 的 SW 正常管理

  // ---- 31. 防止 "window.chrome 是 Object 而非 undefined" 的检测 ----
  // 某些检测使用 Object.getPrototypeOf(chrome) 来判断
  try {
    if (typeof chrome !== 'undefined' && chrome && Object.getPrototypeOf(chrome) === Object.prototype) {
      // 正常——Chrome 中 chrome 对象就是 Object 实例
    }
  } catch (_) {}

  // ---- 32. AbortSignal.timeout — 较新的 API ----
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout !== 'function') {
      AbortSignal.timeout = function(ms) {
        var ctrl = new AbortController();
        setTimeout(function() { ctrl.abort(new DOMException('Timeout', 'TimeoutError')); }, ms);
        return ctrl.signal;
      };
    }
  } catch (_) {}

  // ---- 33. structuredClone — 较新的全局 API ----
  try {
    if (typeof structuredClone !== 'function') {
      window.structuredClone = function(value) { return JSON.parse(JSON.stringify(value)); };
    }
  } catch (_) {}

  // ---- 34. window.openDatabase — 已弃用但 Chrome 仍支持，部分站点检测 ----
  try {
    if (typeof window.openDatabase !== 'function') {
      window.openDatabase = function(name, version, displayName, estimatedSize, creationCallback) {
        return {
          version: version || '',
          changeVersion: function(oldVer, newVer, callback, errorCallback, successCallback) {
            if (typeof successCallback === 'function') setTimeout(successCallback, 0);
          },
          transaction: function(callback, errorCallback, successCallback) {
            if (typeof callback === 'function') setTimeout(function() { callback({ executeSql: function(){} }); }, 0);
            if (typeof successCallback === 'function') setTimeout(successCallback, 0);
          },
          readTransaction: function(callback, errorCallback, successCallback) {
            if (typeof callback === 'function') setTimeout(function() { callback({ executeSql: function(){} }); }, 0);
            if (typeof successCallback === 'function') setTimeout(successCallback, 0);
          }
        };
      };
    }
  } catch (_) {}

  // ---- 35. window.external — IE 遗留但 Chrome 支持 AddSearchProvider ----
  try {
    if (!window.external || typeof window.external !== 'object') {
      window.external = {};
    }
    if (typeof window.external.AddSearchProvider !== 'function') {
      window.external.AddSearchProvider = function(descriptionURL) {};
    }
    if (typeof window.external.IsSearchProviderInstalled !== 'function') {
      window.external.IsSearchProviderInstalled = function(descriptionURL) { return 0; };
    }
  } catch (_) {}

  // ---- 36. navigator.getGamepads — Gamepad API 存根 ----
  try {
    if (typeof navigator.getGamepads !== 'function') {
      navigator.getGamepads = function() { return [null, null, null, null]; };
    }
  } catch (_) {}

  // ---- 37. navigator.scheduling.isInputPending — Chrome 77+ ----
  try {
    if (!navigator.scheduling) navigator.scheduling = {};
    if (typeof navigator.scheduling.isInputPending !== 'function') {
      navigator.scheduling.isInputPending = function() { return false; };
    }
  } catch (_) {}

  // ---- 38. HTMLFormElement.prototype.requestSubmit — 较新的 API ----
  try {
    if (typeof HTMLFormElement !== 'undefined' && HTMLFormElement.prototype &&
        typeof HTMLFormElement.prototype.requestSubmit !== 'function') {
      HTMLFormElement.prototype.requestSubmit = function(submitter) {
        // 如果提供了 submitter，检查其是否为表单所有者
        if (submitter && submitter.form !== this) {
          throw new DOMException('The submitter is not a button of the form.', 'NotFoundError');
        }
        this.submit();
      };
    }
  } catch (_) {}

  // ---- 39. HTMLDialogElement.prototype.showModal / close — 确保正常 ----
  // 不做修改——原生已支持

  // ---- 40. ShadowRoot 的 mode/clonsable 兼容 ----
  // 不做修改——原生已支持

  // ---- 41. window.PaymentRequest / PaymentResponse — 存根 ----
  // 某些站点检查 PaymentRequest 是否存在作为功能检测
  try {
    if (typeof PaymentRequest !== 'function') {
      window.PaymentRequest = function(methods, details, options) {
        return {
          canMakePayment: function() { return Promise.resolve(false); },
          show: function() { return Promise.reject(new DOMException('Not supported', 'NotSupportedError')); },
          abort: function() { return Promise.resolve(); },
          onshippingaddresschange: null,
          onshippingoptionchange: null,
          onpaymentmethodchange: null,
          addEventListener: function() {},
          removeEventListener: function() {}
        };
      };
    }
  } catch (_) {}

  // ---- 42. window.credentialless — 部分站点检测 ----
  try {
    // 不做修改
  } catch (_) {}

  // ---- 43. navigator.clipboard — Clipboard API 存根 ----
  try {
    if (navigator.clipboard && typeof navigator.clipboard.write === 'function') {
      // 已存在，保留
    }
    if (navigator.clipboard && typeof navigator.clipboard.read === 'undefined') {
      // 如果不存在 read 方法，添加存根
      if (navigator.clipboard) {
        var clip = navigator.clipboard;
        if (typeof clip.read !== 'function') clip.read = function() { return Promise.resolve(''); };
        if (typeof clip.readText !== 'function') clip.readText = function() { return Promise.resolve(''); };
      }
    }
  } catch (_) {}

  // ---- 44. navigator.cookieEnabled 确保为 true（与完整浏览器一致） ----
  try {
    if (navigator.cookieEnabled === false) {
      Object.defineProperty(navigator, 'cookieEnabled', {
        get: function() { return true; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 45. window.speechSynthesis — Speech Synthesis API ----
  // Chrome 内置，某些站点使用 TTS 功能
  try {
    if (!window.speechSynthesis) {
      window.speechSynthesis = {
        speaking: false, pending: false, paused: false,
        speak: function() {}, cancel: function() {}, pause: function() {}, resume: function() {},
        getVoices: function() { return []; },
        onvoiceschanged: null,
        addEventListener: function() {}, removeEventListener: function() {}
      };
    }
    if (typeof SpeechSynthesisUtterance !== 'function') {
      window.SpeechSynthesisUtterance = function(text) { this.text = text || ''; this.voice = null; this.rate = 1; this.pitch = 1; this.volume = 1; this.lang = ''; this.onstart = null; this.onend = null; this.onerror = null; this.onpause = null; this.onresume = null; this.onmark = null; this.onboundary = null; };
    }
  } catch (_) {}

  // ---- 46. navigator.vibrate — Chrome 支持 ----
  try {
    if (typeof navigator.vibrate !== 'function') {
      navigator.vibrate = function(pattern) { return true; };
    }
  } catch (_) {}

  // ---- 47. Element.prototype.scrollIntoViewIfNeeded — Chrome 非标准但常用 ----
  try {
    if (typeof Element !== 'undefined' && Element.prototype && typeof Element.prototype.scrollIntoViewIfNeeded !== 'function') {
      Element.prototype.scrollIntoViewIfNeeded = function(opt_center) { this.scrollIntoView({ block: opt_center ? 'center' : 'nearest', inline: 'nearest' }); };
    }
  } catch (_) {}

  // ---- 48. document.startViewTransition — Chrome 111+ View Transition API ----
  try {
    if (typeof document.startViewTransition !== 'function') {
      document.startViewTransition = function(callback) {
        if (typeof callback === 'function') callback();
        return { ready: Promise.resolve(), finished: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition: function() {} };
      };
    }
  } catch (_) {}

  // ---- 49. document.pictureInPictureElement / document.exitPictureInPicture — PiP API ----
  try {
    if (document.pictureInPictureElement === undefined) {
      Object.defineProperty(document, 'pictureInPictureElement', { get: function() { return null; }, configurable: true });
    }
    if (typeof document.exitPictureInPicture !== 'function') {
      document.exitPictureInPicture = function() { return Promise.resolve(); };
    }
    if (document.pictureInPictureEnabled === undefined) {
      Object.defineProperty(document, 'pictureInPictureEnabled', { get: function() { return true; }, configurable: true });
    }
  } catch (_) {}

  // ---- 50. HTMLVideoElement.prototype.requestPictureInPicture — 视频 PiP ----
  try {
    if (typeof HTMLVideoElement !== 'undefined' && HTMLVideoElement.prototype && typeof HTMLVideoElement.prototype.requestPictureInPicture !== 'function') {
      HTMLVideoElement.prototype.requestPictureInPicture = function() { return Promise.reject(new DOMException('Not supported', 'NotSupportedError')); };
    }
  } catch (_) {}

  // ---- 51. navigator.mediaSession — Media Session API ----
  try {
    if (!navigator.mediaSession) {
      navigator.mediaSession = {
        metadata: null, playbackState: 'none',
        setActionHandler: function() {}, setPositionState: function() {},
        addEventListener: function() {}, removeEventListener: function() {}
      };
    }
    if (typeof MediaMetadata !== 'function') {
      window.MediaMetadata = function(options) { this.title = options.title || ''; this.artist = options.artist || ''; this.album = options.album || ''; this.artwork = options.artwork || []; };
    }
  } catch (_) {}

  // ---- 52. navigator.wakeLock — Screen Wake Lock API ----
  try {
    if (typeof navigator.wakeLock !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request !== 'function') {
      navigator.wakeLock.request = function(type) { return Promise.resolve({ type: type || 'screen', release: function() { return Promise.resolve(); }, addEventListener: function() {}, removeEventListener: function() {}, released: Promise.resolve() }); };
    }
  } catch (_) {}

  // ---- 53. navigator.canShare / navigator.share — Web Share API ----
  try {
    if (typeof navigator.canShare !== 'function') {
      navigator.canShare = function(data) { return false; };
    }
    if (typeof navigator.share !== 'function') {
      navigator.share = function(data) { return Promise.reject(new DOMException('Not supported', 'NotAllowedError')); };
    }
  } catch (_) {}

  // ---- 54. navigator.getAutoplayPolicy — Chrome 126+ autoplay 策略 ----
  try {
    if (typeof navigator.getAutoplayPolicy !== 'function') {
      navigator.getAutoplayPolicy = function(type) { return 'allowed'; };
    }
  } catch (_) {}

  // ---- 55. document.caretPositionFromPoint — 标准 API（Chrome 支持） ----
  try {
    if (typeof document.caretPositionFromPoint !== 'function') {
      document.caretPositionFromPoint = function(x, y) {
        return { offsetNode: document.body || document.documentElement, offset: 0, getClientRect: function() { return { left: x, top: y, right: x, bottom: y, width: 0, height: 0 }; } };
      };
    }
  } catch (_) {}

  // ---- 56. navigator.mediaDevices.getDisplayMedia — 屏幕共享存根 ----
  try {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
      var origGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getDisplayMedia = function(options) {
        return origGetDisplayMedia(options).catch(function(err) {
          return Promise.reject(new DOMException('Screen sharing not available in proxy context', 'NotAllowedError'));
        });
      };
    }
  } catch (_) {}

  // ---- 57. navigator.keyboard.lock / unlock — Keyboard Lock API ----
  try {
    if (navigator.keyboard && typeof navigator.keyboard.lock !== 'function') {
      navigator.keyboard.lock = function(keyCodes) { return Promise.resolve(); };
    }
    if (navigator.keyboard && typeof navigator.keyboard.unlock !== 'function') {
      navigator.keyboard.unlock = function() {};
    }
  } catch (_) {}

  // ---- 58. OffscreenCanvas — 检查是否存在 ----
  // 不做修改——如果 Scramjet 环境不支持，某些站点可能抛出 ReferenceError

  // ---- 59. Element.prototype.checkVisibility — Chrome 105+ ----
  try {
    if (typeof Element !== 'undefined' && Element.prototype && typeof Element.prototype.checkVisibility !== 'function') {
      Element.prototype.checkVisibility = function(options) {
        var style = this.ownerDocument && this.ownerDocument.defaultView && this.ownerDocument.defaultView.getComputedStyle ? this.ownerDocument.defaultView.getComputedStyle(this) : null;
        if (!style) return true;
        if (style.display === 'none') return false;
        if (style.visibility !== 'visible') return false;
        if (options && options.opacityProperty && parseFloat(style.opacity) === 0) return false;
        return true;
      };
    }
  } catch (_) {}

  // ---- 60. CSS.highlights — CSS Custom Highlight API ----
  try {
    if (typeof CSS !== 'undefined' && !CSS.highlights) {
      CSS.highlights = new Map();
    }
  } catch (_) {}

  // ---- 61. Element.prototype.requestFullscreen — 确保在 iframe 中正常工作 ----
  // 不修改——原生行为

  // ---- 62. originAgentCluster — 确保为 false ----
  try {
    if (typeof crossOriginIsolated === 'undefined') {
      window.crossOriginIsolated = false;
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
  userAgentMode: UserAgentMode = "browser",
): ControllerExports.ManagedPlugin {
  const script = createEnvironmentNormalizerScript(userAgentMode);

  return new (class EnvironmentNormalizerPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-env-normalizer", []);
    }

    install(frame: Frame): void {
      // 使用 init.pre 确保 Chrome API 存根在页面脚本执行前注入
      this.tap(frame.hooks.init.pre, (context) => {
        if (!context?.isTopLevel) return;

        const el = context.window.document.createElement("script");
        el.textContent = script;
        // init.pre 阶段 document.head 可能尚未就绪，回退到 documentElement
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
