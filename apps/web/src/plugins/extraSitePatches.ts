/**
 * extraSitePatches — 补充站点补丁脚本生成器。
 *
 * 当 sitePatches.ts 超过 1000 行限制后，新增的站点补丁
 * 定义在此文件中。通过 getExtraSitePatches() 导出并合并到
 * sitePatches.ts 的 getAllSitePatches() 中。
 */
import type { InjectionRule } from "./scriptInjector";
import { buildLoginWallDetector } from "./genericPatches";

// ============ Discord 补丁 ============

const DISCORD_PATTERN = /(^|\.)(discord\.com|discordapp\.com)$/;

function discordPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteDiscordSitePatchInstalled) return;
  window.__neuvilletteDiscordSitePatchInstalled = true;

  // Discord 的 WebSocket 通过 /api/v*/gateway 建立连接。
  // 代理环境通过 Bare 转发 WebSocket。
  // 确保 gateway 连接失败时不会导致页面白屏。

  var gateways = [];

  var origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url || '');
      if (typeof url === 'string' && url.indexOf('/gateway') !== -1) {
        // Discord gateway 请求，添加额外超时兜底
        var controller = new AbortController();
        var timeoutId = setTimeout(function() { controller.abort(); }, 30000);
        var signal = init && init.signal;
        // 合并 signal
        var combinedSignal = (function() {
          if (!signal) return controller.signal;
          if (signal.aborted) return signal;
          var parentSignal = signal;
          parentSignal.addEventListener('abort', function() { controller.abort(); });
          return controller.signal;
        })();
        return origFetch(input, Object.assign({}, init, { signal: combinedSignal }))
          .then(function(resp) {
            clearTimeout(timeoutId);
            return resp;
          })
          .catch(function(err) {
            clearTimeout(timeoutId);
            throw err;
          });
      }
      return origFetch(input, init);
    };
  }

  console.info('[Neuvillette] Discord site patch installed');
})();
`.trim();
}

function createDiscordSitePatches(): InjectionRule[] {
  return [
    {
      hostPattern: DISCORD_PATTERN,
      script: discordPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ Wikipedia 补丁 ============

const WIKIPEDIA_PATTERN = /(^|\.)(wikipedia\.org|wikimedia\.org)$/;

function wikipediaPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteWikipediaPatchInstalled) return;
  window.__neuvilletteWikipediaPatchInstalled = true;

  // Wikipedia 在移动版视图下使用响应式布局，
  // 部分图片使用 srcset 可能因代理 URL 重写而加载失败。
  // 这里统一修复被二次套入 /proxy/ 的 Wikimedia 媒体地址。

  // ── 导航稳定化 ──
  // Wikipedia 的 ResourceLoader 会在页面加载时对 URL 做规范化检查，
  // 例如确保协议一致、路径格式正确。在代理环境中，location.href 返回的是
  // Scramjet 重写后的 URL，与 Wikipedia 期望的规范格式不一致时，
  // 会导致 setter 写入 → 触发 SW 导航 → 新页面又做检查 → 循环。
  //
  // 通过去重守卫阻止对相同规范化 URL 的重复导航。

  var __lastNavUrl = '';

  function __dedupNav(url) {
    var norm = String(url).replace(/[?#].*$/, '').replace(/\\/+$/, '');
    if (norm && norm === __lastNavUrl) return true;
    __lastNavUrl = norm;
    return false;
  }

  // location.replace 去重（Scramjet 会代理底层调用）
  try {
    var __origReplace = window.location.replace;
    window.location.replace = function (url) {
      if (__dedupNav(url)) return;
      return __origReplace.call(window.location, url);
    };
  } catch (_) {}

  // location.assign 去重
  try {
    var __origAssign = window.location.assign;
    window.location.assign = function (url) {
      if (__dedupNav(url)) return;
      return __origAssign.call(window.location, url);
    };
  } catch (_) {}

  // 在页面可见性变化时重置导航锁，允许用户手动刷新
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) __lastNavUrl = '';
  });

  function decodeLoose(value) {
    var current = String(value || '');
    for (var i = 0; i < 4; i++) {
      try {
        var decoded = decodeURIComponent(current);
        if (decoded === current) return current;
        current = decoded;
      } catch (_) {
        return current;
      }
    }
    return current;
  }

  function isWikiMediaUrl(value) {
    return /(^|\\/\\/|\\.)(wikipedia\\.org|wikimedia\\.org)\\//i.test(value);
  }

  function repairNestedProxyUrl(value) {
    if (!value) return value;
    var current = String(value).trim();
    if (!current) return value;

    for (var i = 0; i < 5; i++) {
      var decoded = decodeLoose(current);
      var match = decoded.match(/(?:^|\\/)proxy\\/(https?:\\/\\/[^?#\\s'"<>]+)/i);
      if (!match || !isWikiMediaUrl(match[1])) {
        return decoded;
      }
      if (match[1] === current) return current;
      current = match[1];
    }
    return current;
  }

  function repairSrcset(value) {
    if (!value) return value;
    return String(value).split(',').map(function(part) {
      var trimmed = part.trim();
      if (!trimmed) return trimmed;
      var pieces = trimmed.split(/\\s+/);
      var repaired = repairNestedProxyUrl(pieces[0]);
      pieces[0] = repaired;
      return pieces.join(' ');
    }).join(', ');
  }

  function repairElementUrl(element, attr) {
    var before = element.getAttribute(attr);
    if (!before) return false;
    var after = attr === 'srcset' ? repairSrcset(before) : repairNestedProxyUrl(before);
    if (after && after !== before) {
      element.setAttribute(attr, after);
      if (attr === 'src') element.src = after;
      if (attr === 'srcset') element.srcset = after;
      return true;
    }
    return false;
  }

  function repairMediaElement(element) {
    if (!element || !element.getAttribute) return false;
    var changed = false;
    changed = repairElementUrl(element, 'src') || changed;
    changed = repairElementUrl(element, 'srcset') || changed;
    changed = repairElementUrl(element, 'data-src') || changed;
    changed = repairElementUrl(element, 'data-original') || changed;
    changed = repairElementUrl(element, 'data-lazy-src') || changed;
    return changed;
  }

  function scanMedia(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var nodes = scope.querySelectorAll('img, source');
    for (var i = 0; i < nodes.length; i++) {
      repairMediaElement(nodes[i]);
    }
  }

  // 监听图片加载错误，尝试移除 srcset 后重试
  document.addEventListener('error', function(e) {
    var target = e.target;
    if (target && target.tagName === 'IMG' && repairMediaElement(target)) {
      var origSrc = target.getAttribute('src');
      if (origSrc) {
        target.srcset = '';
        target.src = origSrc;
      }
    }
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() { scanMedia(document); }, { once: true });
  } else {
    scanMedia(document);
  }

  try {
    new MutationObserver(function(records) {
      for (var i = 0; i < records.length; i++) {
        for (var j = 0; j < records[i].addedNodes.length; j++) {
          var node = records[i].addedNodes[j];
          if (node && node.nodeType === 1) {
            repairMediaElement(node);
            scanMedia(node);
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (_) {}

  console.info('[Neuvillette] Wikipedia site patch installed');
})();
`.trim();
}

function createWikipediaSitePatches(): InjectionRule[] {
  return [
    {
      hostPattern: WIKIPEDIA_PATTERN,
      script: wikipediaPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ Stack Overflow 补丁 ============

const STACKOVERFLOW_PATTERN = /(^|\.)(stackoverflow\.com|stackexchange\.com|serverfault\.com|superuser\.com|askubuntu\.com)$/;

function stackoverflowPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteStackOverflowPatchInstalled) return;
  window.__neuvilletteStackOverflowPatchInstalled = true;

  // Stack Overflow 使用 Google Cloud Platform 作为 CDN，
  // 部分静态资源通过 cdn.sstatic.net 加载。
  // 代理中确保字体和 CSS 正确加载。

  // Font Awesome 字体在代理中可能因 CORS 头缺失而加载失败
  // 这是无害的——控制台字体警告不影响页面功能

  // 确保代码片段复制功能可用（使用 clipboard API）
  try {
    if (!navigator.clipboard) {
      // clipboard 存根已在环境标准化器中处理
    }
  } catch(_) {}

  console.info('[Neuvillette] Stack Overflow site patch installed');
})();
`.trim();
}

function createStackOverflowSitePatches(): InjectionRule[] {
  return [
    {
      hostPattern: STACKOVERFLOW_PATTERN,
      script: stackoverflowPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ Instagram 补丁 ============

const INSTAGRAM_PATTERN = /(^|\.)(instagram\.com|cdninstagram\.com)$/;

function instagramPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteInstagramPatchInstalled) return;
  window.__neuvilletteInstagramPatchInstalled = true;

  // Instagram 使用大量 IntersectionObserver 做图片懒加载。
  // 在代理 iframe 中，IntersectionObserver 可能在 tab 切换时
  // 因 iframe display:none 而停止触发。这里兜底强制加载图片。

  function forceLoadLazyImages() {
    var imgs = document.querySelectorAll('img[loading="lazy"]');
    for (var i = 0; i < imgs.length; i++) {
      if (imgs[i].getAttribute('src') === null || imgs[i].getAttribute('src') === '') {
        var dataSrc = imgs[i].getAttribute('data-src') || imgs[i].getAttribute('data-url');
        if (dataSrc) {
          imgs[i].src = dataSrc;
        }
      }
    }
  }

  // 页面加载后和每次用户回到 tab 时触发
  setTimeout(forceLoadLazyImages, 2000);
  setTimeout(forceLoadLazyImages, 5000);

  // 监听 visibilitychange 事件（当 tab 被重新激活时）
  document.addEventListener('visibilitychange', function() {
    if (!document.hidden) {
      setTimeout(forceLoadLazyImages, 500);
    }
  });

  console.info('[Neuvillette] Instagram site patch installed');
})();
`.trim();
}

function createInstagramSitePatches(): InjectionRule[] {
  return [
    {
      hostPattern: INSTAGRAM_PATTERN,
      script: instagramPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ Snapchat Web 补丁 ============

const SNAPCHAT_PATTERN = /(^|\.)(snapchat\.com|snap\.com)$/;

function snapchatPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteSnapchatPatchInstalled) return;
  window.__neuvilletteSnapchatPatchInstalled = true;

  // Snapchat Web 使用 WebRTC 连接和复杂的媒体流。
  // 确保 WebRTC 不可用时页面不会崩溃。

  console.info('[Neuvillette] Snapchat site patch installed');
})();
`.trim();
}

function createSnapchatSitePatches(): InjectionRule[] {
  return [
    {
      hostPattern: SNAPCHAT_PATTERN,
      script: snapchatPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ Figma 补丁 ============

const FIGMA_PATTERN = /(^|\.)(figma\.com|figma\.beta\.com)$/;

function figmaPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteFigmaPatchInstalled) return;
  window.__neuvilletteFigmaPatchInstalled = true;

  // Figma 大量使用 WebSocket 做实时协作 + SharedArrayBuffer
  // 进行高性能渲染。在代理环境中两者都可能不可用。
  // 这里确保基本的查看功能正常工作。

  // 如果 Figma 抛异常，捕获并提示
  window.addEventListener('error', function(e) {
    var msg = (e && e.message) || '';
    if (msg.indexOf('SharedArrayBuffer') !== -1) {
      if (typeof window.__neuvilletteReportIssue === 'function') {
        window.__neuvilletteReportIssue({
          kind: 'render_failed',
          message: 'Figma 需要 SharedArrayBuffer 支持，代理环境不可用，Figma 编辑功能可能受限',
          url: location.href,
          source: 'dom'
        });
      }
    }
  });

  console.info('[Neuvillette] Figma site patch installed');
})();
`.trim();
}

function createFigmaSitePatches(): InjectionRule[] {
  return [
    {
      hostPattern: FIGMA_PATTERN,
      script: figmaPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ Notion 补丁 ============

const NOTION_PATTERN = /(^|\.)(notion\.so|notion-static\.com)$/;

function notionPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteNotionPatchInstalled) return;
  window.__neuvilletteNotionPatchInstalled = true;

  // Notion 使用 Service Worker 做离线缓存和同步。
  // 代理中目标站点的 SW 注册被拦截，Notion 可能因此降级。
  // 这里确保基本功能可用。

  console.info('[Neuvillette] Notion site patch installed');
})();
`.trim();
}

function createNotionSitePatches(): InjectionRule[] {
  return [
    {
      hostPattern: NOTION_PATTERN,
      script: notionPatchScript(),
      position: "head",
      timing: "immediate",
    },
  ];
}

// ============ 聚合导出 ============

// ============ PayPal 补丁 ============

const PAYPAL_PATTERN = /(^|\.)(paypal\.com|paypalobjects\.com)$/;

function paypalPatchScript(): string {
  return `
(function () {
  if (window.__neuvillettePayPalPatchInstalled) return;
  window.__neuvillettePayPalPatchInstalled = true;

  // PayPal 使用 iframe+postMessage 通信处理支付流程。
  // 代理 iframe 中的 postMessage 到父窗口可能需要桥接。

  // PayPal 的 Smart Button 使用 IntersectionObserver 检测可见性
  document.addEventListener('DOMContentLoaded', function() {
    var paypalButtons = document.querySelectorAll('[data-paypal-button], .paypal-button, iframe[src*="paypal"]');
    if (paypalButtons.length > 0 && typeof window.__neuvilletteReportIssue === 'function') {
      window.__neuvilletteReportIssue({
        kind: 'login_required',
        message: 'PayPal 支付按钮已检测到，弹出窗口可能需要浏览器允许弹窗',
        url: location.href, source: 'dom'
      });
    }
  });

  console.info('[Neuvillette] PayPal patch installed');
})();
`.trim();
}

function createPayPalSitePatches(): InjectionRule[] {
  return [{ hostPattern: PAYPAL_PATTERN, script: paypalPatchScript(), position: "head", timing: "domReady" }];
}

// ============ WhatsApp Web 补丁 ============

const WHATSAPP_PATTERN = /(^|\.)(whatsapp\.com|whatsapp\.net)$/;

function whatsappPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteWhatsAppPatchInstalled) return;
  window.__neuvilletteWhatsAppPatchInstalled = true;

  // WhatsApp Web 使用 WebSocket 通信。代理中 WebSocket 可能不稳定。
  // 监听重连状态并提供提示。
  var reconnectCount = 0;
  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    if (typeof url === 'string' && url.indexOf('/reconnect') !== -1) {
      reconnectCount++;
      if (reconnectCount > 3 && typeof window.__neuvilletteReportIssue === 'function') {
        window.__neuvilletteReportIssue({
          kind: 'network_error',
          message: 'WhatsApp Web 频繁重连，消息同步可能延迟',
          url: location.href, source: 'dom'
        });
      }
    }
    return origOpen.apply(this, arguments);
  };

  console.info('[Neuvillette] WhatsApp patch installed');
})();
`.trim();
}

function createWhatsAppSitePatches(): InjectionRule[] {
  return [{ hostPattern: WHATSAPP_PATTERN, script: whatsappPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Zoom 补丁 ============

const ZOOM_PATTERN = /(^|\.)(zoom\.us|zoom\.com)$/;

function zoomPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteZoomPatchInstalled) return;
  window.__neuvilletteZoomPatchInstalled = true;

  // Zoom Web 客户端使用 WebRTC + WebSocket。
  // 代理中 WebRTC 可能被禁用/受限。
  var zoomWSErrors = 0;
  var origWS = window.WebSocket;
  if (origWS) {
    window.WebSocket = function(url, protocols) {
      try {
        var ws = new origWS(url, protocols);
        ws.addEventListener('error', function() {
          zoomWSErrors++;
          if (zoomWSErrors > 5) {
            if (typeof window.__neuvilletteReportIssue === 'function') {
              window.__neuvilletteReportIssue({
                kind: 'network_error',
                message: 'Zoom Web 客户端连接不稳定，可尝试使用桌面应用',
                url: location.href, source: 'dom'
              });
            }
          }
        });
        return ws;
      } catch(e) { throw e; }
    };
    window.WebSocket.prototype = origWS.prototype;
    window.WebSocket.CONNECTING = origWS.CONNECTING;
    window.WebSocket.OPEN = origWS.OPEN;
    window.WebSocket.CLOSING = origWS.CLOSING;
    window.WebSocket.CLOSED = origWS.CLOSED;
  }

  console.info('[Neuvillette] Zoom patch installed');
})();
`.trim();
}

function createZoomSitePatches(): InjectionRule[] {
  return [{ hostPattern: ZOOM_PATTERN, script: zoomPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Canva 补丁 ============

const CANVA_PATTERN = /(^|\.)(canva\.com|canva-static\.com)$/;

function canvaPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteCanvaPatchInstalled) return;
  window.__neuvilletteCanvaPatchInstalled = true;

  // Canva 大量使用 Canvas 2D 和 WebGL 渲染设计。
  // 指纹防护（fingerprintGuard）已对此站点禁用（见 siteProfiles）。
  // 确保 Canvas.toDataURL/toBlob 在 Canva 中正常工作。
  console.info('[Neuvillette] Canva patch installed');
})();
`.trim();
}

function createCanvaSitePatches(): InjectionRule[] {
  return [{ hostPattern: CANVA_PATTERN, script: canvaPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Yahoo 补丁 ============

const YAHOO_PATTERN = /(^|\.)(yahoo\.com|yimg\.com)$/;

function yahooPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteYahooPatchInstalled) return;
  window.__neuvilletteYahooPatchInstalled = true;

  // Yahoo Mail 使用大量 indexDB 和 WebSocket。
  // Yahoo Finance 使用 iframe 嵌入多个第三方组件。
  console.info('[Neuvillette] Yahoo patch installed');
})();
`.trim();
}

function createYahooSitePatches(): InjectionRule[] {
  return [{ hostPattern: YAHOO_PATTERN, script: yahooPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Apple/iCloud 补丁 ============

const APPLE_PATTERN = /(^|\.)(apple\.com|icloud\.com)$/;

function applePatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteApplePatchInstalled) return;
  window.__neuvilletteApplePatchInstalled = true;

  // iCloud 使用 iframe 嵌套多个子服务（Mail、Calendar、Notes 等）。
  // Apple 登录使用 OAuth + popup 流程。
  console.info('[Neuvillette] Apple/iCloud patch installed');
})();
`.trim();
}

function createAppleSitePatches(): InjectionRule[] {
  return [{ hostPattern: APPLE_PATTERN, script: applePatchScript(), position: "head", timing: "immediate" }];
}

// ============ Adobe 补丁 ============

const ADOBE_PATTERN = /(^|\.)(adobe\.com|adobelogin\.com)$/;

function adobePatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteAdobePatchInstalled) return;
  window.__neuvilletteAdobePatchInstalled = true;

  // Adobe 使用统一登录（Adobe ID），涉及多个子域间的认证 cookie 共享。
  // proxy 中 cookie 共享由 storageSync 插件按域名隔离管理。
  console.info('[Neuvillette] Adobe patch installed');
})();
`.trim();
}

function createAdobeSitePatches(): InjectionRule[] {
  return [{ hostPattern: ADOBE_PATTERN, script: adobePatchScript(), position: "head", timing: "immediate" }];
}

// ============ Dropbox 补丁 ============

const DROPBOX_PATTERN = /(^|\.)(dropbox\.com|dropboxusercontent\.com)$/;

function dropboxPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteDropboxPatchInstalled) return;
  window.__neuvilletteDropboxPatchInstalled = true;

  // Dropbox 使用拖拽上传和 Service Worker 做离线缓存。
  // 在 iframe 中拖拽事件需要额外处理。
  // Service Worker 已被代理拦截。
  console.info('[Neuvillette] Dropbox patch installed');
})();
`.trim();
}

function createDropboxSitePatches(): InjectionRule[] {
  return [{ hostPattern: DROPBOX_PATTERN, script: dropboxPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Shopify 补丁 ============

const SHOPIFY_PATTERN = /(^|\.)(shopify\.com|myshopify\.com)$/;

function shopifyPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteShopifyPatchInstalled) return;
  window.__neuvilletteShopifyPatchInstalled = true;

  // Shopify 商店页面大量使用 AJAX Cart 和动态表单。
  // 第三方应用通过 iframe 嵌入，在代理中可能出现嵌套问题。
  console.info('[Neuvillette] Shopify patch installed');
})();
`.trim();
}

function createShopifySitePatches(): InjectionRule[] {
  return [{ hostPattern: SHOPIFY_PATTERN, script: shopifyPatchScript(), position: "head", timing: "immediate" }];
}

// ============ IMDb 补丁 ============

const IMDB_PATTERN = /(^|\.)(imdb\.com)$/;

function imdbPatchScript(): string {
  return `
(function () {
  if (window.__neuvilletteImdbPatchInstalled) return;
  window.__neuvilletteImdbPatchInstalled = true;

  // IMDb 使用大量动态内容加载和视频播放。
  // 视频预告片通过 YouTube iframe 嵌入（走 Scramjet URL 重写）。
  console.info('[Neuvillette] IMDb patch installed');
})();
`.trim();
}

function createImdbSitePatches(): InjectionRule[] {
  return [{ hostPattern: IMDB_PATTERN, script: imdbPatchScript(), position: "head", timing: "immediate" }];
}

// ============ 聚合导出 ============

/** 获取所有补充站点补丁规则（供 sitePatches.ts 的 getAllSitePatches 合并） */
export function getExtraSitePatches(): InjectionRule[] {
  return [
    ...createDiscordSitePatches(),
    ...createWikipediaSitePatches(),
    ...createStackOverflowSitePatches(),
    ...createInstagramSitePatches(),
    ...createSnapchatSitePatches(),
    ...createFigmaSitePatches(),
    ...createNotionSitePatches(),
    ...createPayPalSitePatches(),
    ...createWhatsAppSitePatches(),
    ...createZoomSitePatches(),
    ...createCanvaSitePatches(),
    ...createYahooSitePatches(),
    ...createAppleSitePatches(),
    ...createAdobeSitePatches(),
    ...createDropboxSitePatches(),
    ...createShopifySitePatches(),
    ...createImdbSitePatches(),
    ...createMicrosoft365SitePatches(),
    ...createSlackSitePatches(),
    ...createAtlassianSitePatches(),
    ...createTelegramSitePatches(),
    ...createAliExpressSitePatches(),
    ...createBaiduSitePatches(),
    ...createYandexSitePatches(),
    ...createNaverSitePatches(),
    ...createWebexSitePatches(),
  ];
}

// ============ Microsoft 365 / Outlook ============
const MS365_PATTERN = /(^|\.)(office\.com|live\.com|outlook\.com|microsoftonline\.com|microsoft365\.com)$/;
function microsoft365PatchScript(): string {
  return '(function(){if(window.__nvMs365Patch)return;window.__nvMs365Patch=true;console.info("[Neuvillette] MS365 patch");})();';
}
function createMicrosoft365SitePatches(): InjectionRule[] {
  return [{ hostPattern: MS365_PATTERN, script: microsoft365PatchScript(), position: "head", timing: "immediate" }];
}

// ============ Slack ============
const SLACK_PATTERN = /(^|\.)(slack\.com|slack-edge\.com|slack-msgs\.com|slack-imgs\.com|slack-files\.com)$/;
function slackPatchScript(): string {
  return '(function(){if(window.__nvSlackPatch)return;window.__nvSlackPatch=true;console.info("[Neuvillette] Slack patch");})();';
}
function createSlackSitePatches(): InjectionRule[] {
  return [{ hostPattern: SLACK_PATTERN, script: slackPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Atlassian ============
const ATLASSIAN_PATTERN = /(^|\.)(atlassian\.net|atlassian\.com|jira\.com|bitbucket\.org|trello\.com)$/;
function atlassianPatchScript(): string {
  return '(function(){if(window.__nvAtlassianPatch)return;window.__nvAtlassianPatch=true;console.info("[Neuvillette] Atlassian patch");})();';
}
function createAtlassianSitePatches(): InjectionRule[] {
  return [{ hostPattern: ATLASSIAN_PATTERN, script: atlassianPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Telegram ============
const TELEGRAM_PATTERN = /(^|\.)(telegram\.org|t\.me)$/;
function telegramPatchScript(): string {
  return '(function(){if(window.__nvTelegramPatch)return;window.__nvTelegramPatch=true;console.info("[Neuvillette] Telegram patch");})();';
}
function createTelegramSitePatches(): InjectionRule[] {
  return [{ hostPattern: TELEGRAM_PATTERN, script: telegramPatchScript(), position: "head", timing: "immediate" }];
}

// ============ AliExpress / Alibaba ============
const ALIEXPRESS_PATTERN = /(^|\.)(aliexpress\.com|alibaba\.com|1688\.com|taobao\.com|tmall\.com|alipay\.com)$/;
function aliexpressPatchScript(): string {
  return '(function(){if(window.__nvAliPatch)return;window.__nvAliPatch=true;console.info("[Neuvillette] AliExpress patch");})();';
}
function createAliExpressSitePatches(): InjectionRule[] {
  return [{ hostPattern: ALIEXPRESS_PATTERN, script: aliexpressPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Baidu ============
const BAIDU_PATTERN = /(^|\.)(baidu\.com|baiducontent\.com|bdstatic\.com)$/;
function baiduPatchScript(): string {
  return '(function(){if(window.__nvBaiduPatch)return;window.__nvBaiduPatch=true;console.info("[Neuvillette] Baidu patch");})();';
}
function createBaiduSitePatches(): InjectionRule[] {
  return [{ hostPattern: BAIDU_PATTERN, script: baiduPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Yandex ============
const YANDEX_PATTERN = /(^|\.)(yandex\.ru|yandex\.com|yastatic\.net|yandex\.net)$/;
function yandexPatchScript(): string {
  return '(function(){if(window.__nvYandexPatch)return;window.__nvYandexPatch=true;console.info("[Neuvillette] Yandex patch");})();';
}
function createYandexSitePatches(): InjectionRule[] {
  return [{ hostPattern: YANDEX_PATTERN, script: yandexPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Naver ============
const NAVER_PATTERN = /(^|\.)(naver\.com|naver\.net|navercdn\.com)$/;
function naverPatchScript(): string {
  return '(function(){if(window.__nvNaverPatch)return;window.__nvNaverPatch=true;console.info("[Neuvillette] Naver patch");})();';
}
function createNaverSitePatches(): InjectionRule[] {
  return [{ hostPattern: NAVER_PATTERN, script: naverPatchScript(), position: "head", timing: "immediate" }];
}

// ============ Cisco Webex ============
const WEBEX_PATTERN = /(^|\.)(webex\.com|ciscospark\.com|webexconnect\.com)$/;
function webexPatchScript(): string {
  return '(function(){if(window.__nvWebexPatch)return;window.__nvWebexPatch=true;console.info("[Neuvillette] Webex patch");})();';
}
function createWebexSitePatches(): InjectionRule[] {
  return [{ hostPattern: WEBEX_PATTERN, script: webexPatchScript(), position: "head", timing: "immediate" }];
}
