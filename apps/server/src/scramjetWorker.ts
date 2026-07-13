import type { ProxyRuntimeVersions } from "./staticPaths.js";
import type { ProxyPathsConfig } from "./types.js";

function cacheVersionSegment(versions: ProxyRuntimeVersions): string {
  return `scramjet-${versions.scramjet}-controller-${versions.controller}`
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildScramjetServiceWorker(
  paths: ProxyPathsConfig,
  versions: ProxyRuntimeVersions
): string {
  const staticCacheName = `neuvillette-static-${cacheVersionSegment(versions)}`;

  return `
importScripts("${paths.controllerPrefix}controller.sw.js");

const shellTargetParam = "url";
const scramjetVirtualWasmPath = "scramjet.wasm.js";

function parseHttpTargetUrl(value) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

// 检测递归代理 URL（目标 URL 中又包含本代理源），提取最终目标，防止 /proxy/.../proxy/... 嵌套。
// 例如 Google 图片搜索结果生成的缩略图 URL 可能把本代理源当作 referrer 拼进目标 URL。
function unwrapRecursiveProxyTarget(targetUrl) {
  const proxyOrigin = self.location.origin;
  if (!targetUrl.startsWith(proxyOrigin + "/proxy/")) return targetUrl;

  // 递归解包，最多 3 层，防止无限循环
  for (let depth = 0; depth < 3; depth++) {
    const url = new URL(targetUrl);
    if (url.origin !== proxyOrigin || !url.pathname.startsWith("/proxy/")) break;
    const inner = readProxyPathTarget(url.pathname);
    if (!inner || inner === targetUrl) break;
    targetUrl = inner;
  }
  return targetUrl;
}

function readProxyPathTarget(pathname) {
  if (!pathname.startsWith("/proxy/")) return null;

  for (const segment of pathname.split("/")) {
    // 跳过明显不是 URL 的片段，避免把短路径段误当 URL 送给 Scramjet
    if (segment.length < 10 && !segment.includes("%")) continue;

    let candidate = segment;
    // 只在看起来像是编码过的 URL 时才尝试解码
    if (candidate.includes("%")) {
      try {
        candidate = decodeURIComponent(segment);
      } catch {
        // 解码失败时使用原始段继续尝试
        candidate = segment;
      }
    }

    const target = parseHttpTargetUrl(candidate);
    if (target) return unwrapRecursiveProxyTarget(target);
  }

  return null;
}

function readProxyFramePrefix(pathname) {
  if (!pathname.startsWith("/proxy/")) return null;
  const parts = pathname.split("/");
  if (parts.length < 5 || parts[1] !== "proxy" || !parts[2] || !parts[3]) {
    return null;
  }
  return "/" + parts.slice(1, 4).join("/") + "/";
}

function isScramjetVirtualWasmRequest(pathname) {
  const prefix = readProxyFramePrefix(pathname);
  return prefix ? pathname === prefix + scramjetVirtualWasmPath : false;
}

function readMalformedProxyRelativePath(url) {
  if (readProxyPathTarget(url.pathname)) return null;
  // Scramjet 自己的虚拟 WASM loader 由 controller 返回，不能当目标站相对资源改写。
  if (isScramjetVirtualWasmRequest(url.pathname)) return null;

  const prefix = readProxyFramePrefix(url.pathname);
  if (!prefix) return null;

  const rawRemainder = url.pathname.slice(prefix.length);
  if (!rawRemainder) return null;

  let relativePath = rawRemainder;
  try {
    relativePath = decodeURIComponent(rawRemainder);
  } catch {
    relativePath = rawRemainder;
  }

  const normalized = relativePath.trim();
  if (
    !normalized ||
    /^[a-z][a-z0-9+.-]*:/i.test(normalized) ||
    normalized.startsWith("//")
  ) {
    return null;
  }

  return normalized + url.search;
}

function readShellTargetFromUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin !== self.location.origin) return null;
    const target = url.searchParams.get(shellTargetParam);
    return parseHttpTargetUrl(target);
  } catch {
    return null;
  }
}

function readTargetFromClientLikeUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin !== self.location.origin) return null;
    return readProxyPathTarget(url.pathname) || readShellTargetFromUrl(value);
  } catch {
    return null;
  }
}

async function readMalformedProxyBaseTarget(event, request) {
  const referrerTarget = readTargetFromClientLikeUrl(request.referrer);
  if (referrerTarget) return referrerTarget;

  const clientId = event.clientId || event.resultingClientId;
  if (!clientId) return null;

  const client = await self.clients.get(clientId).catch(() => null);
  return client ? readTargetFromClientLikeUrl(client.url) : null;
}

function isProxySubresourceRequest(request) {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (request.mode === "navigate") return false;
  const destination = request.destination || "";
  return destination !== "document" && destination !== "iframe";
}

function createProxyNoContentResponse() {
  return new Response("", {
    status: 204,
    statusText: "No Content",
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

function eventWithRequest(event, request) {
  return new Proxy(event, {
    get(target, prop) {
      if (prop === "request") return request;
      return target[prop];
    }
  });
}

async function normalizeMalformedProxyResource(event, request, url) {
  if (!isProxySubresourceRequest(request)) return null;

  const relativePath = readMalformedProxyRelativePath(url);
  if (!relativePath) return null;

  const proxyFramePrefix = readProxyFramePrefix(url.pathname);
  const baseTarget = await readMalformedProxyBaseTarget(event, request);
  if (!proxyFramePrefix || !baseTarget) {
    return createProxyNoContentResponse();
  }

  try {
    const absoluteTarget = new URL(relativePath, baseTarget);
    if (
      absoluteTarget.protocol !== "http:" &&
      absoluteTarget.protocol !== "https:"
    ) {
      return createProxyNoContentResponse();
    }

    const proxyUrl = new URL(
      proxyFramePrefix + encodeURIComponent(absoluteTarget.href),
      self.location.origin
    );
    return new Request(proxyUrl.href, request);
  } catch {
    return createProxyNoContentResponse();
  }
}

function isTopLevelProxyDocumentNavigation(event, request, url) {
  const fetchDestination = request.headers.get("sec-fetch-dest");
  // iframe 内的 frame.go(...) 会带上发起它的壳层 clientId；只有顶层地址栏直开才没有。
  const hasNoInitiatingClient = !event.clientId;
  const isTopLevelDocument = fetchDestination
    ? fetchDestination === "document"
    : request.destination === "document";

  return (
    hasNoInitiatingClient &&
    request.method === "GET" &&
    request.mode === "navigate" &&
    isTopLevelDocument &&
    url.origin === self.location.origin &&
    url.pathname.startsWith("/proxy/")
  );
}

function createShellRedirectUrl(target) {
  const url = new URL("/", self.location.origin);
  url.searchParams.set(shellTargetParam, target);
  return url.href;
}

function addProxyDocumentIsolationHeaders(response, request) {
  if (request.mode !== "navigate") return response;

  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

// ─── 静态资源缓存策略（弱网优化）─────────────────────────────────────────
// 缓存 Scramjet 运行时、Controller 注入脚本和 WASM，这些资源在部署更新前不变。
// 策略：Cache-First（优先缓存），后台 stale-while-revalidate 更新。

const STATIC_CACHE_NAME = ${JSON.stringify(staticCacheName)};
const STATIC_CACHE_PATTERNS = [
  new URL("${paths.scramPrefix}scramjet_bundled.js", self.location.origin).href,
  new URL("${paths.scramPrefix}scramjet.js", self.location.origin).href,
  new URL("${paths.scramPrefix}scramjet.wasm", self.location.origin).href,
  new URL("${paths.controllerPrefix}controller.api.js", self.location.origin).href,
  new URL("${paths.controllerPrefix}controller.inject.js", self.location.origin).href,
  new URL("${paths.controllerPrefix}controller.sw.js", self.location.origin).href,
];

function isStaticCachedAsset(url) {
  return STATIC_CACHE_PATTERNS.some((pattern) => url.href === pattern);
}

self.addEventListener("install", (event) => {
  // 预热：安装阶段即缓存静态资源，后续请求可直接从缓存命中。
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE_NAME);
      await cache.addAll(STATIC_CACHE_PATTERNS).catch(() => {
        // 部分资源可能尚未部署（如开发环境），忽略缓存失败。
      });
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  // 清理旧版本缓存，避免磁盘膨胀。
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("neuvillette-static-") && k !== STATIC_CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // ── 静态资源缓存优先（弱网优化） ──
  // Scramjet 运行时/Controller/WASM 在一次部署内不变，Cache-First 消除重复下载。
  if (request.method === "GET" && isStaticCachedAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) {
          // 后台 stale-while-revalidate：返回缓存的同时异步更新
          cache.add(request).catch(() => {});
          return cached;
        }
        // 缓存未命中（首次或缓存被清），走网络并缓存
        const networkResponse = await fetch(request);
        if (networkResponse.ok) {
          cache.put(request, networkResponse.clone()).catch(() => {});
        }
        return networkResponse;
      })()
    );
    return;
  }

  // 放过浏览器扩展、blob、data URL 和非 GET/HEAD/POST 请求
  if (
    url.protocol === "chrome-extension:" ||
    url.protocol === "blob:" ||
    url.protocol === "data:" ||
    url.protocol === "about:" ||
    url.protocol === "javascript:"
  ) {
    return;
  }

  // 用户把 iframe 内部 /proxy/... 链接当成顶层地址打开时，先回到 React 壳层保留顶栏。
  const shellTarget = isTopLevelProxyDocumentNavigation(event, request, url)
    ? readProxyPathTarget(url.pathname)
    : null;
  if (shellTarget) {
    event.respondWith(Response.redirect(createShellRedirectUrl(shellTarget), 302));
    return;
  }

  // 代理源内的 /proxy/ 前缀请求由 Scramjet controller 处理
  if ($scramjetController.shouldRoute(event)) {
    event.respondWith(
      (async () => {
        const normalized = await normalizeMalformedProxyResource(event, request, url);
        if (normalized instanceof Response) return normalized;

        const routeEvent = normalized
          ? eventWithRequest(event, normalized)
          : event;

        return $scramjetController.route(routeEvent);
      })()
        .then((response) => addProxyDocumentIsolationHeaders(response, request))
        .catch((error) => {
          console.error("[Neuvillette] SW route failed:", error);
          // 返回友好错误页而不是让浏览器显示网络错误
          return addProxyDocumentIsolationHeaders(
            new Response(
              "<!doctype html><meta charset=utf-8><title>Proxy Error</title>" +
              "<h1>代理请求失败</h1><p>" + (error.message || "Unknown error") + "</p>",
              {
                status: 502,
                headers: { "Content-Type": "text/html; charset=utf-8" }
              }
            ),
            request
          );
        })
    );
    return;
  }

  // 对其他请求（如直接导航到代理应用页面），不拦截
});

// 处理未捕获的 Service Worker 错误
self.addEventListener("error", (event) => {
  console.error("[Neuvillette] SW error:", event.message);
});

self.addEventListener("unhandledrejection", (event) => {
  console.error("[Neuvillette] SW unhandled rejection:", event.reason);
});
`.trimStart();
}
