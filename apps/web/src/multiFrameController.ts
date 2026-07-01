/**
 * multiFrameController — Scramjet Controller 单例启动。
 *
 * 从 scramjet.ts 提取，使多个标签页共享同一个 Controller 实例（共享 transport、
 * cookie jar、ServiceWorker 通道），各自通过 controller.createFrame() 创建独立
 * 的浏览上下文。
 */
import type * as ScramjetExports from "@mercuryworkshop/scramjet";
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type {
  Config as ControllerConfig,
} from "@mercuryworkshop/scramjet-controller";
import { formatCompatibilityMessage, type CompatibilityIssue } from "./compatibility";
import {
  createAuthenticatedTransport,
} from "./scramjetTransport";
import {
  DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
  normalizeAdvancedCompatibilityPreferences,
  type AdvancedCompatibilityPreferences,
} from "./uiPreferences";
import {
  clearSafariControllerRecoveryAttempt,
  describeServiceWorkerRegistration,
  hasSafariControllerRecoveryAttempted,
  initializationErrorMessage,
  isSafariLikeBrowser,
  markSafariControllerRecoveryAttempt,
  shouldAttemptSafariControllerRecovery,
} from "./serviceWorkerStartup";

export type ScramjetRuntime = Pick<
  typeof ScramjetExports,
  "defaultConfig" | "versionInfo"
>;
export type ScramjetControllerRuntime = Pick<
  typeof ControllerExports,
  "Controller" | "ManagedPlugin"
>;

declare global {
  interface Window {
    $scramjet?: ScramjetRuntime;
    $scramjetController?: ScramjetControllerRuntime;
  }
}

const proxyPrefix = "/proxy/";
/** 弱网下放宽至 15s，允许更多 TCP 重传和路由收敛时间。 */
const bareTransportTimeoutMs = 15_000;
const runtimeScriptTimeoutMs = 8_000;
const serviceWorkerActivationTimeoutMs = 5_000;
const serviceWorkerControllerTimeoutMs = 5_000;
const controllerWaitTimeoutMs = 10_000;

const loadedRuntimeScripts = new Map<string, Promise<void>>();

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

function registrationSnapshot(registration: ServiceWorkerRegistration) {
  return {
    active: Boolean(registration.active),
    waiting: Boolean(registration.waiting),
    installing: Boolean(registration.installing),
    controller: Boolean(navigator.serviceWorker.controller),
  };
}

async function waitForPendingWorker(
  registration: ServiceWorkerRegistration,
  onStage?: (stage: string) => void
): Promise<void> {
  const pendingWorker = registration.installing || registration.waiting;
  if (!pendingWorker) return;

  onStage?.(`等待 Service Worker ${pendingWorker.state || "安装"}`);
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
    new Promise<void>((resolve) =>
      window.setTimeout(resolve, serviceWorkerActivationTimeoutMs)
    ),
  ]);
}

async function waitForControllerClaim(
  registration: ServiceWorkerRegistration,
  onStage?: (stage: string) => void
): Promise<boolean> {
  if (navigator.serviceWorker.controller) return true;
  if (!registration.active) return false;

  onStage?.("等待 Service Worker 接管页面");
  await Promise.race([
    new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => resolve(),
        { once: true }
      );
    }),
    new Promise<void>((resolve) =>
      window.setTimeout(resolve, serviceWorkerControllerTimeoutMs)
    ),
  ]);

  return Boolean(navigator.serviceWorker.controller);
}

function maybeReloadForSafariControllerClaim(
  registration: ServiceWorkerRegistration,
  onStage?: (stage: string) => void
): boolean {
  const snapshot = registrationSnapshot(registration);
  const alreadyAttempted = hasSafariControllerRecoveryAttempted();

  if (
    !shouldAttemptSafariControllerRecovery({
      userAgent: navigator.userAgent,
      hasActiveWorker: snapshot.active,
      hasController: snapshot.controller,
      alreadyAttempted,
    })
  ) {
    return false;
  }

  if (!markSafariControllerRecoveryAttempt()) {
    throw new Error(
      "Safari 已激活 Service Worker，但当前隐私/存储设置阻止记录恢复状态；请退出无痕模式或允许网站数据后重试。"
    );
  }

  onStage?.("Safari 正在接管 Service Worker");
  window.location.reload();
  return true;
}

async function registerServiceWorker(
  onStage?: (stage: string) => void
): Promise<ServiceWorker> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("当前浏览器不支持 Service Worker，代理无法初始化。");
  }

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/"
    });
    await registration.update().catch(() => undefined);

    await waitForPendingWorker(registration, onStage);

    onStage?.("确认 Service Worker ready");
    await navigator.serviceWorker.ready;

    const controllerClaimed = await waitForControllerClaim(registration, onStage);

    const serviceWorker =
      registration.active ||
      navigator.serviceWorker.controller ||
      registration.waiting ||
      registration.installing;

    if (!serviceWorker) {
      const state = describeServiceWorkerRegistration(
        registrationSnapshot(registration)
      );
      throw new Error(`Service Worker 激活超时（${state}）。`);
    }

    if (!controllerClaimed) {
      if (maybeReloadForSafariControllerClaim(registration, onStage)) {
        throw new Error(
          "Safari 首次接管代理 Service Worker，已自动刷新一次。"
        );
      }

      const state = describeServiceWorkerRegistration(
        registrationSnapshot(registration)
      );
      if (isSafariLikeBrowser(navigator.userAgent)) {
        throw new Error(
          `Service Worker 已激活但 Safari 尚未接管当前页面（${state}）。请关闭无痕模式，或清除本站网站数据后重试。`
        );
      }
    }

    clearSafariControllerRecoveryAttempt();
    return serviceWorker;
  } catch (err) {
    console.warn("[Neuvillette] Service Worker 注册失败:", err);
    throw new Error(
      initializationErrorMessage("Service Worker 注册失败，请刷新后重试。", err)
    );
  }
}

export type SharedController = {
  controller: InstanceType<ScramjetControllerRuntime["Controller"]>;
  runtime: ScramjetControllerRuntime;
  scramjetRuntime: ScramjetRuntime;
  serviceWorker: ServiceWorker;
};

type ControllerBootstrapState =
  | { status: "idle" }
  | { status: "loading"; promise: Promise<SharedController> }
  | { status: "ready"; shared: SharedController };

let bootstrapState: ControllerBootstrapState = { status: "idle" };

/**
 * 同步获取已初始化的 Controller 单例。
 * 必须在 getOrCreateController() 完成后调用；否则抛出错误。
 */
export function getSharedController(): SharedController {
  if (bootstrapState.status !== "ready") {
    throw new Error(
      "Controller not yet initialized. Call getOrCreateController() first."
    );
  }
  return bootstrapState.shared;
}

export function controllerConfig(): Partial<ControllerConfig> {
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

export function scramjetConfig(
  runtime: ScramjetRuntime,
  siteFlagGroups: {
    google: string;
    microsoft: string;
    meta: string;
    socialLarge: string;
    cdnStatic: string;
  },
  profileSiteFlags: Record<
    string,
    Partial<ScramjetRuntime["defaultConfig"]["flags"]>
  >
): Partial<ScramjetExports.ScramjetConfig> {
  const debugScramjet =
    typeof window !== "undefined" &&
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).has("debugScramjet");

  const defaultFlags: Record<string, unknown> = {
    ...runtime.defaultConfig.flags,
    syncxhr: true,
    captureErrors: true,
    cleanErrors: false,
    sourcemaps: true,
    allowInvalidJs: true,
    allowFailedIntercepts: true,
    encapsulateWorkers: true,
    destructureRewrites: true,
    rewriterLogs: debugScramjet
  };

  const cdnFlags: Record<string, unknown> = {
    ...defaultFlags,
    encapsulateWorkers: false,
    destructureRewrites: false
  };

  return {
    flags: defaultFlags as ScramjetExports.ScramjetConfig["flags"],
    siteFlags: {
      [siteFlagGroups.google]: defaultFlags,
      [siteFlagGroups.microsoft]: defaultFlags,
      [siteFlagGroups.meta]: defaultFlags,
      [siteFlagGroups.socialLarge]: defaultFlags,
      [siteFlagGroups.cdnStatic]: cdnFlags,
      ...profileSiteFlags,
    } as ScramjetExports.ScramjetConfig["siteFlags"]
  };
}

/**
 * 获取或创建共享的 Scramjet Controller 单例。
 *
 * 首次调用时依次注册 ServiceWorker、加载 Scramjet runtime、创建认证传输层
 * 和 Controller 实例；后续调用返回缓存结果。
 */
export async function getOrCreateController(
  onStage?: (stage: string) => void,
  onError?: (message: string, issue?: CompatibilityIssue) => void,
  advancedCompatibility: AdvancedCompatibilityPreferences = DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES
): Promise<SharedController> {
  if (bootstrapState.status === "ready") return bootstrapState.shared;
  if (bootstrapState.status === "loading") return bootstrapState.promise;

  const compatibility = normalizeAdvancedCompatibilityPreferences(
    advancedCompatibility
  );

  const promise = (async () => {
    onStage?.("注册 Service Worker");
    const serviceWorker = await registerServiceWorker(onStage);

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

    // 站点兼容性分组 —— 从 scramjet.ts 原样提取
    const googleSitePattern =
      "(^|\\.)((youtube|google|gstatic|googleapis|googleusercontent|googletagmanager|googletag-services|google-analytics)\\.com|recaptcha\\.net|g\\.co|youtu\\.be)$";
    const microsoftSitePattern =
      "(^|\\.)((microsoft|office|office365|live|bing|msn|outlook|azure|github|linkedin|sharepoint|onedrive|skype|xbox)\\.com|github\\.io|githubassets\\.com)$";
    const metaSitePattern =
      "(^|\\.)((facebook|fbcdn|instagram|meta|whatsapp|threads|messenger|oculus)\\.(com|net)|fb\\.com|fb\\.me)$";
    const socialLargePattern =
      "(^|\\.)((twitter|x\\.com|twimg|reddit|redditmedia|redd\\.it|discord|discordapp|discordcdn|tiktok|pinterest|pinimg|snapchat|telegram|t\\.me)\\.(com|net|org)|twitch\\.tv)$";
    const cdnStaticPattern =
      "(^|\\.)((cloudflare|akamai|akamaiedge|akamaihd|fastly|cloudfront|cdn77|cdnjs|jsdelivr|unpkg)\\.(com|net|org))$";

    // 延迟导入 siteProfiles 以避免循环依赖
    const { SITE_PROFILES } = await import("./siteProfiles");
    const profileSiteFlags: Record<
      string,
      Partial<ScramjetRuntime["defaultConfig"]["flags"]>
    > = {};
    for (const profile of SITE_PROFILES) {
      if (profile.scramjetFlags) {
        profileSiteFlags[profile.hostPattern.source] = profile.scramjetFlags;
      }
    }

    const config = scramjetConfig(
      runtime.scramjet,
      {
        google: googleSitePattern,
        microsoft: microsoftSitePattern,
        meta: metaSitePattern,
        socialLarge: socialLargePattern,
        cdnStatic: cdnStaticPattern
      },
      profileSiteFlags
    );

    const controller = new runtime.controller.Controller({
      serviceworker: serviceWorker,
      transport,
      config: controllerConfig(),
      scramjetConfig: config
    });

    onStage?.("等待 Scramjet Controller 就绪");
    await withTimeout(
      Promise.resolve(controller.wait()),
      controllerWaitTimeoutMs,
      "Scramjet Controller 初始化超时，请刷新页面重试。"
    );

    if (import.meta.env.DEV) {
      console.info("[Neuvillette] Scramjet runtime ready", {
        version: runtime.scramjet.versionInfo.version,
        build: runtime.scramjet.versionInfo.build,
        siteFlags: Object.keys(config.siteFlags || {})
      });
    }

    const shared: SharedController = {
      controller,
      runtime: runtime.controller,
      scramjetRuntime: runtime.scramjet,
      serviceWorker,
    };

    bootstrapState = { status: "ready", shared };
    return shared;
  })();

  bootstrapState = { status: "loading", promise };
  return promise;
}
