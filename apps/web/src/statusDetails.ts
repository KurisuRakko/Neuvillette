/**
 * statusDetails — 右侧更多菜单的只读状态快照整理。
 *
 * 这里只整理前端已经持有的状态，不触发诊断接口或额外网络请求。
 * 注意：不要把 transportToken 等敏感原文放进快照。
 */
import { domainLabel } from "./domainLabel";
import type { ProxyStatus } from "./hooks/useProxyInit";
import type { ProxyFailureNotice } from "./proxyFailure";
import type { SessionResponse, Tab } from "./types";
import type {
  AdvancedCompatibilityPreferences,
  ThemeMode,
} from "./uiPreferences";

export type StatusDetailsRow = {
  label: string;
  value: string;
  tone?: "normal" | "muted" | "good" | "warning" | "error";
};

export type StatusDetailsSection = {
  title: string;
  rows: StatusDetailsRow[];
};

export type StatusDetailsSnapshot = {
  generatedAt: string;
  sections: StatusDetailsSection[];
};

export type PerformanceMarkStatus = {
  sessionReady: boolean;
  proxyReady: boolean;
  shellReady: boolean;
};

export type BrowserStatus = {
  online: boolean;
  visibilityState: string;
};

export type TopProgressSnapshot = {
  visible: boolean;
  value: number;
  closing: boolean;
};

export type BuildStatusDetailsInput = {
  ready: boolean;
  sessionLoading: boolean;
  session: SessionResponse | null;
  proxyStatus: ProxyStatus;
  pageLoading: boolean;
  message: string;
  currentUrl: string;
  address: string;
  shellUrl: string;
  surface: string;
  failureNotice: ProxyFailureNotice | null;
  challengeActive: boolean;
  tabs: Tab[];
  activeTab: Tab | null;
  downloadsCount: number;
  themeMode: ThemeMode;
  advancedCompatibility: AdvancedCompatibilityPreferences;
  topProgress: TopProgressSnapshot;
  browser: BrowserStatus;
  performanceMarks: PerformanceMarkStatus;
};

function boolText(value: boolean): string {
  return value ? "是" : "否";
}

function statusTone(value: boolean): StatusDetailsRow["tone"] {
  return value ? "good" : "muted";
}

function compactText(value: string | undefined | null): string {
  const trimmed = value?.trim();
  return trimmed || "—";
}

function shortId(value: string | undefined): string {
  if (!value) return "—";
  if (value.length <= 10) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function redactSensitiveText(value: string | undefined): string {
  if (!value) return "—";
  return value
    .replace(
      /\b(password|passwd|secret|token|api[_-]?key|authorization)\b\s*[:=]\s*([^\s,;]+)/gi,
      "$1=[已隐藏]"
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer [已隐藏]")
    .trim();
}

function summarizeAdvancedCompatibility(
  prefs: AdvancedCompatibilityPreferences
): string {
  const enabled = [
    prefs.sitePatches ? "站点补丁" : "",
    prefs.dynamicContent ? "动态内容" : "",
    prefs.compatibilityHealth ? "健康检测" : "",
    prefs.popupNavigationGuard ? "弹窗导航" : "",
    prefs.originRefererRewrite ? "来源头" : "",
    prefs.clientHints ? "客户端提示" : "",
    prefs.secFetchHeaders ? "Sec-Fetch" : "",
    prefs.mediaRangeHeaders ? "媒体 Range" : "",
    prefs.webSocketProxy ? "WebSocket" : "",
    prefs.cloudflareRetry ? "Cloudflare 重试" : "",
    prefs.navigationPreflight ? "导航前诊断" : "",
  ].filter(Boolean);

  const special = [
    `SW ${prefs.serviceWorkerMode}`,
    `UA ${prefs.userAgentMode === "browser" ? "浏览器" : "Firefox ESR"}`,
    `语言 ${prefs.acceptLanguage}`,
    `超时 ${prefs.requestTimeout}`,
    `搜索 ${prefs.searchEngine}`,
    prefs.blockWebRtc ? "屏蔽 WebRTC" : "",
    prefs.fingerprintGuard ? "指纹防护" : "",
    prefs.reducedMotion ? "减弱动效" : "",
    prefs.saveHistory ? "记录历史" : "不记录历史",
  ].filter(Boolean);

  return [...enabled.slice(0, 5), ...special].join(" · ");
}

function row(
  label: string,
  value: string | number | boolean | undefined | null,
  tone: StatusDetailsRow["tone"] = "normal"
): StatusDetailsRow {
  return { label, value: String(value ?? "—"), tone };
}

export function buildStatusDetailsSnapshot(
  input: BuildStatusDetailsInput
): StatusDetailsSnapshot {
  const activeUrl = input.activeTab?.url || input.currentUrl || input.address;
  const failure = input.failureNotice;
  const session = input.session;
  const tokenIssued = Boolean(session?.transportToken);

  return {
    generatedAt: new Date().toISOString(),
    sections: [
      {
        title: "总览",
        rows: [
          row("当前状态", input.proxyStatus, input.ready ? "good" : "warning"),
          row("Ready", boolText(input.ready), statusTone(input.ready)),
          row("加载中", boolText(input.pageLoading), input.pageLoading ? "warning" : "muted"),
          row("Surface", input.surface),
          row("当前域名", domainLabel(activeUrl)),
          row("壳层 URL", compactText(input.shellUrl), "muted"),
        ],
      },
      {
        title: "登录",
        rows: [
          row("会话读取", input.sessionLoading ? "读取中" : "完成"),
          row(
            "登录状态",
            session?.authenticated ? "已登录" : "未登录",
            session?.authenticated ? "good" : "warning"
          ),
          row("用户显示名", compactText(session?.user?.name)),
          row("邮箱", compactText(session?.user?.email)),
          row("短 ID", shortId(session?.user?.id)),
          row("开发登录", boolText(Boolean(session?.devAuthAvailable))),
          row("Transport token", tokenIssued ? "已下发" : "未下发"),
          row(
            "Token 过期秒数",
            session?.transportTokenExpiresInSeconds ?? "—",
            "muted"
          ),
        ],
      },
      {
        title: "代理",
        rows: [
          row("proxyStatus", input.proxyStatus),
          row("message", redactSensitiveText(input.message), input.message ? "warning" : "muted"),
          row("pageLoading", boolText(input.pageLoading)),
          row("顶部进度", input.topProgress.visible ? `${Math.round(input.topProgress.value)}%` : "隐藏"),
          row("进度离场", boolText(input.topProgress.closing)),
          row("挑战页", boolText(input.challengeActive), input.challengeActive ? "warning" : "muted"),
          row("失败类型", compactText(failure?.kind), failure ? "error" : "muted"),
          row("失败状态码", failure?.status ?? "—", failure?.status ? "error" : "muted"),
          row("失败说明", redactSensitiveText(failure?.detail || failure?.message), failure ? "error" : "muted"),
        ],
      },
      {
        title: "标签页",
        rows: [
          row("标签总数", input.tabs.length),
          row("活跃标题", compactText(input.activeTab?.title)),
          row("活跃 URL", compactText(activeUrl), "muted"),
          row("可后退", boolText(Boolean(input.activeTab?.canGoBack))),
          row("可前进", boolText(Boolean(input.activeTab?.canGoForward))),
          row("播放声音", boolText(Boolean(input.activeTab?.audible)), input.activeTab?.audible ? "warning" : "muted"),
          row("Pinned", boolText(Boolean(input.activeTab?.pinned))),
          row("Loading", boolText(Boolean(input.activeTab?.isLoading)), input.activeTab?.isLoading ? "warning" : "muted"),
        ],
      },
      {
        title: "设置与环境",
        rows: [
          row("主题", input.themeMode),
          row("高级兼容", summarizeAdvancedCompatibility(input.advancedCompatibility), "muted"),
          row("下载数量", input.downloadsCount),
          row("浏览器在线", boolText(input.browser.online), input.browser.online ? "good" : "error"),
          row("页面可见性", input.browser.visibilityState),
          row("session-ready mark", boolText(input.performanceMarks.sessionReady)),
          row("proxy-ready mark", boolText(input.performanceMarks.proxyReady)),
          row("shell-ready mark", boolText(input.performanceMarks.shellReady)),
        ],
      },
    ],
  };
}
