/**
 * ScriptInjectorPlugin — 按域名向代理页面注入脚本的通用框架。
 *
 * 使用场景：
 *   - 为特定目标站点注入 polyfill（如 fetch 拦截、WebSocket 补丁）
 *   - 注入兼容性脚本修复已知的代理兼容问题
 *   - 注入监控/调试脚本（开发模式）
 *
 * InjectionRule 定义注入规则：
 *   - hostPattern: 主机名匹配正则或通配符字符串
 *   - script: 要注入的内联脚本代码
 *   - position: "head"（<head> 末尾）或 "body"（<body> 末尾），默认 "head"
 *   - timing: "immediate"（立即注入）或 "domReady"（DOMContentLoaded 后），默认 "immediate"
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";
import { decodeProxyPathTarget } from "../proxyUi";

export type InjectionRule = {
  /** 主机名匹配正则表达式（测试 location.hostname） */
  hostPattern: RegExp;
  /** 要注入的内联 JavaScript 代码 */
  script: string;
  /** 注入位置：head 末尾或 body 末尾 */
  position?: "head" | "body";
  /** 注入时机：立即或 DOM ready 后 */
  timing?: "immediate" | "domReady";
};

const DUCKDUCKGO_HOST_PATTERN = /(^|\.)duckduckgo\.com$/;
const SAME_ORIGIN_NAVIGATION_BRIDGE_HOSTS = [
  /(^|\.)(archiveofourown\.org|ao3\.org)$/,
];

export type ShellNavigateHandler = (url: string) => void;

function isDuckDuckGoHost(hostname: string): boolean {
  return DUCKDUCKGO_HOST_PATTERN.test(hostname);
}

function shouldBridgeSameOriginNavigation(hostname: string): boolean {
  return SAME_ORIGIN_NAVIGATION_BRIDGE_HOSTS.some((pattern) =>
    pattern.test(hostname)
  );
}

function createDuckDuckGoLiteSearchUrl(query: string): string {
  const params = new URLSearchParams();
  params.set("q", query);
  return `https://lite.duckduckgo.com/lite/?${params.toString()}`;
}

function bridgeDuckDuckGoSubmit(
  event: Event,
  onNavigate: ShellNavigateHandler
): void {
  const form = event.target as
    | {
        tagName?: string;
        querySelector?: (selector: string) => { value?: unknown } | null;
      }
    | null;

  if (!form || form.tagName !== "FORM" || typeof form.querySelector !== "function") {
    return;
  }

  const queryInput = form.querySelector('input[name="q"]');
  const query =
    typeof queryInput?.value === "string" ? queryInput.value.trim() : "";
  if (!query) return;

  event.preventDefault();
  event.stopPropagation();
  onNavigate(createDuckDuckGoLiteSearchUrl(query));
}

type FormLike = {
  action?: string;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  method?: string;
  ownerDocument?: {
    defaultView?: {
      FormData?: typeof FormData;
    } | null;
  } | null;
  tagName?: string;
  target?: string;
};

type LinkLike = {
  download?: string;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  href?: string;
  parentElement?: unknown;
  tagName?: string;
  target?: string;
};

function readFormAttribute(form: FormLike, name: string): string {
  try {
    return form.getAttribute?.(name) || "";
  } catch {
    return "";
  }
}

function readFormData(form: FormLike, submitter?: unknown): FormData | null {
  const FormDataCtor = form.ownerDocument?.defaultView?.FormData || FormData;

  try {
    if (submitter) {
      return new FormDataCtor(form as HTMLFormElement, submitter as HTMLElement);
    }
    return new FormDataCtor(form as HTMLFormElement);
  } catch {
    return null;
  }
}

function readElementAttribute(
  element: FormLike | LinkLike,
  name: string
): string {
  try {
    return element.getAttribute?.(name) || "";
  } catch {
    return "";
  }
}

function hasElementAttribute(
  element: FormLike | LinkLike,
  name: string
): boolean {
  try {
    return Boolean(element.hasAttribute?.(name));
  } catch {
    return false;
  }
}

function resolveSameOriginTargetUrl(
  rawUrl: string,
  currentTargetUrl: string,
  appOrigin: string
): URL | null {
  try {
    const currentUrl = new URL(currentTargetUrl);
    let actionUrl = new URL(rawUrl || currentTargetUrl, currentUrl);

    if (actionUrl.origin === appOrigin && actionUrl.pathname.startsWith("/proxy/")) {
      const decodedTarget = decodeProxyPathTarget(actionUrl.pathname);
      if (decodedTarget) {
        actionUrl = new URL(decodedTarget);
      }
    } else if (actionUrl.origin === appOrigin) {
      actionUrl = new URL(
        `${actionUrl.pathname}${actionUrl.search}${actionUrl.hash}`,
        currentUrl.origin
      );
    }

    return actionUrl.origin === currentUrl.origin ? actionUrl : null;
  } catch {
    return null;
  }
}

function resolveSameOriginFormAction(
  form: FormLike,
  currentTargetUrl: string,
  appOrigin: string
): URL | null {
  const rawAction =
    readFormAttribute(form, "action") ||
    (typeof form.action === "string" ? form.action : "") ||
    currentTargetUrl;

  return resolveSameOriginTargetUrl(rawAction, currentTargetUrl, appOrigin);
}

function findClosestLink(start: unknown): LinkLike | null {
  let current = start as LinkLike | null;
  while (current) {
    if (current.tagName === "A") return current;
    current = current.parentElement as LinkLike | null;
  }
  return null;
}

function isPlainPrimaryClick(event: Event): boolean {
  const mouseEvent = event as MouseEvent;
  return !(
    mouseEvent.defaultPrevented ||
    mouseEvent.button ||
    mouseEvent.metaKey ||
    mouseEvent.ctrlKey ||
    mouseEvent.shiftKey ||
    mouseEvent.altKey
  );
}

export function bridgeSameOriginLinkClick(
  event: Event,
  currentTargetUrl: string,
  appOrigin: string,
  onNavigate: ShellNavigateHandler
): void {
  if (!isPlainPrimaryClick(event)) return;

  const link = findClosestLink(event.target);
  if (!link) return;

  const rawHref =
    readElementAttribute(link, "href") ||
    (typeof link.href === "string" ? link.href : "");
  if (
    !rawHref ||
    rawHref.startsWith("#") ||
    /^(?:javascript|data|blob|mailto|tel):/i.test(rawHref) ||
    hasElementAttribute(link, "download") ||
    link.download
  ) {
    return;
  }

  const target = (readElementAttribute(link, "target") || link.target || "")
    .toLowerCase();
  if (target && target !== "_self") return;

  const nextUrl = resolveSameOriginTargetUrl(
    rawHref,
    currentTargetUrl,
    appOrigin
  );
  if (!nextUrl) return;

  const currentUrl = new URL(currentTargetUrl);
  if (
    nextUrl.pathname === currentUrl.pathname &&
    nextUrl.search === currentUrl.search &&
    nextUrl.hash
  ) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  onNavigate(nextUrl.href);
}

export function bridgeSameOriginGetFormSubmit(
  event: Event,
  currentTargetUrl: string,
  appOrigin: string,
  onNavigate: ShellNavigateHandler
): void {
  const form = event.target as FormLike | null;
  if (!form || form.tagName !== "FORM") return;

  const method = (readFormAttribute(form, "method") || form.method || "get")
    .toLowerCase();
  if (method !== "get") return;

  const target = (readFormAttribute(form, "target") || form.target || "")
    .toLowerCase();
  if (target && target !== "_self") return;

  const actionUrl = resolveSameOriginFormAction(
    form,
    currentTargetUrl,
    appOrigin
  );
  if (!actionUrl) return;

  const submitter =
    "submitter" in event ? (event as SubmitEvent).submitter : undefined;
  const formData = readFormData(form, submitter);
  if (!formData) return;

  formData.forEach((value, key) => {
    actionUrl.searchParams.append(
      key,
      typeof value === "string" ? value : value.name
    );
  });

  event.preventDefault();
  event.stopPropagation();
  onNavigate(actionUrl.href);
}

export function createDuckDuckGoSearchBridgeScript(): string {
  return `
(function () {
  if (window.__neuvilletteDuckDuckGoBridgeInstalled) return;
  window.__neuvilletteDuckDuckGoBridgeInstalled = true;

  function isDuckDuckGoHost(hostname) {
    return /(^|\\.)duckduckgo\\.com$/i.test(String(hostname || ''));
  }

  function createLiteSearchUrl(query) {
    var params = new URLSearchParams();
    params.set('q', query);
    return 'https://lite.duckduckgo.com/lite/?' + params.toString();
  }

  function readFormActionHost(form) {
    try {
      if (!form || !form.action) return '';
      return new URL(form.action, window.location && window.location.href).hostname;
    } catch (_) {
      return '';
    }
  }

  function isDuckDuckGoContext(form) {
    return (
      isDuckDuckGoHost(window.__neuvilletteTargetHostname) ||
      isDuckDuckGoHost(readFormActionHost(form)) ||
      isDuckDuckGoHost(window.location && window.location.hostname)
    );
  }

  function postNavigate(url) {
    var payload = {
      type: 'neuvillette:navigate',
      url: url
    };

    if (typeof window.__neuvillettePostMessage === 'function') {
      return window.__neuvillettePostMessage(payload);
    }

    try {
      window.parent.postMessage(payload, '*');
      return true;
    } catch (_) {
      return false;
    }
  }

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.tagName !== 'FORM' || typeof form.querySelector !== 'function') return;
    if (!isDuckDuckGoContext(form)) return;

    var queryInput = form.querySelector('input[name="q"]');
    var query = queryInput && typeof queryInput.value === 'string'
      ? queryInput.value.trim()
      : '';
    if (!query) return;

    event.preventDefault();
    event.stopPropagation();
    postNavigate(createLiteSearchUrl(query));
  }, true);
})();
`.trim();
}

const DEFAULT_INJECTION_RULES: InjectionRule[] = [
  {
    hostPattern: DUCKDUCKGO_HOST_PATTERN,
    script: createDuckDuckGoSearchBridgeScript(),
    timing: "immediate"
  }
];

function buildInjectorScript(rules: InjectionRule[]): string {
  const serializedRules = rules.map((rule) => ({
    ...rule,
    hostPattern: rule.hostPattern.source,
  }));

  return `
(function () {
  if (window.__neuvilletteScriptInjectorInstalled) return;
  window.__neuvilletteScriptInjectorInstalled = true;

  var rules = ${JSON.stringify(serializedRules)};

  function matchesHost(hostname, pattern) {
    try {
      return new RegExp(pattern).test(hostname);
    } catch (_) {
      return false;
    }
  }

  function injectRule(rule) {
    var script = document.createElement('script');
    script.textContent = rule.script;
    script.setAttribute('data-neuvillette-injected', '1');
    if (rule.position === 'body' && document.body) {
      document.body.appendChild(script);
    } else if (document.head) {
      document.head.appendChild(script);
    } else {
      document.documentElement.appendChild(script);
    }
    script.remove();
  }

  function applyRules(timing) {
    // Scramjet iframe 的 location.hostname 是代理源；这里优先使用插件传入的目标站 host。
    var hostname = window.__neuvilletteTargetHostname || location.hostname;
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      if (!matchesHost(hostname, rule.hostPattern)) continue;
      if (rule.timing !== timing) continue;
      injectRule(rule);
    }
  }

  // 立即注入
  applyRules('immediate');

  // DOM ready 后注入
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      applyRules('domReady');
    }, { once: true });
  } else {
    applyRules('domReady');
  }
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export type ShellIssueHandler = (issue: { kind: string; message: string; url?: string }) => void;

function normalizePatchIssue(issue: unknown): {
  kind: string;
  message: string;
  url?: string;
} {
  const data =
    issue && typeof issue === "object"
      ? issue as Record<string, unknown>
      : {};

  return {
    kind: typeof data.kind === "string" ? data.kind : "unknown",
    message: typeof data.message === "string" ? data.message : "",
    url: typeof data.url === "string" ? data.url : undefined,
  };
}

export function createReportIssueBridgeScript(): string {
  return `
(function () {
  // 插件侧会优先挂载直接回调；只有缺少直接回调时才退回 postMessage。
  if (typeof window.__neuvilletteReportIssue === 'function') return;

  window.__neuvilletteReportIssue = function (issue) {
    try {
      window.parent.postMessage({
        type: 'neuvillette:compat-issue',
        kind: issue && issue.kind,
        message: issue && issue.message,
        url: issue && issue.url || window.location.href,
      }, '*');
    } catch (_) {}
  };
})();
`.trim();
}

export function createScriptInjectorPlugin(
  ManagedPlugin: ManagedPluginConstructor,
  rules: InjectionRule[] = [],
  onNavigate?: ShellNavigateHandler,
  onIssue?: ShellIssueHandler,
): ControllerExports.ManagedPlugin {
  const injectorScript = buildInjectorScript([
    ...DEFAULT_INJECTION_RULES,
    ...rules
  ]);

  // 向代理页面注入 __neuvilletteReportIssue，使站点补丁可以向壳层报告兼容问题。
  const reportIssueScript = onIssue ? createReportIssueBridgeScript() : "";

  return new (class ScriptInjectorPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-script-injector", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.pre, (context) => {
        if (!context?.isTopLevel) return;

        const script = context.window.document.createElement("script");
        const targetHostname = context.client.url.hostname;
        const appOrigin = window.location.origin;

        if (onIssue) {
          // 直接把回调挂到目标 window，避免依赖 parent/postMessage 是否被站点或代理改写。
          Object.defineProperty(context.window, "__neuvilletteReportIssue", {
            value: (issue: unknown) => onIssue(normalizePatchIssue(issue)),
            configurable: true
          });
        }

        script.textContent = `
window.__neuvilletteTargetHostname = ${JSON.stringify(targetHostname)};
${reportIssueScript}
${injectorScript}
`.trim();
        // 站点运行时补丁要早于目标页自己的 head 脚本，尤其是 AO3 这类旧 jQuery 页面。
        const parent =
          context.window.document.head ||
          context.window.document.documentElement ||
          context.window.document.body;
        parent?.append(script);
        script.remove();

        // 监听来自补丁脚本的兼容问题上报
        if (onIssue) {
          context.window.addEventListener("message", (event: MessageEvent) => {
            const data = event.data;
            if (data && typeof data === "object" && data.type === "neuvillette:compat-issue") {
              onIssue({
                ...normalizePatchIssue(data),
              });
            }
          });
        }

        if (onNavigate && isDuckDuckGoHost(targetHostname)) {
          // DuckDuckGo Lite 的表单提交在真实代理 iframe 里可能无法可靠 postMessage 到壳层；
          // 插件侧监听直接复用同一套壳层导航逻辑，保持地址栏和 iframe 状态一致。
          context.window.document.addEventListener(
            "submit",
            (event: Event) => bridgeDuckDuckGoSubmit(event, onNavigate),
            true
          );
        }

        if (onNavigate && shouldBridgeSameOriginNavigation(targetHostname)) {
          // AO3 等老式服务端站点经常用普通 GET 表单导航；直接桥接到壳层，
          // 避免链接/表单落进 /proxy/... 的 SPA fallback 恢复页或静默失效。
          context.window.document.addEventListener(
            "click",
            (event: Event) =>
              bridgeSameOriginLinkClick(
                event,
                context.client.url.href,
                appOrigin,
                onNavigate
              ),
            true
          );
          context.window.document.addEventListener(
            "submit",
            (event: Event) =>
              bridgeSameOriginGetFormSubmit(
                event,
                context.client.url.href,
                appOrigin,
                onNavigate
              ),
            true
          );
        }
      });
    }
  })();
}
