import { Agent as HttpAgent, type IncomingMessage } from "node:http";
import { Agent as HttpsAgent } from "node:https";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import { createBareServer } from "@neuvillette/bare-server-node";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest
} from "fastify";
import { loadConfig } from "./config.js";
import {
  buildPriestessLoginUrl,
  callbackReturnTo,
  exchangeLoginCode,
  refreshSessionTokens,
  revokePriestessSession
} from "./priestess.js";
import { closePreflightAgents, preflightProxyTarget } from "./proxyPreflight.js";
import { diagnoseProxyTarget } from "./diagnose.js";
import {
  assertBareRemoteAllowed,
  createSafeLookup,
  effectiveProxySecurityBlockedHosts,
  formatProxyValidationError,
  isProxySecurityBlockedError,
  resolveAndValidateHostname,
  SECURITY_LEVEL_UNSUPPORTED_CODE,
  startDnsCacheCleanup,
  validateProxyInput
} from "./security/urlGuard.js";
import {
  buildRequireUser,
  clearAuthStateCookie,
  clearSessionCookies,
  consumeAuthStateCookie,
  createSession,
  deleteSession,
  readSessionFromRequest,
  readUserFromRawRequest,
  signTransportToken,
  setAuthStateCookie,
  startSessionCleanup,
  verifyTransportToken,
  updateSession
} from "./session.js";
import { buildScramjetServiceWorker } from "./scramjetWorker.js";
import {
  bareTransportStaticPath,
  proxyRuntimeVersions,
  scramjetControllerStaticPath,
  scramjetStaticPath
} from "./staticPaths.js";
import type { AppConfig, SessionUser } from "./types.js";

type BuildOptions = {
  config?: Partial<AppConfig>;
};

type BareServerOptions = NonNullable<Parameters<typeof createBareServer>[1]>;
type BareResponseHeaderMap = Record<string, string | string[]>;

type AuthCallbackBody = {
  login_code?: string;
  state?: string;
};

type LoggableRequest = {
  method?: string;
  url?: string;
  hostname?: string;
  remoteAddress?: string;
  remotePort?: number;
};

function targetHostForLog(rawTarget: string): string {
  try {
    const targetUrl = new URL(
      /^[a-z][a-z\d+.-]*:/i.test(rawTarget) ? rawTarget : `https://${rawTarget}`
    );
    return targetUrl.hostname ? `[host:${targetUrl.hostname}]` : "[redacted]";
  } catch {
    return "[redacted]";
  }
}

export function redactRequestUrlForLog(rawUrl: string | undefined): string {
  const fallback = rawUrl || "/";

  try {
    const url = new URL(fallback, "http://neuvillette.local");
    url.pathname = url.pathname.replace(
      /^\/bare-session\/[^/]+(?=\/|$)/,
      "/bare-session/[redacted]"
    );

    if (
      (url.pathname === "/api/proxy/validate" ||
        url.pathname === "/api/proxy/preflight") &&
      url.searchParams.has("url")
    ) {
      url.searchParams.set("url", targetHostForLog(url.searchParams.get("url")!));
    }

    return `${url.pathname}${url.search}`;
  } catch {
    return fallback.replace(
      /^\/bare-session\/[^/]+(?=\/|$)/,
      "/bare-session/[redacted]"
    );
  }
}

function requestLogSerializer(request: LoggableRequest) {
  return {
    method: request.method,
    url: redactRequestUrlForLog(request.url),
    host: request.hostname,
    remoteAddress: request.remoteAddress,
    remotePort: request.remotePort
  };
}

async function registerProtectedStatic(
  app: FastifyInstance,
  prefix: string,
  root: string,
  requireUser: (request: FastifyRequest, reply: FastifyReply) => Promise<void>,
  /** 缓存策略：Scramjet/Controller/Bare 使用可重验证私有缓存，SPA 口使用 no-cache */
  cacheControlHeader = "private, must-revalidate",
): Promise<void> {
  await app.register(async (privateApp) => {
    privateApp.addHook("preHandler", requireUser);
    await privateApp.register(fastifyStatic, {
      root,
      prefix,
      decorateReply: false,
      cacheControl: false,
      setHeaders(response) {
        response.setHeader("Cache-Control", cacheControlHeader);
      }
    });
  });
}

function writeUnauthorizedUpgrade(socket: Duplex): void {
  socket.write(
    "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
  );
  socket.destroy();
}

function readBareSessionToken(rawUrl: string | undefined, prefix: string): string | null {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = rawUrl?.match(new RegExp(`^${escaped}([^/]+)(?=\\/|$)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function rewriteBareSessionUrl(rawUrl: string | undefined, sessionPrefix: string, barePrefix: string): string {
  const escaped = sessionPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // 替换时去掉 barePrefix 的尾部斜杠，因为后续路径段自带斜杠
  return (rawUrl || "/").replace(
    new RegExp(`^${escaped}[^/]+(?=\\/|$)`),
    barePrefix.replace(/\/$/, "")
  );
}

async function devUser(): Promise<SessionUser> {
  return {
    id: "dev-user",
    email: "dev@localhost",
    name: "Local Dev"
  };
}

function createAuthState(): string {
  return randomBytes(32).toString("base64url");
}

function publicAuthConfig(config: AppConfig) {
  return {
    priestess: {
      apiBaseUrl: config.priestess.apiBaseUrl.href.replace(/\/$/, ""),
      appId: config.priestess.appId,
      returnTo: callbackReturnTo(config)
    }
  };
}

async function buildSpaIndexSender(config: AppConfig) {
  // 在启动时一次读入内存，避免每个请求都从磁盘重新读取
  const html = await readFile(join(config.webDistDir, "index.html"), "utf8");
  return (reply: FastifyReply) => {
    reply.type("text/html; charset=utf-8").send(html);
  };
}

function authRedirectHtml(loginUrl: string, state: string): string {
  return `<!doctype html><meta charset="utf-8"><script>sessionStorage.setItem("neuvillette:auth-state",${JSON.stringify(state)});location.replace(${JSON.stringify(loginUrl)});</script>`;
}

export function createBareHttpAgent(): HttpAgent {
  return new HttpAgent({
    keepAlive: true,
    // 每条 host 最大并发连接数；默认 Infinity 在高延迟下导致过多慢速连接。
    // 控制在合理范围让连接池复用更充分，减少 TCP 握手开销。
    maxSockets: Number.parseInt(process.env.PROXY_MAX_SOCKETS || "36", 10) || 36,
    // 空闲连接保活时长（ms）；线路差时适度延长让连接在请求间隔中保持。
    keepAliveMsecs: Number.parseInt(process.env.PROXY_KEEPALIVE_MS || "60000", 10) || 60000,
    // 新建连接超时（ms）；弱网下 TCP 握手可能超 10s，15s 覆盖大多数高延迟场景。
    timeout: Number.parseInt(process.env.PROXY_CONNECT_TIMEOUT_MS || "15000", 10) || 15000,
    // FIFO 调度让连接分布更均匀，避免少数连接堆积请求。
    scheduling: "fifo" as const,
  });
}

export function createBareHttpsAgent(): HttpsAgent {
  return new HttpsAgent({
    keepAlive: true,
    maxSockets: Number.parseInt(process.env.PROXY_MAX_SOCKETS || "36", 10) || 36,
    keepAliveMsecs: Number.parseInt(process.env.PROXY_KEEPALIVE_MS || "60000", 10) || 60000,
    timeout: Number.parseInt(process.env.PROXY_CONNECT_TIMEOUT_MS || "15000", 10) || 15000,
    scheduling: "fifo" as const,
    // Bare 的文档请求只需要 HTTP/1.1；固定 ALPN 可避开部分站点/代理链路协商失败。
    ALPNProtocols: ["http/1.1"],
    // 使用 Chrome 128 的 TLS 密码套件顺序，降低 Node.js 默认 TLS 指纹的可识别性
    ciphers: process.env.PROXY_TLS_CIPHERS || [
      "TLS_AES_128_GCM_SHA256",
      "TLS_AES_256_GCM_SHA384",
      "TLS_CHACHA20_POLY1305_SHA256",
      "ECDHE-ECDSA-AES128-GCM-SHA256",
      "ECDHE-RSA-AES128-GCM-SHA256",
      "ECDHE-ECDSA-AES256-GCM-SHA384",
      "ECDHE-RSA-AES256-GCM-SHA384",
      "ECDHE-ECDSA-CHACHA20-POLY1305",
      "ECDHE-RSA-CHACHA20-POLY1305",
      "ECDHE-RSA-AES128-SHA",
      "ECDHE-RSA-AES256-SHA",
      "AES128-GCM-SHA256",
      "AES256-GCM-SHA384",
      "AES128-SHA",
      "AES256-SHA",
    ].join(":"),
    honorCipherOrder: true,
  });
}

const bareSerializedPolicyHeaders = new Set([
  "clear-site-data",
  "content-security-policy",
  "content-security-policy-report-only",
  "cross-origin-embedder-policy",
  "cross-origin-embedder-policy-report-only",
  "cross-origin-opener-policy",
  "cross-origin-opener-policy-report-only",
  "cross-origin-resource-policy",
  "expect-ct",
  "nel",
  "origin-agent-cluster",
  "public-key-pins",
  "public-key-pins-report-only",
  "report-to",
  "reporting-endpoints",
  "strict-transport-security",
  "x-content-security-policy",
  "x-frame-options",
  "x-webkit-csp",
  // 补充：跨源资源策略和浏览器特性头
  "referrer-policy",
  "permissions-policy",
  "feature-policy",
  "x-content-type-options",
  "timing-allow-origin",
  "x-download-options",
  "x-permitted-cross-domain-policies",
  "x-dns-prefetch-control",
  // CORS 响应头（目标源的 CORS 策略对代理源无意义）
  "access-control-allow-origin",
  "access-control-allow-credentials",
  "access-control-allow-methods",
  "access-control-allow-headers",
  "access-control-expose-headers",
  "access-control-max-age",
]);

export function compactBareResponseHeaders(
  headers: BareResponseHeaderMap
): BareResponseHeaderMap {
  const compacted: BareResponseHeaderMap = {};

  for (const [key, value] of Object.entries(headers)) {
    // 这些策略头对代理源不可复用，且 CSP/报告头很容易把 nginx upstream header 顶爆。
    if (bareSerializedPolicyHeaders.has(key.toLowerCase())) continue;
    compacted[key] = value;
  }

  return compacted;
}

export async function buildApp(
  options: BuildOptions = {}
): Promise<FastifyInstance> {
  const config = loadConfig(options.config);
  const app = Fastify({
    logger:
      config.nodeEnv !== "test"
        ? {
            serializers: {
              req: requestLogSerializer
            }
          }
        : false
  });
  const requireUser = buildRequireUser(config);

  // 定期清理过期会话，防止内存无限增长
  startSessionCleanup(config);

  // 定期清理过期 DNS 缓存条目
  startDnsCacheCleanup();

  // 在启动时缓存 SPA index.html，避免每个请求都从磁盘读取
  const sendSpaIndex = await buildSpaIndexSender(config);

  // 路径前缀解构：后续 Bare server、路由、钩子都需要用到
  const { bareSessionPrefix, barePrefix, swPath, scramPrefix, controllerPrefix, bareTransportPrefix } = config.paths;

  await app.register(cookie);

  const safeLookup = createSafeLookup(
    config
  ) as unknown as BareServerOptions["lookup"];
  const bareHttpAgent = createBareHttpAgent();
  const bareHttpsAgent = createBareHttpsAgent();
  const bareServer = createBareServer(barePrefix, {
    // 浏览器导航会正常取消大量子资源请求；Bare 内部直接打印会把这些取消误报成故障。
    logErrors: false,
    blockLocal: false,
    lookup: safeLookup,
    httpAgent: bareHttpAgent,
    httpsAgent: bareHttpsAgent,
    filterResponseHeaders: compactBareResponseHeaders,
    filterRemote(remote) {
      assertBareRemoteAllowed(remote, config);
    }
  });

  app.addHook("onRequest", async (request, reply) => {
    const rawUrl = request.raw.url || "/";

    if (rawUrl.startsWith(bareSessionPrefix)) {
      const session = await verifyTransportToken(
        readBareSessionToken(rawUrl, bareSessionPrefix),
        config
      );

      if (!session) {
        reply.status(401).send({ error: "authentication_required" });
        return;
      }

      // Bare V3 使用原始请求流转发 POST/流式 body，必须在 Fastify body parser 前接管。
      request.raw.url = rewriteBareSessionUrl(rawUrl, bareSessionPrefix, barePrefix);
      reply.hijack();
      await bareServer.routeRequest(request.raw, reply.raw);
      return;
    }

    if (rawUrl.startsWith(barePrefix)) {
      const user = await readUserFromRawRequest(request.raw, config);
      if (!user) {
        reply.status(401).send({ error: "authentication_required" });
        return;
      }

      // 直接 barePrefix 仍走会话 cookie 鉴权，只提前接管以保留原始请求体。
      reply.hijack();
      await bareServer.routeRequest(request.raw, reply.raw);
    }
  });

  // 为代理源添加 COEP/COOP 头，使目标页面能使用 SharedArrayBuffer 等现代 API。
  // credentialless 模式无需目标子资源显式设置 CORP，兼容性最好。
  // 可通过 PROXY_NO_ISOLATION_HEADERS=true 禁用，减少固定响应头指纹。
  if (config.injectIsolationHeaders) {
    app.addHook("onSend", async (_request, reply) => {
      const contentType = reply.getHeader("content-type");
      if (typeof contentType === "string" && contentType.includes("text/html")) {
        reply.header("Cross-Origin-Embedder-Policy", "credentialless");
        reply.header("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
      }
    });
  }

  app.addHook("onClose", async () => {
    bareServer.close();
    bareHttpAgent.destroy();
    bareHttpsAgent.destroy();
    closePreflightAgents();
  });

  app.setErrorHandler((error, request, reply) => {
    // BareError 使用 status 属性而非 statusCode；兼容两种命名
    const typedError = error as {
      statusCode?: number;
      status?: number;
      message?: string;
      body?: { code?: string; id?: string; message?: string };
    };
    const statusCode = typedError.statusCode ?? typedError.status ?? 500;
    const errorMessage =
      typedError.body?.message || typedError.message || "Request failed";
    request.log.error({ err: error }, "request failed");
    reply.status(statusCode).send({
      error: statusCode >= 500 ? "internal_error" : "request_error",
      message: errorMessage,
    });
  });

  app.get("/api/session", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const session = await readSessionFromRequest(request, config);

    if (session) {
      try {
        const refreshed = await refreshSessionTokens(config, session);
        if (refreshed) await updateSession(reply, session, config);
      } catch (error) {
        request.log.warn({ err: error }, "Priestess refresh failed");
        deleteSession(session.id);
        clearSessionCookies(reply, config);
        return {
          authenticated: false,
          user: null,
          proxyReady: false,
          devAuthAvailable: config.devAuthEnabled,
          auth: publicAuthConfig(config),
          proxyPolicy: {
            securityBlockedHosts: effectiveProxySecurityBlockedHosts(config)
          }
        };
      }
    }

    // 已认证时一次性下发 transport token，省去客户端的单独请求
    const transportToken =
      session ? await signTransportToken(session, config) : undefined;

    return {
      authenticated: Boolean(session),
      user: session?.user || null,
      proxyReady: Boolean(session),
      devAuthAvailable: config.devAuthEnabled,
      auth: publicAuthConfig(config),
      proxyPolicy: {
        securityBlockedHosts: effectiveProxySecurityBlockedHosts(config)
      },
      // 路径配置暴露给前端，支持自定义前缀
      paths: {
        bareSessionPrefix: config.paths.bareSessionPrefix,
        barePrefix: config.paths.barePrefix,
        swPath: config.paths.swPath,
        scramPrefix: config.paths.scramPrefix,
        controllerPrefix: config.paths.controllerPrefix,
        bareTransportPrefix: config.paths.bareTransportPrefix,
      },
      ...(transportToken
        ? {
            transportToken,
            transportTokenExpiresInSeconds: config.sessionMaxAgeSeconds,
          }
        : {}),
    };
  });

  app.get("/api/proxy/validate", { preHandler: requireUser }, async (request) => {
    const { url: rawUrl } = request.query as { url?: string };

    if (!rawUrl) {
      return { ok: false, error: "URL is required" };
    }

    let url: URL | undefined;
    try {
      url = validateProxyInput(rawUrl, config);
      await resolveAndValidateHostname(url.hostname);
      return { ok: true, normalizedUrl: url.href };
    } catch (error) {
      if (isProxySecurityBlockedError(error)) {
        return {
          ok: false,
          error: "安全级别不支持",
          code: SECURITY_LEVEL_UNSUPPORTED_CODE,
          blocking: true
        };
      }

      return {
        ok: false,
        error: formatProxyValidationError(error, url?.hostname)
      };
    }
  });

  app.get("/api/proxy/preflight", { preHandler: requireUser }, async (request) => {
    const { url: rawUrl } = request.query as { url?: string };

    if (!rawUrl) {
      return { ok: false, error: "URL is required" };
    }

    return preflightProxyTarget(rawUrl, config);
  });

  app.get(
    "/api/proxy/diagnose",
    { preHandler: requireUser },
    async (request) => {
      const { url: rawUrl } = request.query as { url?: string };

      if (!rawUrl) {
        return { ok: false, error: "URL is required" };
      }

      return diagnoseProxyTarget(rawUrl, config);
    }
  );

  app.get(
    "/api/proxy/transport-token",
    { preHandler: requireUser },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      return {
        token: await signTransportToken(request.session!, config),
        expiresInSeconds: config.sessionMaxAgeSeconds
      };
    }
  );

  app.get("/auth/login", async (request, reply) => {
    const state = createAuthState();
    await setAuthStateCookie(reply, state, config);
    const loginUrl = await buildPriestessLoginUrl(config);
    request.log.info({ appId: config.priestess.appId }, "redirecting to Priestess");
    reply.type("text/html; charset=utf-8").send(authRedirectHtml(loginUrl, state));
  });

  app.post("/auth/login/start", async (_request, reply) => {
    const state = createAuthState();
    await setAuthStateCookie(reply, state, config);
    return {
      loginUrl: await buildPriestessLoginUrl(config),
      state
    };
  });

  app.get("/auth/callback", async (_request, reply) => {
    sendSpaIndex(reply);
  });

  app.post("/auth/callback", async (request, reply) => {
    const body = (request.body || {}) as AuthCallbackBody;
    const loginCode = body.login_code?.trim();
    const state = body.state?.trim();

    if (!loginCode) {
      clearAuthStateCookie(reply, config);
      reply.status(400).send({ error: "missing_login_code" });
      return;
    }

    if (!state) {
      clearAuthStateCookie(reply, config);
      reply.status(400).send({ error: "missing_auth_state" });
      return;
    }

    if (!(await consumeAuthStateCookie(request, reply, state, config))) {
      reply.status(400).send({ error: "invalid_auth_state" });
      return;
    }

    const { user, tokens } = await exchangeLoginCode(config, loginCode);
    await createSession(reply, user, config, tokens);
    return {
      ok: true,
      user,
      proxyReady: true
    };
  });

  if (config.devAuthEnabled) {
    app.get("/auth/dev-login", async (_request, reply) => {
      await createSession(reply, await devUser(), config);
      reply.redirect("/");
    });
  }

  app.post("/auth/logout", async (request, reply) => {
    const session = await readSessionFromRequest(request, config);
    try {
      await revokePriestessSession(config, session);
    } catch (error) {
      request.log.warn({ err: error }, "Priestess logout failed");
    }
    deleteSession(session?.id);
    clearSessionCookies(reply, config);
    return { ok: true, purgeProxyStorage: true };
  });

  // 在启动时构建 SW 脚本，注入当前路径配置
  const swScript = buildScramjetServiceWorker(
    config.paths,
    proxyRuntimeVersions()
  );

  app.get(swPath, { preHandler: requireUser }, async (_request, reply) => {
    reply
      .type("application/javascript; charset=utf-8")
      .header("Cache-Control", "no-store")
      .send(swScript);
  });

  await registerProtectedStatic(
    app,
    scramPrefix,
    scramjetStaticPath(),
    requireUser
  );
  await registerProtectedStatic(
    app,
    controllerPrefix,
    scramjetControllerStaticPath(),
    requireUser
  );
  await registerProtectedStatic(
    app,
    bareTransportPrefix,
    bareTransportStaticPath(),
    requireUser
  );

  app.server.on(
    "upgrade",
    async (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const bareSessionToken = readBareSessionToken(request.url, bareSessionPrefix);

      if (bareSessionToken) {
        const session = await verifyTransportToken(bareSessionToken, config);
        if (!session) {
          writeUnauthorizedUpgrade(socket);
          return;
        }

        request.url = rewriteBareSessionUrl(request.url, bareSessionPrefix, barePrefix);
        try {
          await bareServer.routeUpgrade(request, socket, head);
        } catch {
          socket.destroy();
        }
        return;
      }

      if (!bareServer.shouldRoute(request)) {
        socket.destroy();
        return;
      }

      const user = await readUserFromRawRequest(request, config);
      if (!user) {
        writeUnauthorizedUpgrade(socket);
        return;
      }

      try {
        await bareServer.routeUpgrade(request, socket, head);
      } catch {
        socket.destroy();
      }
    }
  );

  // SPA 构建物：hashed 资源长期不可变缓存，index.html 每次验证
  const { stat } = await import("node:fs/promises");
  const assetsDir = join(config.webDistDir, "assets");
  let hasAssetsDir = false;
  try {
    const assetsStat = await stat(assetsDir);
    hasAssetsDir = assetsStat.isDirectory();
  } catch {
    // assets 子目录不存在时跳过
  }

  if (hasAssetsDir) {
    await app.register(fastifyStatic, {
      root: assetsDir,
      prefix: "/assets/",
      decorateReply: false,
      cacheControl: false,
      setHeaders(response) {
        response.setHeader(
          "Cache-Control",
          "public, max-age=31536000, immutable"
        );
      }
    });
  }

  await app.register(fastifyStatic, {
    root: config.webDistDir,
    prefix: "/",
    decorateReply: false,
    cacheControl: false,
    setHeaders(response, path) {
      // index.html 入口始终验证；其他 Vite 未分块的资源也设短缓存
      const isIndex = path.endsWith("/index.html") || path === "/index.html";
      response.setHeader(
        "Cache-Control",
        isIndex ? "no-cache" : "public, max-age=3600"
      );
    }
  });

  app.setNotFoundHandler(async (request, reply) => {
    // /proxy/* 是 Scramjet 代理协议的虚拟路径，由 Service Worker 拦截。
    // 如果请求绕过了 SW（注册/激活前的竞态等），直接返回空资源并携带正确的
    // MIME 类型，避免 JSON 404 被浏览器按 MIME 类型拒绝执行（如 Cloudflare
    // challenge 脚本注入后触发 strict MIME checking）。
    const rawUrl = request.raw.url || "/";
    if (rawUrl.startsWith("/proxy/")) {
      const ext = rawUrl.split("?")[0].split(".").pop()?.toLowerCase();
      const body = "/* Neuvillette */\n";
      if (ext === "js" || ext === "mjs") {
        reply.type("application/javascript; charset=utf-8");
      } else if (ext === "css") {
        reply.type("text/css; charset=utf-8");
      } else {
        reply.type("text/plain; charset=utf-8");
      }
      reply.header("Cache-Control", "no-store");
      reply.send(ext === "js" || ext === "mjs" || ext === "css" ? body : "");
      return;
    }

    reply.status(404).send({ error: "not_found" });
  });

  return app;
}
