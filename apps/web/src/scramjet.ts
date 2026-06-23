import type * as ScramjetExports from "@mercuryworkshop/scramjet";
import type { ScramjetConfig } from "@mercuryworkshop/scramjet";
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type {
  Config as ControllerConfig,
  Frame
} from "@mercuryworkshop/scramjet-controller";
import { formatCompatibilityMessage, type CompatibilityIssue } from "./compatibility";
import { createDomSanitizerPlugin } from "./plugins/domSanitizer";
import { createDynamicContentPlugin } from "./plugins/dynamicContent";
import { createFingerprintGuardPlugin } from "./plugins/fingerprintGuard";
import { createScriptInjectorPlugin } from "./plugins/scriptInjector";
import { getAllSitePatches } from "./plugins/sitePatches";
import { createStorageSyncPlugin } from "./plugins/storageSync";
import { createWebRTCGuardPlugin } from "./plugins/webrtcGuard";
import {
  isDuckDuckGoLiteSearchUrl,
  isLimitedCompatibilityUrl,
} from "./proxyUi";
import { createAuthenticatedTransport } from "./scramjetTransport";
import { SITE_PROFILES } from "./siteProfiles";
import {
  DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
  normalizeAdvancedCompatibilityPreferences,
  type AdvancedCompatibilityPreferences,
} from "./uiPreferences";

export type NeuvilletteScramjetFrame = {
  frame: HTMLIFrameElement;
  go: (url: string | URL) => void;
  back: () => void;
  forward: () => void;
  reload: () => void;
};

type ScramjetRuntime = Pick<
  typeof ScramjetExports,
  "defaultConfig" | "versionInfo"
>;
type ScramjetControllerRuntime = Pick<
  typeof ControllerExports,
  "Controller" | "ManagedPlugin"
>;
type ShellNavigateHandler = (url: string) => void;

const proxyPrefix = "/proxy/";
const bareTransportTimeoutMs = 8_000;
const runtimeScriptTimeoutMs = 8_000;

/**
 * 站点兼容性分组 —— 按域名模式为不同类型的站点提供一致的 Scramjet 标志。
 * 某些站点在代理内需要特殊处理（如更宽松的错误处理、更多的 URL 重写策略）。
 */

// Google 家族：Google 搜索、YouTube、Gstatic CDN、reCAPTCHA
const googleSitePattern =
  "(^|\\.)((youtube|google|gstatic|googleapis|googleusercontent|googletagmanager|googletagservices|google-analytics)\\.com|recaptcha\\.net|g\\.co|youtu\\.be)$";

// Microsoft 家族：Microsoft、Office 365、Bing、Outlook、GitHub、LinkedIn
const microsoftSitePattern =
  "(^|\\.)((microsoft|office|office365|live|bing|msn|outlook|azure|github|linkedin|sharepoint|onedrive|skype|xbox)\\.com|github\\.io|githubassets\\.com)$";

// Meta 家族：Facebook、Instagram、WhatsApp、Threads
const metaSitePattern =
  "(^|\\.)((facebook|fbcdn|instagram|meta|whatsapp|threads|messenger|oculus)\\.(com|net)|fb\\.com|fb\\.me)$";

// 社交媒体 / 大型平台
const socialLargePattern =
  "(^|\\.)((twitter|x\\.com|twimg|reddit|redditmedia|redd\\.it|discord|discordapp|discordcdn|tiktok|pinterest|pinimg|snapchat|telegram|t\\.me)\\.(com|net|org)|twitch\\.tv)$";

// CDN / 静态资源托管 —— 这些域通常只提供静态文件，不需要完整 DOM 重写
const cdnStaticPattern =
  "(^|\\.)((cloudflare|akamai|akamaiedge|akamaihd|fastly|cloudfront|cdn77|cdnjs|jsdelivr|unpkg)\\.(com|net|org))$";

const loadedRuntimeScripts = new Map<string, Promise<void>>();

declare global {
  interface Window {
    $scramjet?: ScramjetRuntime;
    $scramjetController?: ScramjetControllerRuntime;
  }
}

function loadClassicScript(src: string): Promise<void> {
  const absoluteSrc = new URL(src, window.location.origin).href;
  const existing = loadedRuntimeScripts.get(absoluteSrc);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = window.setTimeout(() => {
      script.remove();
      reject(new Error(`Scramjet runtime load timed out: ${src}`));
    }, runtimeScriptTimeoutMs);

    script.src = absoluteSrc;
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error(`Scramjet runtime failed to load: ${src}`));
    };
    document.head.append(script);
  });

  loadedRuntimeScripts.set(absoluteSrc, promise);
  return promise;
}

async function loadScramjetRuntime(): Promise<{
  scramjet: ScramjetRuntime;
  controller: ScramjetControllerRuntime;
}> {
  if (!window.$scramjet) {
    await loadClassicScript("/scram/scramjet_bundled.js");
  }
  if (!window.$scramjet) {
    throw new Error("Scramjet runtime did not expose $scramjet");
  }

  if (!window.$scramjetController) {
    await loadClassicScript("/controller/controller.api.js");
  }
  if (!window.$scramjetController) {
    throw new Error("Scramjet controller did not expose $scramjetController");
  }

  return {
    scramjet: window.$scramjet,
    controller: window.$scramjetController
  };
}

function createUrlWatcherPlugin(
  ManagedPlugin: ScramjetControllerRuntime["ManagedPlugin"],
  onUrlChange: (url: string) => void
): ControllerExports.ManagedPlugin {
  return new (class UrlWatcherPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-url-watcher", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const notify = () => {
          onUrlChange(context.client.url.href);
        };

        notify();
        this.tap(context.client.hooks.lifecycle.navigate, (_context, props) => {
          if (typeof props?.url === "string") onUrlChange(props.url);
        });
        context.window.addEventListener("hashchange", notify, { capture: true });
      });
    }
  })();
}

function createShellMessageHandler(
  onUrlChange: (url: string) => void,
  onNavigate?: ShellNavigateHandler
) {
  return (payload: unknown): boolean => {
    if (!payload || typeof payload !== "object") return false;

    const data = payload as Record<string, unknown>;
    if (data.type === "neuvillette:navigate" && typeof data.url === "string") {
      if (!onNavigate) return false;
      onNavigate(data.url);
      return true;
    }

    if (data.type === "neuvillette:urlchange" && typeof data.url === "string") {
      onUrlChange(data.url);
      return true;
    }

    return false;
  };
}

function createRequestErrorPlugin(
  ManagedPlugin: ScramjetControllerRuntime["ManagedPlugin"],
  onError: (message: string, issue?: CompatibilityIssue) => void
): ControllerExports.ManagedPlugin {
  return new (class RequestErrorPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-request-error", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.error.request, (context, props) => {
        props.suppressError = false;
        const error = context?.error;
        const message = error instanceof Error ? error.message : "代理请求失败，请稍后重试";
        const issue: CompatibilityIssue = {
          kind: "transport_failed",
          message,
          url: context?.client?.url.href || "",
          source: "transport",
        };
        onError(formatCompatibilityMessage(issue), issue);
      });
    }
  })();
}

function friendlyAlertMessage(message: unknown): string {
  const text = typeof message === "string" ? message : "";
  if (/recaptcha/i.test(text)) {
    return formatCompatibilityMessage({
      kind: "captcha", message: "Google/reCAPTCHA 验证无法在代理内完成，建议改用 DuckDuckGo Lite",
      url: "", source: "dom",
    });
  }
  if (/captcha|verify|challenge|robot|automated|unusual.*traffic/i.test(text)) {
    return formatCompatibilityMessage({
      kind: "captcha", message: "目标站点正在进行人机验证，代理内可能无法通过，可尝试直接打开",
      url: "", source: "dom",
    });
  }
  if (/security|blocked|denied|forbidden|firewall|waf/i.test(text)) {
    return formatCompatibilityMessage({
      kind: "bot_protection", message: "目标站点正在阻止代理访问，可能被安全策略或WAF拦截",
      url: "", source: "dom",
    });
  }
  return text || "页面弹出了无法在代理内处理的提示";
}

function createAlertGuardPlugin(
  ManagedPlugin: ScramjetControllerRuntime["ManagedPlugin"],
  onError: (message: string) => void
): ControllerExports.ManagedPlugin {
  return new (class AlertGuardPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-alert-guard", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const nativeAlert = context.window.alert.bind(context.window);
        context.window.alert = (message?: unknown) => {
          const currentUrl = context.client.url.href;
          // Google 风控页会反复 alert，转成应用状态，避免打断用户操作。
          if (isLimitedCompatibilityUrl(currentUrl) || /recaptcha/i.test(String(message))) {
            onError(friendlyAlertMessage(message));
            return;
          }

          nativeAlert(String(message ?? ""));
        };
      });
    }
  })();
}

function hasVisibleSurface(document: Document, text: string): boolean {
  if (text.length >= 12) return true;

  return Boolean(
    document.querySelector(
      "a,button,input,textarea,select,img,svg,canvas,video,main,article"
    )
  );
}

function detectCompatibilityWarning(
  document: Document,
  currentUrl: string
): string | null {
  const text = (document.body?.innerText || document.body?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
  const lowerText = text.toLowerCase();

  if (
    document.querySelector('[data-testid="anomaly-modal"], #challenge-form') ||
    lowerText.includes("unfortunately, bots use duckduckgo too") ||
    lowerText.includes("please complete the following challenge")
  ) {
    return "DuckDuckGo 正在要求人机验证，代理内可能无法继续搜索，可稍后重试或直接打开";
  }

  // hCaptcha 验证检测
  if (
    document.querySelector('.h-captcha, iframe[src*="hcaptcha.com"], iframe[src*="hcaptcha"]') ||
    lowerText.includes("hcaptcha") ||
    lowerText.includes("verify you are a human")
  ) {
    return "目标站点正在使用 hCaptcha 人机验证，代理内可能无法完成挑战，可尝试直接打开";
  }

  // PerimeterX / HUMAN Security bot 检测
  if (
    lowerText.includes("press & hold to confirm") ||
    document.querySelector('script[src*="/px.js"], script[src*="perimeterx"]')
  ) {
    return "目标站点正在进行自动化访问检测，代理内可能被拦截";
  }

  // Akamai Bot Manager 页面级检测
  if (
    document.querySelector('script[src*="/akamai/"]') ||
    lowerText.includes("akamai") && (lowerText.includes("bot") || lowerText.includes("challenge"))
  ) {
    return "目标站点正在使用 Akamai 防护进行机器人检测，代理内可能受限";
  }

  // DataDome 页面级检测
  if (
    document.querySelector('script[src*="datadome"]') ||
    document.querySelector('iframe[src*="datadome"]')
  ) {
    return "目标站点正在使用 DataDome 反机器人防护，代理内可能被检测";
  }

  // Cloudflare Turnstile (非 reCAPTCHA 的替代验证)
  if (
    document.querySelector('.cf-turnstile, script[src*="turnstile"]') ||
    lowerText.includes("turnstile")
  ) {
    return "目标站点正在使用 Cloudflare Turnstile 验证，代理内可能无法完成";
  }

  // 通用 JavaScript Challenge 检测
  if (
    lowerText.includes("are you a robot") ||
    lowerText.includes("confirm you are human") ||
    lowerText.includes("unusual traffic") ||
    lowerText.includes("captcha")
  ) {
    return "目标站点正在进行人机验证，代理内可能无法通过，可尝试直接打开";
  }

  if (isDuckDuckGoLiteSearchUrl(currentUrl)) {
    const queryInput = document.querySelector<HTMLInputElement>('input[name="q"]');
    const isLiteHomeShell =
      document.title.toLowerCase().includes("duckduckgo") &&
      lowerText === "duckduckgo" &&
      queryInput &&
      !queryInput.value.trim();

    if (isLiteHomeShell) {
      // DuckDuckGo Lite 搜索使用 POST/风控挑战时，代理里可能会静默退回首页。
      return "DuckDuckGo Lite 没有返回搜索结果，可能被目标站点风控或要求验证，可稍后重试或直接打开";
    }
  }

  if (
    lowerText.includes("checking your browser") ||
    lowerText.includes("just a moment") ||
    lowerText.includes("cloudflare")
  ) {
    return "目标站点正在进行浏览器验证，代理内可能无法通过，可尝试直接打开";
  }

  if (
    lowerText.includes("enable javascript") ||
    lowerText.includes("requires javascript")
  ) {
    return "目标站点要求完整 JavaScript 环境，代理内可能显示不完整";
  }

  if (document.readyState === "complete" && !hasVisibleSurface(document, text)) {
    return "页面已加载但内容为空，可能被目标站点脚本、CSP 或 iframe 限制阻止";
  }

  return null;
}

function createCompatibilityHealthPlugin(
  ManagedPlugin: ScramjetControllerRuntime["ManagedPlugin"],
  onWarning: (message: string, issue?: CompatibilityIssue) => void
): ControllerExports.ManagedPlugin {
  return new (class CompatibilityHealthPlugin extends ManagedPlugin {
    private lastWarning = "";

    constructor() {
      super("neuvillette-compatibility-health", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const inspect = () => {
          const warning = detectCompatibilityWarning(
            context.window.document,
            context.client.url.href
          );
          if (!warning || warning === this.lastWarning) return;

          this.lastWarning = warning;
          const issue: CompatibilityIssue = {
            kind: warning.startsWith("页面已加载但内容为空")
              ? "render_failed"
              : "bot_protection",
            message: warning,
            url: context.client.url.href,
            source: "dom",
          };
          onWarning(formatCompatibilityMessage(issue), issue);
        };

        // 页面自身脚本、反自动化页和 CSP 失败通常不会触发请求错误，只能在加载后观察 DOM。
        context.window.addEventListener(
          "load",
          () => context.window.setTimeout(inspect, 800),
          { once: true }
        );
        context.window.setTimeout(inspect, 6_000);
        context.window.setTimeout(inspect, 12_000);
      });
    }
  })();
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function registerServiceWorker(): Promise<ServiceWorker> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("当前浏览器不支持 Service Worker");
  }

  const registration = await navigator.serviceWorker.register("/sw.js", {
    scope: "/"
  });
  await registration.update().catch(() => undefined);

  const pendingWorker = registration.installing || registration.waiting;
  if (pendingWorker) {
    await Promise.race([
      new Promise<void>((resolve) => {
        pendingWorker.addEventListener(
          "statechange",
          () => {
            if (pendingWorker.state === "activated") resolve();
          },
          { once: false }
        );
      }),
      new Promise<void>((resolve) => window.setTimeout(resolve, 5_000))
    ]);
  }

  await navigator.serviceWorker.ready;

  // 迁移 Scramjet 版本时，同一个 /sw.js URL 可能已有旧 controller；优先等新注册接管。
  if (
    registration.active &&
    navigator.serviceWorker.controller !== registration.active
  ) {
    await Promise.race([
      new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(),
          {
            once: true
          }
        );
      }),
      new Promise<void>((resolve) => window.setTimeout(resolve, 5_000))
    ]);
  }

  const serviceWorker =
    registration.active ||
    navigator.serviceWorker.controller ||
    registration.waiting ||
    registration.installing;

  if (!serviceWorker) {
    throw new Error("Service Worker 尚未就绪");
  }

  return serviceWorker;
}

function scramjetConfig(runtime: ScramjetRuntime): Partial<ScramjetConfig> {
  // 默认标志：对所有站点启用完整重写
  const defaultFlags = {
    ...runtime.defaultConfig.flags,
    syncxhr: true,
    captureErrors: true,
    cleanErrors: false,
    sourcemaps: true,
    allowInvalidJs: true,
    allowFailedIntercepts: true,
    encapsulateWorkers: true,
    destructureRewrites: true,
    rewriterLogs:
      import.meta.env.DEV &&
      new URLSearchParams(window.location.search).has("debugScramjet")
  };

  // CDN / 静态资源站点：减少不必要的重写，提高性能
  const cdnFlags = {
    ...defaultFlags,
    // CDN 内容通常不需要 Worker 封装和复杂的重写策略
    encapsulateWorkers: false,
    destructureRewrites: false
  };

  // 从 siteProfiles 构建 siteFlags
  const profileSiteFlags: Record<string, Partial<ScramjetRuntime["defaultConfig"]["flags"]>> = {};
  for (const profile of SITE_PROFILES) {
    if (profile.scramjetFlags) {
      profileSiteFlags[profile.hostPattern.source] = profile.scramjetFlags;
    }
  }

  return {
    flags: defaultFlags,
    siteFlags: {
      [googleSitePattern]: defaultFlags,
      [microsoftSitePattern]: defaultFlags,
      [metaSitePattern]: defaultFlags,
      [socialLargePattern]: defaultFlags,
      [cdnStaticPattern]: cdnFlags,
      // profile siteFlags 放在后面以覆盖默认分组（优先级更高）
      ...profileSiteFlags,
    }
  };
}

function controllerConfig(): Partial<ControllerConfig> {
  return {
    prefix: proxyPrefix,
    scramjetPath: "/scram/scramjet.js",
    injectPath: "/controller/controller.inject.js",
    wasmPath: "/scram/scramjet.wasm",
    virtualWasmPath: "scramjet.wasm.js",
    codec: {
      encode: (url: string) => encodeURIComponent(url),
      decode: (url: string) => decodeURIComponent(url)
    }
  };
}

function logScramjetDiagnostics(
  runtime: ScramjetRuntime,
  config: Partial<ScramjetConfig>
): void {
  if (!import.meta.env.DEV) return;

  console.info("[Neuvillette] Scramjet runtime ready", {
    version: runtime.versionInfo.version,
    build: runtime.versionInfo.build,
    flags: config.flags,
    siteFlags: Object.keys(config.siteFlags || {})
  });
}

export async function createScramjetFrame(
  container: HTMLElement,
  onUrlChange: (url: string) => void,
  onStage?: (stage: string) => void,
  onError?: (message: string, issue?: CompatibilityIssue) => void,
  onNavigate?: ShellNavigateHandler,
  advancedCompatibility: AdvancedCompatibilityPreferences =
    DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES
): Promise<NeuvilletteScramjetFrame> {
  const compatibility =
    normalizeAdvancedCompatibilityPreferences(advancedCompatibility);

  onStage?.("注册 Service Worker");
  const serviceWorker = await registerServiceWorker();

  onStage?.("加载 Scramjet runtime");
  const runtime = await loadScramjetRuntime();

  onStage?.("连接代理传输层");
  const transport = await withTimeout(
    createAuthenticatedTransport(
      (issue) => onError?.(formatCompatibilityMessage(issue), issue),
      compatibility
    ),
    bareTransportTimeoutMs,
    "代理传输层初始化超时，请刷新后重试"
  );

  onStage?.("初始化 Scramjet alpha");
  const config = scramjetConfig(runtime.scramjet);
  const controller = new runtime.controller.Controller({
    serviceworker: serviceWorker,
    transport,
    config: controllerConfig(),
    scramjetConfig: config
  });

  await controller.wait();
  logScramjetDiagnostics(runtime.scramjet, config);

  onStage?.("创建浏览器视图");
  const element = document.createElement("iframe");
  element.title = "Neuvillette proxy viewport";
  element.className = "proxy-frame";
  element.referrerPolicy = "no-referrer";
  const sitePatchRules = compatibility.sitePatches ? getAllSitePatches() : [];

  const frame = controller.createFrame(element, {
    plugins: [
      createDomSanitizerPlugin(
        runtime.controller.ManagedPlugin,
        createShellMessageHandler(onUrlChange, onNavigate),
        {
          popupNavigationGuard: compatibility.popupNavigationGuard,
          serviceWorkerMode: compatibility.serviceWorkerMode,
        }
      ),
      ...(compatibility.dynamicContent
        ? [createDynamicContentPlugin(runtime.controller.ManagedPlugin)]
        : []),
      ...(compatibility.fingerprintGuard
        ? [createFingerprintGuardPlugin(runtime.controller.ManagedPlugin)]
        : []),
      ...(compatibility.blockWebRtc
        ? [createWebRTCGuardPlugin(runtime.controller.ManagedPlugin)]
        : []),
      createScriptInjectorPlugin(
        runtime.controller.ManagedPlugin,
        sitePatchRules,
        onNavigate,
        (issue) => {
          const compatIssue: CompatibilityIssue = {
            kind: (issue.kind as CompatibilityIssue["kind"]) || "unknown",
            message: issue.message,
            url: issue.url || "",
            source: "dom",
          };
          onError?.(formatCompatibilityMessage(compatIssue), compatIssue);
        }
      ),
      createStorageSyncPlugin(runtime.controller.ManagedPlugin),
      createUrlWatcherPlugin(runtime.controller.ManagedPlugin, onUrlChange),
      ...(compatibility.compatibilityHealth
        ? [
            createAlertGuardPlugin(runtime.controller.ManagedPlugin, (message) =>
              onError?.(message)
            ),
            createCompatibilityHealthPlugin(
              runtime.controller.ManagedPlugin,
              (message, issue) => onError?.(message, issue)
            ),
          ]
        : []),
      createRequestErrorPlugin(runtime.controller.ManagedPlugin, (message, issue) =>
        onError?.(message, issue)
      )
    ]
  });

  container.replaceChildren(frame.element);

  return {
    frame: frame.element,
    go: (url) => frame.go(String(url)),
    back: () => frame.back(),
    forward: () => frame.forward(),
    reload: () => frame.reload()
  };
}
