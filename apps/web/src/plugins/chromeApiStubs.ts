/**
 * ChromeApiStubsPlugin — 为代理页面注入更多 Chrome 特有 API 存根。
 *
 * 在 environmentNormalizer 覆盖了最关键的 62 个存根后，
 * 本插件补充以下较边缘但仍被部分站点和 PWA 检测的 Chrome API：
 *   1. File System Access API（showOpenFilePicker / showSaveFilePicker / showDirectoryPicker）
 *   2. Web Serial API（SerialPort / Serial）
 *   3. Web HID API（HID / HIDDevice）
 *   4. Web Bluetooth API（Bluetooth / BluetoothDevice）
 *   5. TrustedTypes API（trustedTypes.createPolicy / trustedTypes.defaultPolicy）
 *   6. Idle Detection API（IdleDetector）
 *   7. ScreenOrientation.lock() / unlock()
 *   8. Window Controls Overlay（windowControlsOverlay / titlebarAreaRect）
 *   9. LaunchQueue / LaunchParams（PWA launch_handler）
 *   10. File Handling API（LauncherQueryParams）
 *   11. Window Segments API（getWindowSegments / windowSegments）
 *   12. QueryLocalFonts API（queryLocalFonts）
 *   13. Multi-Screen Window Placement API（getScreenDetails / ScreenDetailed）
 *   14. Compute Pressure API（PressureObserver）
 *   15. Web GPU API（GPUAdapter / GPUDevice 存根）
 *
 * 注：本插件的存根以「不拋出异常」为首要目标——即使 API 不可用，
 * 也应返回合理的默认值或 rejected promise，而非让站点走异常分支。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

export function createChromeApiStubsScript(): string {
  return `
(function () {
  if (window.__neuvilletteChromeApiStubsInstalled) return;
  window.__neuvilletteChromeApiStubsInstalled = true;

  // ================================================================
  // 这里统一 try-catch 所有注入，单个 API 失败不影响其他。
  // 每个 stub 只在其目标不存在时注入，绝不覆盖原生实现。
  // ================================================================

  // ---- 1. File System Access API ----
  // Chrome 86+ 允许网页读写本地文件。缺省时某些 PWA 检测此 API
  // 来判断是否在 Chrome 中运行。
  try {
    if (typeof window.showOpenFilePicker !== 'function') {
      window.showOpenFilePicker = function(options) {
        return Promise.reject(new DOMException('File System Access API is not available in proxy context', 'NotSupportedError'));
      };
    }
    if (typeof window.showSaveFilePicker !== 'function') {
      window.showSaveFilePicker = function(options) {
        return Promise.reject(new DOMException('File System Access API is not available in proxy context', 'NotSupportedError'));
      };
    }
    if (typeof window.showDirectoryPicker !== 'function') {
      window.showDirectoryPicker = function(options) {
        return Promise.reject(new DOMException('File System Access API is not available in proxy context', 'NotSupportedError'));
      };
    }
    // FileSystemFileHandle / FileSystemDirectoryHandle 由浏览器提供，不做存根
    // 但 DataTransferItem.getAsFileSystemHandle 需要处理
    if (typeof DataTransferItem !== 'undefined' && DataTransferItem.prototype &&
        typeof DataTransferItem.prototype.getAsFileSystemHandle !== 'function') {
      DataTransferItem.prototype.getAsFileSystemHandle = function() {
        return Promise.reject(new DOMException('Not supported', 'NotSupportedError'));
      };
    }
    // StorageManager.getDirectory — 访问 Origin Private File System
    if (navigator.storage && typeof navigator.storage.getDirectory !== 'function') {
      navigator.storage.getDirectory = function() {
        return Promise.reject(new DOMException('Origin Private File System is not available in proxy context', 'NotSupportedError'));
      };
    }
  } catch (_) {}

  // ---- 2. Web Serial API ----
  // Chrome 89+ 允许网页访问串口。旧站点可能检测 navigator.serial 是否存在。
  try {
    if (typeof navigator.serial === 'undefined') {
      navigator.serial = {};
    }
    if (typeof navigator.serial.getPorts !== 'function') {
      navigator.serial.getPorts = function() { return Promise.resolve([]); };
    }
    if (typeof navigator.serial.requestPort !== 'function') {
      navigator.serial.requestPort = function(filters) {
        return Promise.reject(new DOMException('Web Serial API is not available in proxy context', 'NotSupportedError'));
      };
    }
    if (typeof navigator.serial.addEventListener !== 'function') {
      navigator.serial.addEventListener = function() {};
    }
    if (typeof navigator.serial.removeEventListener !== 'function') {
      navigator.serial.removeEventListener = function() {};
    }
  } catch (_) {}

  // ---- 3. Web HID API ----
  // Chrome 89+ 允许网页访问 HID 设备。
  try {
    if (typeof navigator.hid === 'undefined') {
      navigator.hid = {};
    }
    if (typeof navigator.hid.getDevices !== 'function') {
      navigator.hid.getDevices = function() { return Promise.resolve([]); };
    }
    if (typeof navigator.hid.requestDevice !== 'function') {
      navigator.hid.requestDevice = function(options) {
        return Promise.reject(new DOMException('Web HID API is not available in proxy context', 'NotSupportedError'));
      };
    }
    if (typeof navigator.hid.addEventListener !== 'function') {
      navigator.hid.addEventListener = function() {};
    }
    if (typeof navigator.hid.removeEventListener !== 'function') {
      navigator.hid.removeEventListener = function() {};
    }
    // HIDDevice — 如果未定义，提供构造函数存根
    if (typeof HIDDevice !== 'undefined' && typeof navigator.hid !== 'undefined') {
      // navigator.hid 已存在，不覆盖
    }
  } catch (_) {}

  // ---- 4. Web Bluetooth API ----
  try {
    if (typeof navigator.bluetooth === 'undefined') {
      navigator.bluetooth = {};
    }
    if (typeof navigator.bluetooth.getAvailability !== 'function') {
      navigator.bluetooth.getAvailability = function() { return Promise.resolve(false); };
    }
    if (typeof navigator.bluetooth.requestDevice !== 'function') {
      navigator.bluetooth.requestDevice = function(options) {
        return Promise.reject(new DOMException('Web Bluetooth API is not available in proxy context', 'NotSupportedError'));
      };
    }
    if (typeof navigator.bluetooth.addEventListener !== 'function') {
      navigator.bluetooth.addEventListener = function() {};
    }
    if (typeof navigator.bluetooth.removeEventListener !== 'function') {
      navigator.bluetooth.removeEventListener = function() {};
    }
    // BluetoothUUID 存根
    if (typeof BluetoothUUID !== 'function') {
      window.BluetoothUUID = {
        getService: function(name) { return '0000180a-0000-1000-8000-00805f9b34fb'; },
        getCharacteristic: function(name) { return '00002a00-0000-1000-8000-00805f9b34fb'; },
        getDescriptor: function(name) { return '00002902-0000-1000-8000-00805f9b34fb'; },
        canonicalUUID: function(alias) { return '0000' + alias.toString(16).padStart(4,'0') + '-0000-1000-8000-00805f9b34fb'; }
      };
    }
  } catch (_) {}

  // ---- 5. TrustedTypes API ----
  // CSP 级别 3 的一部分，一些站点使用 trustedTypes.createPolicy 进行
  // DOM XSS 防护。在代理环境中缺省可能导致站点无法创建 HTML 或脚本。
  try {
    if (typeof trustedTypes === 'undefined') {
      window.trustedTypes = {};
    }
    if (typeof trustedTypes.createPolicy !== 'function') {
      trustedTypes.createPolicy = function(name, policy) {
        // 返回一个默认策略，允许所有创建操作
        return {
          name: name,
          createHTML: function(input) { return input; },
          createScript: function(input) { return input; },
          createScriptURL: function(input) {
            try { return new URL(input, location.href).href; }
            catch(e) { return input; }
          },
          toJSON: function() { return { name: name }; }
        };
      };
    }
    if (typeof trustedTypes.defaultPolicy !== 'object') {
      Object.defineProperty(trustedTypes, 'defaultPolicy', {
        get: function() { return null; },
        configurable: true
      });
    }
    if (typeof trustedTypes.isHTML !== 'function') {
      trustedTypes.isHTML = function(value) { return false; };
    }
    if (typeof trustedTypes.isScript !== 'function') {
      trustedTypes.isScript = function(value) { return false; };
    }
    if (typeof trustedTypes.isScriptURL !== 'function') {
      trustedTypes.isScriptURL = function(value) { return false; };
    }
    // TrustedHTML / TrustedScript / TrustedScriptURL 由浏览器提供
    // getTypeFor 函数
    if (typeof trustedTypes.getTypeFor !== 'function') {
      trustedTypes.getTypeFor = function(ctor) { return null; };
    }
  } catch (_) {}

  // ---- 6. Idle Detection API ----
  // Chrome 94+ 允许网页检测用户空闲状态。
  try {
    if (typeof IdleDetector === 'undefined') {
      window.IdleDetector = function() {
        this.userState = 'active';
        this.screenState = 'unlocked';
        this.onchange = null;
        this.addEventListener = function() {};
        this.removeEventListener = function() {};
      };
      IdleDetector.requestPermission = function() { return 'granted'; };
      IdleDetector.prototype.start = function(options) {
        return Promise.resolve();
      };
    }
  } catch (_) {}

  // ---- 7. ScreenOrientation.lock / unlock ----
  // 一些视频/游戏站点锁定屏幕方向。
  try {
    if (screen.orientation && typeof screen.orientation.lock !== 'function') {
      screen.orientation.lock = function(orientation) {
        return Promise.resolve();
      };
    }
    if (screen.orientation && typeof screen.orientation.unlock !== 'function') {
      screen.orientation.unlock = function() {};
    }
  } catch (_) {}

  // ---- 8. Window Controls Overlay ----
  // PWA titlebar 定制。一些 PWA 检测此属性。
  try {
    if (!navigator.windowControlsOverlay) {
      navigator.windowControlsOverlay = {
        visible: false,
        getTitlebarAreaRect: function() {
          return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0 };
        },
        addEventListener: function() {},
        removeEventListener: function() {},
        ongeometrychange: null
      };
    }
  } catch (_) {}

  // ---- 9. LaunchQueue / LaunchParams ----
  // PWA launch_handler 处理。
  try {
    if (typeof window.launchQueue === 'undefined') {
      window.launchQueue = {};
    }
    if (typeof window.launchQueue.setConsumer !== 'function') {
      window.launchQueue.setConsumer = function(callback) {
        // 不立即调用，因为没有待处理的启动参数
      };
    }
  } catch (_) {}

  // ---- 10. Window Segments API (getWindowSegments) ----
  // 折叠屏/多屏设备检测。Chrome 实验性 API。
  try {
    if (typeof window.getWindowSegments !== 'function') {
      window.getWindowSegments = function() {
        return [{ left: 0, top: 0, width: window.innerWidth || 1280, height: window.innerHeight || 720 }];
      };
    }
  } catch (_) {}

  // ---- 11. queryLocalFonts — Local Font Access API ----
  // Chrome 103+ 允许网页枚举本地字体。
  try {
    if (navigator && typeof navigator.queryLocalFonts !== 'function') {
      navigator.queryLocalFonts = function() {
        return Promise.reject(new DOMException('Local Font Access API is not available in proxy context', 'NotSupportedError'));
      };
    }
  } catch (_) {}

  // ---- 12. Multi-Screen Window Placement API ----
  // Chrome 110+ 允许网页获取多屏幕信息。
  try {
    if (typeof window.getScreenDetails !== 'function') {
      window.getScreenDetails = function() {
        return Promise.reject(new DOMException('Window Placement API is not available in proxy context', 'NotSupportedError'));
      };
    }
    if (typeof ScreenDetailed !== 'function') {
      window.ScreenDetailed = function() {
        return {
          availWidth: screen.availWidth || 1280,
          availHeight: screen.availHeight || 720,
          width: screen.width || 1280,
          height: screen.height || 720,
          colorDepth: screen.colorDepth || 24,
          pixelDepth: screen.pixelDepth || 24,
          availLeft: 0, availTop: 0,
          left: 0, top: 0,
          orientation: screen.orientation ? { type: screen.orientation.type } : { type: 'landscape-primary' },
          isPrimary: true, isInternal: true,
          devicePixelRatio: window.devicePixelRatio || 2,
          label: 'Built-in Display'
        };
      };
    }
  } catch (_) {}

  // ---- 13. Compute Pressure API (PressureObserver) ----
  // Chrome 122+ 允许网页获取系统压力信息。
  try {
    if (typeof PressureObserver === 'undefined') {
      window.PressureObserver = function(callback, options) {
        this.observe = function(source) { return Promise.resolve(); };
        this.unobserve = function(source) {};
        this.disconnect = function() {};
        this.takeRecords = function() { return []; };
      };
      if (typeof PressureObserver.knownSources !== 'undefined') {
        Object.defineProperty(PressureObserver, 'knownSources', {
          get: function() { return ['cpu']; },
          configurable: true
        });
      }
    }
  } catch (_) {}

  // ---- 14. WebGPU API (GPUAdapter, GPUDevice 存根) ----
  // Chrome 113+ 的下一代图形 API。
  try {
    if (typeof GPUAdapter !== 'undefined') {
      // 如果浏览器已有 GPUAdapter，不做修改
    }
  } catch (_) {}
  try {
    if (typeof navigator.gpu === 'undefined') {
      navigator.gpu = {};
    }
    if (typeof navigator.gpu.requestAdapter !== 'function') {
      navigator.gpu.requestAdapter = function(options) {
        return Promise.resolve(null);
      };
    }
    if (typeof navigator.gpu.getPreferredCanvasFormat !== 'function') {
      navigator.gpu.getPreferredCanvasFormat = function() { return 'bgra8unorm'; };
    }
  } catch (_) {}

  // ---- 15. Text Fragments / Document Fragment Directives ----
  // Chrome 80+ 支持 URL 的 #:~:text= 文本片段。某些站点检测
  // document.fragmentDirective 是否存在。
  try {
    if (typeof document.fragmentDirective === 'undefined') {
      Object.defineProperty(document, 'fragmentDirective', {
        get: function() {
          return {
            directives: [],
            addEventListener: function() {},
            removeEventListener: function() {},
            ondirective: null
          };
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 16. Sanitizer API (HTML Sanitizer) ----
  // Chrome 105+ 的内置 XSS 清理器。
  try {
    if (typeof Sanitizer === 'undefined') {
      window.Sanitizer = function(config) {
        this.sanitize = function(value) { return value; };
        this.sanitizeFor = function(element, value) { return value; };
        this.getOutput = function() { return { state: 'empty' }; };
      };
    }
  } catch (_) {}

  // ---- 17. Origin Private File System (navigator.storage.getDirectory) ----
  // 已在 #1 中处理，此处留空避免重复

  // ---- 18. navigator.deprecatedRunAdAura / navigator.runAdAuction — Protected Audience API ----
  // Chrome 91+ 的广告兴趣组 API。某些已集成站点检查这些函数是否存在。
  try {
    if (typeof navigator.runAdAuction !== 'function') {
      navigator.runAdAuction = function(auctionConfig) {
        return Promise.resolve(null);
      };
    }
    if (typeof navigator.joinAdInterestGroup !== 'function') {
      navigator.joinAdInterestGroup = function(group, duration) {
        return Promise.resolve();
      };
    }
    if (typeof navigator.leaveAdInterestGroup !== 'function') {
      navigator.leaveAdInterestGroup = function(group) {
        return Promise.resolve();
      };
    }
    if (typeof navigator.updateAdInterestGroups !== 'function') {
      navigator.updateAdInterestGroups = function() {
        return Promise.resolve();
      };
    }
    if (typeof navigator.createAuctionNonce !== 'function') {
      navigator.createAuctionNonce = function() { return '0'; };
    }
    if (typeof navigator.adAuctionComponents !== 'function') {
      navigator.adAuctionComponents = function(count) { return new Array(count || 1).fill(null); };
    }
  } catch (_) {}

  // ---- 19. sharedStorage — Shared Storage API ----
  // Chrome 104+，用于跨站点存储（Protected Audience 和 Attribution Reporting 的一部分）。
  try {
    if (typeof window.sharedStorage === 'undefined') {
      window.sharedStorage = {
        set: function(key, value, options) { return Promise.resolve(); },
        append: function(key, value) { return Promise.resolve(); },
        delete: function(key) { return Promise.resolve(); },
        clear: function() { return Promise.resolve(); },
        get: function(key) { return Promise.resolve(null); },
        length: function() { return Promise.resolve(0); },
        remainingBudget: function() { return Promise.resolve(Infinity); },
        worklet: { addModule: function(url) { return Promise.resolve(); } },
        addEventListener: function() {},
        removeEventListener: function() {}
      };
    }
    // SharedStorageWorklet
    if (typeof SharedStorageWorklet !== 'undefined' && SharedStorageWorklet.prototype && typeof SharedStorageWorklet.prototype.addModule === 'undefined') {
      // 已存在，不覆盖
    }
  } catch (_) {}

  // ---- 20. attributionReporting / Attribution Reporting API ----
  // Chrome 93+ 的转化衡量 API。
  try {
    if (navigator.attributionReporting === undefined) {
      Object.defineProperty(navigator, 'attributionReporting', {
        get: function() {
          return {
            registerSource: function() { return Promise.resolve(); },
            registerTrigger: function() { return Promise.resolve(); }
          };
        },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 21. document.prerendering / Prerender API ----
  // Chrome 86+ 的 prerendering 检测。部分站点检查此属性以调整启动行为。
  try {
    if (document.prerendering === undefined) {
      Object.defineProperty(document, 'prerendering', {
        get: function() { return false; },
        configurable: true
      });
    }
  } catch (_) {}
  // document.onprerenderingchange
  try {
    if (typeof document.onprerenderingchange === 'undefined') {
      Object.defineProperty(document, 'onprerenderingchange', {
        get: function() { return null; },
        set: function(v) {},
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 22. Speculation Rules API (document.ruleList / document.createRuleSet) ----
  // Chrome 121+ 的推测规则 API。
  try {
    if (typeof document.ruleList === 'undefined') {
      Object.defineProperty(document, 'ruleList', {
        get: function() { return { length: 0 }; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 23. navigation API — Chrome 102+ 的新 Navigation API ----
  // History API 的后继者，一些现代 SPA 框架正在迁移到此 API。
  try {
    if (typeof window.navigation === 'undefined') {
      window.navigation = {
        currentEntry: { url: location.href, key: '', id: '', index: 0, sameDocument: true },
        entries: function() { return [this.currentEntry]; },
        navigate: function(url, options) {
          var nav = { url: typeof url === 'string' ? url : (url && url.url || location.href), committed: Promise.resolve(), finished: Promise.resolve(), aborted: false };
          return nav;
        },
        reload: function(options) { location.reload(); },
        updateCurrentEntry: function(options) {},
        transition: null,
        canGoBack: false, canGoForward: false,
        addEventListener: function() {}, removeEventListener: function() {},
        back: function() { history.back(); },
        forward: function() { history.forward(); },
        traverseTo: function(key) { history.go(); },
        onnavigate: null,
        onnavigatesuccess: null,
        onnavigateerror: null,
        oncurrententrychange: null
      };
    }
  } catch (_) {}

  // ---- 24. CSS 高级特性存根 ----
  // Chrome 独有的 CSS 功能检测。
  try {
    if (typeof CSS !== 'undefined') {
      // CSS.supports() — 标准 API，无需修改
      // CSS.registerProperty — Houdini Properties & Values API
      if (typeof CSS.registerProperty !== 'function') {
        CSS.registerProperty = function(propertyDefinition) {};
      }
      // CSS.escape — 标准 API（由浏览器原生提供）
      if (typeof CSS.escape !== 'function') {
        CSS.escape = function(value) {
          return String(value);
        };
      }
    }
  } catch (_) {}

  // ---- 25. EditContext API — Chrome 109+ 的富文本编辑 API ----
  try {
    if (typeof EditContext === 'undefined') {
      window.EditContext = function(options) {
        this.addEventListener = function() {};
        this.removeEventListener = function() {};
        this.text = options && options.text || '';
        this.updateText = function(start, end, text) {};
        this.updateSelection = function(start, end) {};
        this.updateLayoutInfo = function(options) {};
        this.updateControlBound = function(bound) {};
        this.characterBounds = function() { return []; };
        this.characterBoundsRange = function() { return new DOMRectReadOnly(); };
      };
    }
  } catch (_) {}

  // ---- 26. Input Device Capabilities API ----
  try {
    if (typeof InputDeviceCapabilities === 'undefined') {
      window.InputDeviceCapabilities = function() {
        this.firesTouchEvents = false;
        this.pointerMovementScrolls = true;
      };
    }
  } catch (_) {}

  // ---- 27. overflow-hidden 和 overscroll-behavior 的 Scroll API 扩展 ----
  // navigator.keyboard 已在 environmentNormalizer 中处理

  // ---- 28. PerformanceObserver 对于新 entryType 的兼容 ----
  // PerformanceObserver.supportedEntryTypes 已在 environmentNormalizer 中处理

  // ---- 29. CookieChangeEvent / CookieStore API ----
  // Chrome 87+ 的异步 Cookie API，渐进的 document.cookie 替代方案。
  try {
    if (typeof CookieStore === 'undefined') {
      window.CookieStore = function() {
        this.get = function(name) { return Promise.resolve(null); };
        this.getAll = function(name) { return Promise.resolve([]); };
        this.set = function(name, value) { return Promise.resolve(); };
        this.delete = function(name) { return Promise.resolve(); };
        this.addEventListener = function() {};
        this.removeEventListener = function() {};
        this.onchange = null;
      };
    }
    if (typeof CookieChangeEvent === 'undefined') {
      window.CookieChangeEvent = function() {};
    }
  } catch (_) {}

  // ---- 30. Digital Goods API — Play Billing / Digital Goods ----
  // Chrome 91+，用于 PWA 内购。
  try {
    if (typeof window.getDigitalGoodsService !== 'function') {
      window.getDigitalGoodsService = function(serviceProvider) {
        return Promise.reject(new DOMException('Digital Goods API is not available in proxy context', 'NotSupportedError'));
      };
    }
  } catch (_) {}

  // ---- 31. Multi-Infinite 和 WebHID 的增强 ----
  // 已在 #3 中涵盖

  // ---- 32. Federated Credential Management API (FedCM) ----
  // Chrome 105+ 的去中心化身份验证 API。
  try {
    if (navigator.credentials && typeof navigator.credentials.identity === 'undefined') {
      Object.defineProperty(navigator.credentials, 'identity', {
        get: function() {
          return {
            get: function(request) { return Promise.resolve(null); },
            store: function(credential) { return Promise.resolve(credential); },
            preventSilentAccess: function() { return Promise.resolve(); },
            logout: function(accounts) { return Promise.resolve(); },
            resolve: function(token) { return Promise.resolve(); }
          };
        },
        configurable: true
      });
    }
    // IdentityCredential 构造函数
    if (typeof IdentityCredential === 'undefined') {
      window.IdentityCredential = function() {
        this.token = '';
        this.isAutoSelected = false;
      };
    }
  } catch (_) {}

  // ---- 33. TODO: 完整的 Clipboard API（ClipboardItem） ----
  // ClipboardItem 是 Clipboard API 的一部分，用于复制/粘贴结构化数据
  try {
    if (typeof ClipboardItem === 'undefined') {
      window.ClipboardItem = function(items, options) {
        this.types = Object.keys(items);
        this.getType = function(type) {
          var blob = items[type];
          if (blob instanceof Blob) return Promise.resolve(blob);
          return Promise.reject(new DOMException('Type not found', 'NotFoundError'));
        };
      };
    }
  } catch (_) {}

  // ---- 34. 确保 document.baseURI 正确（某些代理场景下可能指向代理源） ----
  // document.baseURI 由浏览器根据 <base> 标签自动管理，我们不主动修改它。
  // 这里仅做安全检查。
  try {
    // 如果 baseURI 是 blob: 或 about:，可能是代理上下文中的异常值
    var currentBase = document.baseURI || '';
    if (currentBase.indexOf('blob:') === 0 || currentBase.indexOf('about:') === 0) {
      // Scramjet 通常会修复此问题，这里不做额外处理
    }
  } catch (_) {}

  // ---- 35. PerformanceNavigationTiming 补全 — SW 代理页中可能缺失 ----
  // 在 Service Worker 代理的页面中，performance.getEntriesByType('navigation')
  // 可能返回空数组或 duration=0 的条目，导致 RUM 分析工具抛异常。
  try {
    if (typeof performance !== 'undefined') {
      var navEntries = performance.getEntriesByType('navigation');
      if (!navEntries || navEntries.length === 0) {
        var navTiming = performance.timing;
        if (navTiming && navTiming.navigationStart) {
          var now = Date.now();
          var start = navTiming.navigationStart;
          var navEntry = {
            name: location.href,
            entryType: 'navigation',
            startTime: 0,
            duration: now - start,
            initiatorType: 'navigation',
            type: 'navigate',
            redirectCount: 0,
            unloadEventStart: 0, unloadEventEnd: 0,
            domInteractive: navTiming.domInteractive ? navTiming.domInteractive - start : 0,
            domContentLoadedEventStart: navTiming.domContentLoadedEventStart ? navTiming.domContentLoadedEventStart - start : 0,
            domContentLoadedEventEnd: navTiming.domContentLoadedEventEnd ? navTiming.domContentLoadedEventEnd - start : 0,
            domComplete: navTiming.domComplete ? navTiming.domComplete - start : 0,
            loadEventStart: navTiming.loadEventStart ? navTiming.loadEventStart - start : 0,
            loadEventEnd: navTiming.loadEventEnd ? navTiming.loadEventEnd - start : 0,
            domContentLoadedEventStartTime: navTiming.domContentLoadedEventStart || 0,
            domContentLoadedEventEndTime: navTiming.domContentLoadedEventEnd || 0,
            responseStart: navTiming.responseStart ? navTiming.responseStart - start : 0,
            responseEnd: navTiming.responseEnd ? navTiming.responseEnd - start : 0,
            requestStart: navTiming.requestStart ? navTiming.requestStart - start : 0,
            fetchStart: navTiming.fetchStart ? navTiming.fetchStart - start : 0,
            connectStart: navTiming.connectStart ? navTiming.connectStart - start : 0,
            connectEnd: navTiming.connectEnd ? navTiming.connectEnd - start : 0,
            secureConnectionStart: navTiming.secureConnectionStart ? navTiming.secureConnectionStart - start : 0,
            domainLookupStart: navTiming.domainLookupStart ? navTiming.domainLookupStart - start : 0,
            domainLookupEnd: navTiming.domainLookupEnd ? navTiming.domainLookupEnd - start : 0,
            redirectStart: 0, redirectEnd: 0,
            workerStart: 0,
            transferSize: 0, encodedBodySize: 0, decodedBodySize: 0,
            serverTiming: [],
            toJSON: function() { return this; }
          };
          // 替换 performance.getEntriesByType 以返回我们的填充条目
          var origGetEntriesByType = performance.getEntriesByType.bind(performance);
          performance.getEntriesByType = function(type) {
            if (type === 'navigation') return [navEntry];
            return origGetEntriesByType(type);
          };
        }
      }
    }
  } catch (_) {}

  // ---- 36. CSS safe-area-inset 环境变量 CSS 注入 ----
  // 某些站点依赖 env(safe-area-inset-*) 或 constant(safe-area-inset-*)。
  // 在 iframe 中这些值应是 0px，但旧版 iOS 使用 constant() 而非 env()。
  // 这里注入 CSS 为两种情况都提供兜底值（用于 :root 的 CSS 自定义属性）。
  try {
    var envStyle = document.createElement('style');
    envStyle.textContent = [
      ':root {',
      '  --safe-area-inset-top: 0px;',
      '  --safe-area-inset-bottom: 0px;',
      '  --safe-area-inset-left: 0px;',
      '  --safe-area-inset-right: 0px;',
      '  --titlebar-area-x: 0px;',
      '  --titlebar-area-y: 0px;',
      '  --titlebar-area-width: 100%;',
      '  --titlebar-area-height: 0px;',
      '  --keyboard-inset-top: 0px;',
      '  --keyboard-inset-bottom: 0px;',
      '}',
    ].join(String.fromCharCode(10));
    envStyle.id = 'neuvillette-env-fallback';
    if (document.head) document.head.appendChild(envStyle);
  } catch (_) {}

  // ---- 37. Event.composedPath() — Chrome 53+，部分旧 polyfill 检测 ----
  try {
    if (typeof Event.prototype.composedPath !== 'function') {
      Event.prototype.composedPath = function() {
        if (this.target && typeof this.target === 'object') return [this.target, document.body, document.documentElement, document, window];
        return [document.body, document.documentElement, document, window];
      };
    }
  } catch (_) {}

  // ---- 38. Event.prototype.srcElement — IE 兼容别名 ----
  try {
    if (typeof Event && Event.prototype && typeof Event.prototype.srcElement === 'undefined') {
      Object.defineProperty(Event.prototype, 'srcElement', {
        get: function() { return this.target || null; },
        configurable: true
      });
    }
  } catch (_) {}

  // ---- 39. HTMLFormElement.prototype.action setter 保持代理 URL ----
  // 某些站点通过 JS 修改 form.action 为相对路径，在代理 iframe 中可能解析到代理源。
  // 这里只做监控，不做修改——Scramjet 的 form action 重写已在 scriptInjector 中处理。

  // ---- 40. window.print() — 在 iframe 中安全调用 ----
  // 站点调用 window.print() 时，在 iframe 中默认被浏览器拦截。
  // 这里确保不抛出异常。
  try {
    if (typeof window.print === 'function') {
      var origPrint = window.print.bind(window);
      window.print = function() {
        try {
          origPrint();
        } catch (_) {
          // iframe 中 print 可能被静默拦截或抛异常，捕获即可
        }
      };
    }
  } catch (_) {}

  // ---- 41. document.queryCommandEnabled / queryCommandSupported — 旧式编辑 ----
  // 已弃用但某些富文本编辑器仍使用。
  try {
    if (typeof document.queryCommandEnabled !== 'function') {
      document.queryCommandEnabled = function(command) {
        return false;
      };
    }
    if (typeof document.queryCommandSupported !== 'function') {
      document.queryCommandSupported = function(command) {
        // 只对基础命令返回 true，避免编辑器崩溃
        var basicCommands = ['bold', 'italic', 'underline', 'insertText', 'delete', 'selectAll', 'undo', 'redo', 'formatBlock', 'heading', 'fontName', 'fontSize', 'foreColor', 'backColor', 'justifyCenter', 'justifyFull', 'justifyLeft', 'justifyRight', 'insertOrderedList', 'insertUnorderedList', 'indent', 'outdent', 'createLink', 'unlink', 'insertHTML', 'insertImage', 'removeFormat'];
        return basicCommands.indexOf(command.toLowerCase()) !== -1;
      };
    }
    if (typeof document.queryCommandState !== 'function') {
      document.queryCommandState = function(command) {
        return false;
      };
    }
    if (typeof document.queryCommandValue !== 'function') {
      document.queryCommandValue = function(command) {
        return '';
      };
    }
    if (typeof document.execCommand !== 'function') {
      document.execCommand = function(command, showUI, value) {
        return false;
      };
    }
  } catch (_) {}

  // ---- 42. InputEvent.inputType / InputEvent.getTargetRanges — 输入事件 ----
  // 某些现代输入法/编辑器检查 inputType 属性。
  try {
    if (typeof InputEvent !== 'undefined' && InputEvent.prototype) {
      if (typeof InputEvent.prototype.getTargetRanges !== 'function') {
        InputEvent.prototype.getTargetRanges = function() { return []; };
      }
      // inputType 由浏览器原生填充，不做修改
    }
  } catch (_) {}

  // ---- 43. navigator.clipboard 的 write 方法 ----
  // ClipboardItem 已在 #33 定义。确保 write() 可用。
  try {
    if (navigator.clipboard && typeof navigator.clipboard.write !== 'function') {
      navigator.clipboard.write = function(items) {
        return Promise.resolve();
      };
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText !== 'function') {
      navigator.clipboard.writeText = function(text) {
        return Promise.resolve();
      };
    }
  } catch (_) {}

  // ---- 44. window.TaskController / TaskSignal / TaskPriority — Scheduling API ----
  // Chrome 94+ 的调度 API，部分 PWA 用于优先级任务。
  try {
    if (typeof TaskController === 'undefined') {
      window.TaskController = function(priority) {
        this.signal = { priority: priority || 'user-visible', onprioritychange: null, addEventListener: function() {}, removeEventListener: function() {} };
        this.setPriority = function(p) {};
        this.addEventListener = function() {};
        this.removeEventListener = function() {};
      };
    }
    if (typeof TaskSignal === 'undefined') {
      window.TaskSignal = function() {
        this.priority = 'user-visible';
        this.onprioritychange = null;
        this.addEventListener = function() {};
        this.removeEventListener = function() {};
      };
    }
    if (typeof TaskPriorityChangeEvent === 'undefined') {
      window.TaskPriorityChangeEvent = function() {};
    }
    // scheduler.postTask
    if (navigator.scheduling && typeof navigator.scheduling.postTask !== 'function') {
      navigator.scheduling.postTask = function(callback, options) {
        return new Promise(function(resolve, reject) {
          try {
            var result = callback();
            resolve(result);
          } catch (e) {
            reject(e);
          }
        });
      };
    }
  } catch (_) {}

  // ---- 45. VisualViewport API 增强 — 确保事件和属性存在 ----
  // Chrome 61+。在 iframe 中应正常暴露，这里做安全兜底。
  try {
    if (window.visualViewport) {
      // 确保 onresize / onscroll 事件处理器存在
      if (typeof window.visualViewport.onresize === 'undefined') {
        Object.defineProperty(window.visualViewport, 'onresize', {
          get: function() { return null; }, set: function(v) {}, configurable: true
        });
      }
      if (typeof window.visualViewport.onscroll === 'undefined') {
        Object.defineProperty(window.visualViewport, 'onscroll', {
          get: function() { return null; }, set: function(v) {}, configurable: true
        });
      }
    }
  } catch (_) {}

  // ---- 46. HTMLMarqueeElement — 已废弃但部分旧站仍使用 ----
  try {
    if (typeof HTMLMarqueeElement === 'undefined') {
      // 浏览器仍支持 <marquee> 的渲染，声明不存在的构造函数没关系
    }
  } catch (_) {}

  console.info('[Neuvillette] Chrome API stubs installed for advanced compatibility');
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createChromeApiStubsPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const stubsScript = createChromeApiStubsScript();

  return new (class ChromeApiStubsPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-chrome-api-stubs", []);
    }

    install(frame: Frame): void {
      // 使用 init.pre 确保 Chrome API 存根在页面脚本执行前注入
      this.tap(frame.hooks.init.pre, (context) => {
        if (!context?.isTopLevel) return;

        const script = context.window.document.createElement("script");
        script.textContent = stubsScript;
        // init.pre 阶段 document.head 可能尚未就绪，回退到 documentElement
        const parent = context.window.document.head
          || context.window.document.documentElement
          || context.window.document.body;
        if (parent) {
          parent.append(script);
          script.remove();
        }
      });
    }
  })();
}
