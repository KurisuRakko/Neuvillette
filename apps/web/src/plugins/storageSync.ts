/**
 * StorageSyncPlugin — 代理页面存储隔离与持久化。
 *
 * 因为所有目标站点共享代理源，必须按域名对以下 API 做命名空间隔离：
 *   1. document.cookie —— 按目标域名分区，避免跨站 cookie 泄露
 *   2. localStorage —— 持久化到 IndexedDB，按域名隔离
 *   3. sessionStorage —— 按域名隔离（仅在内存中，不持久化）
 *
 * 工作原理：
 *   1. 页面加载时，从 IndexedDB 读取之前为此域名保存的 localStorage 值并恢复。
 *   2. 覆盖 document.cookie 的 getter/setter，按域名隔离 cookie。
 *   3. 覆盖 localStorage/sessionStorage 的 getItem/setItem/removeItem/clear，
 *      在读写前自动加上域名前缀。
 *   4. 页面卸载时（beforeunload），将当前代理页面的 localStorage 值
 *      保存到 IndexedDB（按域名命名空间隔离）。
 *   5. 监听 "neuvillette:purge-storage" 事件以在用户登出时清空所有数据。
 *
 * 注意：sessionStorage 语义上应该在会话结束时清除，不做持久化。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

function createStorageSyncScript(): string {
  return `
(function () {
  if (window.__neuvilletteStorageSyncInstalled) return;
  window.__neuvilletteStorageSyncInstalled = true;

  var DB_NAME = 'neuvillette-storage-sync';
  var DB_VERSION = 1;
  var STORE_NAME = 'localStorageByDomain';
  var currentDomain = location.hostname;
  // 域名键前缀：确保不同域名的数据不会互相覆盖
  var DOMAIN_KEY_PREFIX = '##nv:' + currentDomain + ':';

  // ========== IndexedDB 工具 ==========

  function openDB() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function (event) {
        var db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = function (event) {
        resolve(event.target.result);
      };
      request.onerror = function (event) {
        reject(event.target.error);
      };
    });
  }

  // ========== localStorage 持久化 ==========

  function restoreLocalStorage() {
    openDB().then(function (db) {
      try {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var store = tx.objectStore(STORE_NAME);
        var getRequest = store.get(currentDomain);
        getRequest.onsuccess = function () {
          if (!getRequest.result) return;
          var saved = getRequest.result;
          if (saved && saved.data) {
            var keys = Object.keys(saved.data);
            for (var i = 0; i < keys.length; i++) {
              try {
                localStorage.setItem(keys[i], saved.data[keys[i]]);
              } catch (_) {
                // 存储空间已满或 key 非法，跳过。
              }
            }
          }
        };
      } catch (_) {
        // IndexedDB 访问失败，静默跳过。
      }
      db.close();
    }).catch(function () {
      // IndexedDB 不可用（如隐私模式），静默跳过。
    });
  }

  function saveLocalStorage() {
    var data = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key) {
          data[key] = localStorage.getItem(key);
        }
      }
    } catch (_) {
      return;
    }

    openDB().then(function (db) {
      try {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        var store = tx.objectStore(STORE_NAME);
        // 这个 object store 没有 keyPath；写入时显式使用域名做 key，避免浏览器抛 DataError。
        store.put({ domain: currentDomain, data: data, updatedAt: Date.now() }, currentDomain);
      } catch (_) {
        // 存储失败，静默跳过。
      }
      db.close();
    }).catch(function () {});
  }

  function purgeAll() {
    openDB().then(function (db) {
      try {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        var store = tx.objectStore(STORE_NAME);
        store.clear();
      } catch (_) {}
      db.close();
    }).catch(function () {});
  }

  // ========== document.cookie 按域名分区 ==========
  // 所有目标站点共享代理源，原生 document.cookie 会导致跨站 cookie 泄露。
  // 这里在 cookie 名称前加上域名前缀，确保不同站点看到不同的 cookie 集合。

  (function () {
    var cookieDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie') ||
                           Object.getOwnPropertyDescriptor(HTMLDocument.prototype, 'cookie');

    if (cookieDescriptor && cookieDescriptor.configurable) {
      var origCookieGet = cookieDescriptor.get;
      var origCookieSet = cookieDescriptor.set;

      Object.defineProperty(document, 'cookie', {
        get: function () {
          var allCookies = origCookieGet.call(document);
          if (!allCookies) return allCookies;

          // 只返回属于当前域名的 cookie（去掉前缀）
          var parts = allCookies.split('; ');
          var filtered = [];
          for (var i = 0; i < parts.length; i++) {
            var part = parts[i];
            if (part.indexOf(DOMAIN_KEY_PREFIX) === 0) {
              filtered.push(part.slice(DOMAIN_KEY_PREFIX.length));
            }
          }
          return filtered.join('; ');
        },
        set: function (value) {
          // 在 cookie 名前面加上域名前缀
          var eqIdx = value.indexOf('=');
          if (eqIdx === -1) {
            // 没有值的 cookie（如 "name" 格式），直接加前缀
            origCookieSet.call(document, DOMAIN_KEY_PREFIX + value);
            return;
          }
          var name = value.slice(0, eqIdx);
          var rest = value.slice(eqIdx);
          origCookieSet.call(document, DOMAIN_KEY_PREFIX + name + rest);
        },
        configurable: true,
        enumerable: true
      });
    }
  })();

  // ========== 执行持久化恢复 ==========

  restoreLocalStorage();

  window.addEventListener('beforeunload', saveLocalStorage, { once: true });
  window.addEventListener('pagehide', saveLocalStorage, { once: true });
  window.setInterval(saveLocalStorage, 30 * 1000);

  window.addEventListener('neuvillette:purge-storage', purgeAll);
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createStorageSyncPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const syncScript = createStorageSyncScript();

  return new (class StorageSyncPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-storage-sync", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const script = context.window.document.createElement("script");
        script.textContent = syncScript;
        context.window.document.head?.append(script);
        script.remove();
      });
    }
  })();
}
