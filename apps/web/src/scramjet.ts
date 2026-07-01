import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";
import { formatCompatibilityMessage, type CompatibilityIssue } from "./compatibility";
import {
  getOrCreateController,
  type SharedController,
  type ScramjetControllerRuntime,
} from "./multiFrameController";
import { createDomSanitizerPlugin } from "./plugins/domSanitizer";
import { createDynamicContentPlugin } from "./plugins/dynamicContent";
import { createEnvironmentNormalizerPlugin } from "./plugins/environmentNormalizer";
import { createChromeApiStubsPlugin } from "./plugins/chromeApiStubs";
import { createFingerprintGuardPlugin } from "./plugins/fingerprintGuard";
import { createScriptInjectorPlugin } from "./plugins/scriptInjector";
import { getAllSitePatches } from "./plugins/sitePatches";
import { createStorageSyncPlugin } from "./plugins/storageSync";
import { createWebRTCGuardPlugin } from "./plugins/webrtcGuard";
import { createFindInPagePlugin } from "./plugins/findInPagePlugin";
import { createFaviconPlugin } from "./plugins/faviconPlugin";
import { createAudioDetectionPlugin } from "./plugins/audioDetectionPlugin";
import { createReducedMotionPlugin } from "./plugins/reducedMotionPlugin";
import {
  isDuckDuckGoLiteSearchUrl,
  isLimitedCompatibilityUrl,
} from "./proxyUi";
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

type ShellNavigateHandler = (url: string) => void;

// ─── Plugin factories ───────────────────────────────────────────────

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

        // ── 页面标题监听：MutationObserver + 轮询兜底 ──────────────
        let lastTitle = context.window.document.title;
        const postTitle = (title: string) => {
          try {
            // Scramjet 会代理 window.parent；个别页面生命周期里 postMessage 可能短暂不可用。
            context.window.parent?.postMessage(
              { type: "neuvillette:titlechange", title },
              "*"
            );
          } catch {
            // 标题同步是增强能力，失败时不能影响页面自身脚本继续运行。
          }
        };
        const reportTitle = () => {
          const current = context.window.document.title;
          if (current && current !== lastTitle) {
            lastTitle = current;
            postTitle(current);
          }
        };

        // 初始上报
        if (lastTitle) {
          postTitle(lastTitle);
        }

        // MutationObserver 监听 <title> 元素变更
        const titleEl = context.window.document.querySelector("title");
        if (titleEl) {
          const titleObserver = new context.window.MutationObserver(reportTitle);
          titleObserver.observe(titleEl, {
            childList: true,
            characterData: true,
            subtree: true,
          });
        }

        // 定时轮询兜底：SPA 动态创建 title 元素或异步赋值
        const titleInterval = context.window.setInterval(reportTitle, 2000);

        // 页面卸载时清理
        context.window.addEventListener("beforeunload", () => {
          context.window.clearInterval(titleInterval);
        }, { once: true });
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
      kind: "captcha", message: "目标站点正在进行人机验证，代理内无法保证完成验证，请直接打开目标站点",
      url: "", source: "dom",
    });
  }
  if (/security|blocked|denied|forbidden|firewall|waf/i.test(text)) {
    return formatCompatibilityMessage({
      kind: "bot_protection", message: "目标站点正在阻止代理访问，代理内无法保证继续访问，请直接打开目标站点",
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
    return "DuckDuckGo 正在要求人机验证，代理内无法保证继续搜索，请直接打开目标站点或稍后再试";
  }

  if (
    document.querySelector('.h-captcha, iframe[src*="hcaptcha.com"], iframe[src*="hcaptcha"]') ||
    lowerText.includes("hcaptcha") ||
    lowerText.includes("verify you are a human")
  ) {
    return "目标站点正在使用 hCaptcha 人机验证，代理内无法保证完成验证，请直接打开目标站点";
  }

  if (
    lowerText.includes("press & hold to confirm") ||
    document.querySelector('script[src*="/px.js"], script[src*="perimeterx"]')
  ) {
    return "目标站点正在进行访问验证或访问控制，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    document.querySelector('script[src*="/akamai/"]') ||
    lowerText.includes("akamai") && (lowerText.includes("bot") || lowerText.includes("challenge"))
  ) {
    return "目标站点正在使用 Akamai 防护进行访问控制，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    document.querySelector('script[src*="datadome"]') ||
    document.querySelector('iframe[src*="datadome"]')
  ) {
    return "目标站点正在使用 DataDome 访问控制，代理内无法保证完成验证，请直接打开目标站点";
  }

  if (
    document.querySelector('.cf-turnstile, script[src*="turnstile"]') ||
    lowerText.includes("turnstile")
  ) {
    return "目标站点正在使用 Cloudflare Turnstile 验证，代理内无法保证完成验证，请直接打开目标站点";
  }

  if (
    lowerText.includes("are you a robot") ||
    lowerText.includes("confirm you are human") ||
    lowerText.includes("unusual traffic") ||
    lowerText.includes("captcha")
  ) {
    return "目标站点正在进行人机验证，代理内无法保证完成验证，请直接打开目标站点";
  }

  if (isDuckDuckGoLiteSearchUrl(currentUrl)) {
    const queryInput = document.querySelector<HTMLInputElement>('input[name="q"]');
    const isLiteHomeShell =
      document.title.toLowerCase().includes("duckduckgo") &&
      lowerText === "duckduckgo" &&
      queryInput &&
      !queryInput.value.trim();

    if (isLiteHomeShell) {
      return "DuckDuckGo Lite 没有返回搜索结果，可能被目标站点风控或要求验证，请直接打开目标站点或稍后再试";
    }
  }

  if (
    lowerText.includes("checking your browser") ||
    lowerText.includes("just a moment") ||
    lowerText.includes("cloudflare")
  ) {
    return "目标站点正在进行浏览器验证，代理内无法保证完成验证，请直接打开目标站点";
  }

  if (
    lowerText.includes("enable javascript") ||
    lowerText.includes("requires javascript")
  ) {
    return "目标站点要求完整 JavaScript 环境，代理内可能显示不完整";
  }

  if (
    lowerText.includes("sucuri") && lowerText.includes("blocked") ||
    lowerText.includes("website firewall") ||
    document.querySelector('script[src*="sucuri"]')
  ) {
    return "目标站点正在使用 Sucuri WAF 安全防护，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    lowerText.includes("request blocked") && (lowerText.includes("aws") || lowerText.includes("cloudfront")) ||
    lowerText.includes("generated by cloudfront") ||
    document.querySelector('img[src*="cloudfront"][alt*="blocked"]')
  ) {
    return "目标站点正在使用 AWS CloudFront WAF 防护，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    lowerText.includes("incapsula") || lowerText.includes("imperva") ||
    document.querySelector('iframe[src*="incapsula"]') ||
    lowerText.includes("visit our website") && lowerText.includes("security check")
  ) {
    return "目标站点正在使用 Imperva/Incapsula 安全防护，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    lowerText.includes("blocked by site") && lowerText.includes("site lock") ||
    lowerText.includes("sitelock") || lowerText.includes("sitelock") && lowerText.includes("truecha")
  ) {
    return "目标站点正在使用 Sitelock 网站安全防护，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    /stackpath|stack.*path/i.test(lowerText) && lowerText.includes("blocked") ||
    lowerText.includes("stackpath") && lowerText.includes("security")
  ) {
    return "目标站点正在使用 StackPath WAF 安全防护，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    lowerText.includes("barracuda") && (lowerText.includes("block") || lowerText.includes("denied"))
  ) {
    return "目标站点正在使用 Barracuda WAF 安全防护，代理内无法保证继续访问，请直接打开目标站点";
  }

  if (
    lowerText.includes("mod_security") || lowerText.includes("modsecurity") ||
    lowerText.includes("web application firewall") && lowerText.includes("blocked")
  ) {
    return "目标站点正在使用 ModSecurity WAF 防护，代理内无法保证继续访问，请直接打开目标站点";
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

// ─── Frame creation ─────────────────────────────────────────────────

/**
 * 在已共享的 Controller 上创建新的标签页浏览上下文。
 * 只负责 DOM iframe 创建 + controller.createFrame() + 插件绑定，
 * 不执行 SW 注册、runtime 加载、transport 初始化等全局一次性启动流程。
 */
export function createFrameForTab(
  container: HTMLElement,
  shared: SharedController,
  onUrlChange: (url: string) => void,
  onError?: (message: string, issue?: CompatibilityIssue) => void,
  onNavigate?: ShellNavigateHandler,
  advancedCompatibility: AdvancedCompatibilityPreferences = DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES
): NeuvilletteScramjetFrame {
  const compatibility =
    normalizeAdvancedCompatibilityPreferences(advancedCompatibility);

  const element = document.createElement("iframe");
  element.title = "Neuvillette proxy viewport";
  element.className = "proxy-frame";
  element.referrerPolicy = "no-referrer";
  // 允许代理页面使用全屏（YouTube 移动端播放器必需）、自动播放和加密媒体
  element.setAttribute("allowfullscreen", "");
  element.setAttribute(
    "allow",
    "fullscreen; autoplay; encrypted-media; picture-in-picture; web-share"
  );
  const sitePatchRules = compatibility.sitePatches ? getAllSitePatches() : [];

  const frame = shared.controller.createFrame(element, {
    plugins: [
      createDomSanitizerPlugin(
        shared.runtime.ManagedPlugin,
        createShellMessageHandler(onUrlChange, onNavigate),
        {
          popupNavigationGuard: compatibility.popupNavigationGuard,
          serviceWorkerMode: compatibility.serviceWorkerMode,
        }
      ),
      ...(compatibility.dynamicContent
        ? [createDynamicContentPlugin(shared.runtime.ManagedPlugin)]
        : []),
      ...(compatibility.fingerprintGuard
        ? [createFingerprintGuardPlugin(shared.runtime.ManagedPlugin)]
        : []),
      createEnvironmentNormalizerPlugin(
        shared.runtime.ManagedPlugin,
        compatibility.userAgentMode
      ),
      createReducedMotionPlugin(shared.runtime.ManagedPlugin),
      createChromeApiStubsPlugin(shared.runtime.ManagedPlugin),
      ...(compatibility.blockWebRtc
        ? [createWebRTCGuardPlugin(shared.runtime.ManagedPlugin)]
        : []),
      createScriptInjectorPlugin(
        shared.runtime.ManagedPlugin,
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
      createStorageSyncPlugin(shared.runtime.ManagedPlugin),
      createUrlWatcherPlugin(shared.runtime.ManagedPlugin, onUrlChange),
      ...(compatibility.compatibilityHealth
        ? [
            createAlertGuardPlugin(shared.runtime.ManagedPlugin, (message) =>
              onError?.(message)
            ),
            createCompatibilityHealthPlugin(
              shared.runtime.ManagedPlugin,
              (message, issue) => onError?.(message, issue)
            ),
          ]
        : []),
      createRequestErrorPlugin(shared.runtime.ManagedPlugin, (message, issue) =>
        onError?.(message, issue)
      ),
      createFindInPagePlugin(shared.runtime.ManagedPlugin),
      createFaviconPlugin(shared.runtime.ManagedPlugin),
      createAudioDetectionPlugin(shared.runtime.ManagedPlugin),
    ]
  });

  // 附加到容器（追加而非替换，以支持多标签）
  container.append(frame.element);

  return {
    frame: frame.element,
    go: (url) => frame.go(String(url)),
    back: () => frame.back(),
    forward: () => frame.forward(),
    reload: () => frame.reload()
  };
}

/**
 * 一次性创建 Controller 并创建首个 iframe。
 * 保留此函数以维持向后兼容；多标签场景应使用 ensureController + createFrameForTab。
 */
export async function createScramjetFrame(
  container: HTMLElement,
  onUrlChange: (url: string) => void,
  onStage?: (stage: string) => void,
  onError?: (message: string, issue?: CompatibilityIssue) => void,
  onNavigate?: ShellNavigateHandler,
  advancedCompatibility: AdvancedCompatibilityPreferences =
    DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES
): Promise<NeuvilletteScramjetFrame> {
  const shared = await getOrCreateController(
    onStage,
    onError,
    advancedCompatibility
  );

  onStage?.("创建浏览器视图");

  // 单帧场景：清空容器后再追加（保持原有 replaceChildren 行为）
  container.replaceChildren();
  return createFrameForTab(
    container,
    shared,
    onUrlChange,
    onError,
    onNavigate,
    advancedCompatibility
  );
}
