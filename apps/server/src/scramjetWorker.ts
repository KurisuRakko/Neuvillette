export const SCRAMJET_SERVICE_WORKER = `
importScripts("/controller/controller.sw.js");

const shellTargetParam = "url";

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

function readProxyPathTarget(pathname) {
  if (!pathname.startsWith("/proxy/")) return null;

  for (const segment of pathname.split("/")) {
    const candidates = [segment];
    try {
      candidates.push(decodeURIComponent(segment));
    } catch {
      // Scramjet 路径偶尔会带不完整转义，跳过坏片段即可。
    }

    for (const candidate of candidates) {
      const target = parseHttpTargetUrl(candidate);
      if (target) return target;
    }
  }

  return null;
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

self.addEventListener("install", (event) => {
  // 代理运行时升级后立刻切到新 worker，避免旧 Scramjet 逻辑继续接管请求。
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  // 新 worker 接管现有页面，减少用户刷新后仍被旧 Service Worker 控制的概率。
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // 放过浏览器扩展、blob、data URL 和非 GET/HEAD/POST 请求
  const url = new URL(request.url);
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
      $scramjetController
        .route(event)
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
