import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Toolbar } from "./Toolbar";
import { TabProvider } from "./TabContext";
import { useTabManager } from "./hooks/useTabManager";
import { useTabFrameFactory } from "./hooks/useTabFrameFactory";
import { TabOverview } from "./TabOverview";
import { diagnoseTargetUrl, fetchSession, logout, validateTargetUrl } from "./api";
import { preserveProxyTargetForLogin, startPriestessLogin } from "./authCallback";
import { AuthCallbackPage } from "./AuthCallbackPage";
import { AnimatedSettingsLayer } from "./AnimatedSettingsLayer";
import { ViewportContent } from "./ViewportContent";
import { PRODUCT_NAME } from "./branding";
import { useProxyInit, type ProxyStatus } from "./hooks/useProxyInit";
import { useFloatingDrag } from "./hooks/useFloatingDrag";
import { useZoom } from "./hooks/useZoom";
import { useTopProgress } from "./hooks/useTopProgress";
import { useTabKeyboardShortcuts } from "./hooks/useTabKeyboardShortcuts";
import { useViewportTransition, type ViewportSurface } from "./hooks/useViewportTransition";
import { purgeProxyStorage } from "./storage";
import type { SessionResponse } from "./types";
import { formatCompatibilityMessage, mapPreflightRiskCodeToKind } from "./compatibility";
import { CompatibilityToast, type ToastTrigger } from "./CompatibilityToast";
import {
  maybeTriggerCompatibilityToast,
  triggerRakkoConnectToastForUrl,
  useCompatibilityToast
} from "./useCompatibilityToast";
import {
  canonicalizeFrameReportedProxyUrl,
  canonicalizeProxyTargetUrl,
  RAKKO_HOME_URL,
  consumePendingProxyTarget,
  getGoogleChallengeInfo,
  getSecurityBlockedNavigation,
  isRakkoSearchHomeUrl,
  normalizeAddressInput,
  readInitialTargetFromSearch,
  replaceShellUrlTarget,
  shouldRunNavigationPreflight,
  shouldSyncAddressFromFrame
} from "./proxyUi";
import { domainLabel } from "./domainLabel";
import { displayTitleForPage, normalizeReportedPageTitle } from "./pageTitle";
import { FloatingDomainControl } from "./FloatingDomainControl";
import { writeHistoryEntry } from "./history";
import { createOnUrlChange } from "./onUrlChange";
import {
  failureNoticeFromCompatibilityIssue,
  failureNoticeFromDiagnose,
  failureNoticeFromProxyMessage,
  isProxyFailureMessage,
  shouldShowProxyFailureOverlay,
  type ProxyFailureNotice
} from "./proxyFailure";
import {
  readAdvancedCompatibilityPreference,
  readThemeModePreference,
  readToolbarCollapsedPreference,
  writeThemeModePreference,
  writeToolbarCollapsedPreference,
  type AdvancedCompatibilityPreferences,
  type ThemeMode,
} from "./uiPreferences";
import { ErrorBoundary } from "./ErrorBoundary";
import { DownloadPanel, type DownloadItem } from "./DownloadPanel";
import { buildStatusDetailsSnapshot } from "./statusDetails";
import { showSecurityBlockedNavigation } from "./securityBlock";
import {
  exitBrowserFullscreen,
  useAppPreferenceEffects,
  useAppTitleSync,
  useSurfaceClosingEffect,
  useTimerCleanup,
  type SurfaceClosingKey,
} from "./appShellEffects";
const TOOLBAR_COLLAPSE_ANIMATION_MS = 220;
const VIEWPORT_TRANSITION_MS = 360;
const HOME_DISPLAY_URL = RAKKO_HOME_URL;
export default function App() {
  const isAuthCallback = window.location.pathname === "/auth/callback";
  const [initialTarget] = useState(() =>
    canonicalizeProxyTargetUrl(
      isAuthCallback
        ? RAKKO_HOME_URL
        : readInitialTargetFromSearch(window.location.search) ||
          consumePendingProxyTarget() ||
          RAKKO_HOME_URL
    )
  );
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [address, setAddress] = useState(initialTarget);
  const [currentUrl, setCurrentUrl] = useState("");
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus>("idle");
  const [message, setMessage] = useState("");
  const [failureNotice, setFailureNotice] =
    useState<ProxyFailureNotice | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState("");
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [toolbarClosing, setToolbarClosing] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [instantStarterHome, setInstantStarterHome] = useState(false);
  const [floatingControlClosing, setFloatingControlClosing] = useState(false);
  const [starterClosing, setStarterClosing] = useState(false);
  const [surfaceClosing, setSurfaceClosing] = useState<SurfaceClosingKey>("");
  const [toolbarCollapsed, setToolbarCollapsed] = useState(() =>
    readToolbarCollapsedPreference()
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    readThemeModePreference()
  );
  const [advancedCompatibility, setAdvancedCompatibility] =
    useState<AdvancedCompatibilityPreferences>(() =>
      readAdvancedCompatibilityPreference()
    );
  const frameHostRef = useRef<HTMLDivElement | null>(null);
  const floatingControlRef = useRef<HTMLButtonElement | null>(null);
  const toolbarCollapseTimerRef = useRef<number | null>(null);
  const floatingCloseTimerRef = useRef<number | null>(null);
  const starterCloseTimerRef = useRef<number | null>(null);
  const surfaceCloseTimerRef = useRef<number | null>(null);
  const currentUrlRef = useRef(currentUrl);
  currentUrlRef.current = currentUrl;
  const lastFailureNoticeRef = useRef<ProxyFailureNotice | null>(null);
  const addressEditingRef = useRef(false);
  const starterHomeActiveRef = useRef(isRakkoSearchHomeUrl(initialTarget));
  const initialTabIdRef = useRef<string | null>(null);
  const isInitialLoadCompleteRef = useRef(false);
  const runNavigationPreflightRef = useRef(
    advancedCompatibility.navigationPreflight ||
      shouldRunNavigationPreflight(window.location.search)
  );
  const getActiveIframeRef = useRef<
    () => HTMLIFrameElement | null | undefined
  >(() => undefined);
  const { state: toastState, trigger: toastTrigger } = useCompatibilityToast();
  const toastTriggerRef = useRef<ToastTrigger>(toastTrigger);
  toastTriggerRef.current = toastTrigger;
  function clearRecoveredFailureNotice() {
    setFailureNotice((notice) =>
      notice && notice.kind !== "security_level_unsupported" ? null : notice
    );
  }
  function handleProxyFailureNotice(
    notice: ProxyFailureNotice,
    fallbackMessage?: string
  ) {
    finishLoadingFeedback();
    if (shouldShowProxyFailureOverlay(notice)) {
      setFailureNotice(notice);
      setMessage("");
      return;
    }
    // 非阻断的空页/渲染探测只是启发式提示，不能遮住已经正常显示的代理页面。
    setFailureNotice(null);
    const noticeMessage = fallbackMessage || notice.detail || notice.message;
    setMessage(noticeMessage);
    maybeTriggerCompatibilityToast(
      toastTriggerRef.current,
      noticeMessage,
      notice.url || currentUrlRef.current
    );
  }
  const floatingDrag = useFloatingDrag();
  const { zoomLevel, cycleZoom: handleCycleZoom } = useZoom(frameHostRef);
  const topProgress = useTopProgress();
  const { start: startTopProgress, finish: finishTopProgress } = topProgress;
  function finishLoadingFeedback() {
    // 导航完成时必须同时收起顶部进度条和全屏加载遮罩。
    finishTopProgress();
    setPageLoading(false);
  }
  // 代理初始化（动态 import scramjet）
  const { frameRef, createTabFrameRef } = useProxyInit({
    session,
    frameHostRef,
    initialTarget,
    advancedCompatibility,
    onUrlChange: createOnUrlChange({
      finishTopProgress: finishLoadingFeedback,
      currentUrlRef,
      address,
      starterHomeActiveRef,
      setCurrentUrl,
      setAddress,
      setMessage,
      clearRecoveredFailureNotice,
      toastTriggerRef,
      addressEditingRef,
      // 初始帧的 onUrlChange 需要支持多标签：只有活跃标签的 URL 变化才同步到全局地址栏。
      // 使用 ref 避免在 initialTabId 确定前产生闭包过期问题。
      isTabActive: () => {
        const tm = tabManagerRef.current;
        const tabId = initialTabIdRef.current;
        if (!tm || tabId === null) return true;
        return tm.activeTabId === tabId;
      },
      onTabUpdate: (patch) => {
        const tabId = initialTabIdRef.current;
        if (tabId) tabManager.updateTab(tabId, patch);
      },
    }),
    onStage: (stage) => {
      startTopProgress();
      setMessage(stage);
    },
    onError: (errorMessage, issue) => {
      finishLoadingFeedback();
      const nextFailure = issue
        ? failureNoticeFromCompatibilityIssue(issue)
        : null;
      if (nextFailure) {
        handleProxyFailureNotice(nextFailure, errorMessage);
        return;
      }
      setMessage(errorMessage);
      maybeTriggerCompatibilityToast(
        toastTriggerRef.current,
        errorMessage,
        currentUrlRef.current
      );
    },
    onInitTimeout: finishLoadingFeedback,
    onNavigate: (url) => {
      navigateToTarget(url).catch((err) => console.warn("[Neuvillette] navigate failed:", err));
    },
    onFrameReady: async (frame) => {
      frame.frame.addEventListener("load", () => finishLoadingFeedback());
      setMessage("");
      // 将初始 frame 注册为第一个标签页（不触发 onCreateFrame，frame 已存在）
      const initialId = tabManager.registerInitialTab(initialTarget);
      initialTabIdRef.current = initialId;
      tabManager.setTabFrame(initialId, frame.frame, {
        go: (url) => frame.go(String(url)),
        back: () => frame.back(),
        forward: () => frame.forward(),
        reload: () => frame.reload(),
      });
      await navigateToTarget(initialTarget);
    },
    setProxyStatus,
    setFailureNotice,
    setMessage,
  });
  // 多标签状态管理（onCreateFrame 用于后续标签页的 frame 创建）
  // 使用 ref 避免 tabManager ↔ callback 循环依赖
  const tabManagerRef = useRef<ReturnType<typeof useTabManager> | null>(null);
  const handleCreateFrame = useTabFrameFactory({
    createTabFrameRef,
    frameHostRef,
    tabManagerRef,
    currentUrlRef,
    addressEditingRef,
    setCurrentUrl,
    setAddress,
    setMessage,
    toastTriggerRef,
    navigateToTargetFn: (rawTarget) => { navigateToTarget(rawTarget).catch((err) => console.warn("[Neuvillette] navigateToTarget failed:", err)); },
  });
  const tabManager = useTabManager(handleCreateFrame, (tab) => {
    // 切换到标签时同步地址栏和 shell URL
    if (tab.url) {
      setCurrentUrl(tab.url);
      setAddress(tab.url);
      replaceShellUrlTarget(tab.url);
      starterHomeActiveRef.current = isRakkoSearchHomeUrl(tab.url);
    }
  });
  tabManagerRef.current = tabManager;
  // 标签页快捷键复用当前组件内的 TabManager；Provider 只负责子组件消费。
  useTabKeyboardShortcuts(tabManager);
  getActiveIframeRef.current = () =>
    tabManager.activeTab?.iframeElement ?? undefined;
  useEffect(() => {
    let active = true;
    fetchSession()
      .then((nextSession) => {
        if (active) {
          performance.mark("session-ready");
          setSession(nextSession);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setMessage(error instanceof Error ? error.message : "状态读取失败");
        }
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useAppPreferenceEffects({
    toolbarCollapsed,
    themeMode,
    advancedCompatibility,
    runNavigationPreflightRef,
  });
  useTimerCleanup([
    toolbarCollapseTimerRef,
    floatingCloseTimerRef,
    starterCloseTimerRef,
    surfaceCloseTimerRef,
  ]);
  useEffect(() => {
    const clampStoredPosition = () => floatingDrag.resetPosition();
    window.addEventListener("resize", clampStoredPosition);
    return () => window.removeEventListener("resize", clampStoredPosition);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- floatingDrag.resetPosition 稳定
  }, []);
  // 监听代理页面发出的导航请求（window.open / target="_blank" / pushState）
  useEffect(() => {
    function handleProxyMessage(event: MessageEvent) {
      const data = event.data as Record<string, unknown> | undefined;
      if (!data || typeof data.type !== "string") return;
      if (isProxyFailureMessage(data)) {
        handleProxyFailureNotice(failureNoticeFromProxyMessage(data));
        return;
      }
      if (data.type === "neuvillette:navigate" && typeof data.url === "string") {
        if (starterHomeActiveRef.current) return;
        navigateToTarget(data.url).catch((err) => console.warn("[Neuvillette] navigate message failed:", err));
      }
      if (data.type === "neuvillette:urlchange" && typeof data.url === "string") {
        // 仅处理来自活跃标签页 iframe 的 URL 变更，避免后台标签页的导航覆盖地址栏。
        // 当消息不是来自活跃 iframe 时（如测试脚本 postMessage），若仅有单标签页仍放行。
        const activeFrame = tabManager.activeTab?.iframeElement;
        if (
          activeFrame &&
          event.source !== activeFrame.contentWindow &&
          tabManager.tabs.length > 1
        ) {
          return;
        }
        // 被动同步：iframe 上报的 URL 变化只同步壳层状态，不调用 navigateToTarget()，
        // 避免把站点内部的 history.pushState/replaceState 变成代理层重新导航。
        const url = canonicalizeFrameReportedProxyUrl(
          data.url,
          currentUrlRef.current || address
        );
        if (starterHomeActiveRef.current && !isRakkoSearchHomeUrl(url)) {
          // 起始页显示期间忽略隐藏 iframe 的滞后地址同步。
          return;
        }
        // 状态级去重：规范化后的 URL 与当前 URL 相同时跳过状态更新。
        if (url === currentUrlRef.current) return;
        setCurrentUrl(url);
        clearRecoveredFailureNotice();
        const challenge = getGoogleChallengeInfo(url);
        if (challenge.isChallenge) {
          triggerRakkoConnectToastForUrl(toastTriggerRef.current, url);
        } else {
          replaceShellUrlTarget(url);
        }
        if (shouldSyncAddressFromFrame(addressEditingRef.current, url)) {
          setAddress(url);
        }
      }
      // 页面标题同步：iframe 上报 document.title 变更
      if (data.type === "neuvillette:titlechange" && typeof data.title === "string") {
        const activeFrame = tabManager.activeTab?.iframeElement;
        if (activeFrame && event.source !== activeFrame.contentWindow) {
          return;
        }
        const activeUrl =
          tabManager.activeTab?.url || currentUrlRef.current || address;
        const title = normalizeReportedPageTitle(
          data.title as string,
          activeUrl
        );
        if (!title) return;
        const activeId = tabManager.activeTabId;
        if (activeId && tabManager.activeTab?.title !== title) {
          tabManager.updateTab(activeId, { title });
        }
        if (!showRakkoSearchHome) {
          document.title = title;
        }
      }

      // 音频播放状态同步
      if (data.type === "neuvillette:audible" && typeof data.audible === "boolean") {
        const sourceTab = tabManager.tabs.find(
          (t) => t.iframeElement?.contentWindow === event.source
        );
        if (sourceTab) {
          tabManager.updateTab(sourceTab.id, { audible: data.audible });
        }
      }

      // Favicon 同步
      if (data.type === "neuvillette:favicon" && typeof data.iconUrl === "string") {
        const sourceTab = tabManager.tabs.find(
          (t) => t.iframeElement?.contentWindow === event.source
        );
        if (sourceTab) {
          tabManager.updateTab(sourceTab.id, { favicon: data.iconUrl });
        }
      }
    }
    window.addEventListener("message", handleProxyMessage);
    return () => window.removeEventListener("message", handleProxyMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, proxyStatus]);
  // viewportSurface 必须在 isAuthCallback 提前返回之前计算，否则 effect 会违反 hooks 规则。
  const ready = proxyStatus === "ready";
  const authenticated = Boolean(session?.authenticated);
  const challengeInfo = getGoogleChallengeInfo(currentUrl);
  const visibleFailureNotice = shouldShowProxyFailureOverlay(failureNotice)
    ? failureNotice
    : null;
  const starterTargetUrl =
    currentUrl || (starterHomeActiveRef.current ? initialTarget : "");
  const showRakkoSearchHome =
    authenticated &&
    proxyStatus !== "error" &&
    !visibleFailureNotice &&
    !challengeInfo.isChallenge &&
    isRakkoSearchHomeUrl(starterTargetUrl);
  const viewportSurface: ViewportSurface = !authenticated
    ? "auth"
    : proxyStatus === "error"
      ? "error"
      : visibleFailureNotice
        ? "failure"
        : challengeInfo.isChallenge
          ? "challenge"
          : showRakkoSearchHome
            ? "starter"
            : proxyStatus === "loading"
              ? "loading"
              : "proxy";
  // Proxy 站点间域名切换也触发轻量过渡：key 带上主域名，同域内不反复闪。
  const viewportSurfaceKey =
    viewportSurface === "proxy"
      ? `proxy:${domainLabel(currentUrl || address)}`
      : viewportSurface;
  const viewportTransition = useViewportTransition(
    viewportSurface,
    viewportSurfaceKey,
    VIEWPORT_TRANSITION_MS
  );
  const statusDetails = useMemo(
    () =>
      buildStatusDetailsSnapshot({
        ready,
        sessionLoading,
        session,
        proxyStatus,
        pageLoading,
        message,
        currentUrl,
        address,
        shellUrl: window.location.href,
        surface: viewportSurface,
        failureNotice,
        challengeActive: challengeInfo.isChallenge,
        tabs: tabManager.tabs,
        activeTab: tabManager.activeTab,
        downloadsCount: downloads.length,
        themeMode,
        advancedCompatibility,
        topProgress: {
          visible: topProgress.visible,
          value: topProgress.value,
          closing: topProgress.closing,
        },
        browser: {
          online: navigator.onLine,
          visibilityState: document.visibilityState,
        },
        performanceMarks: {
          sessionReady: performance.getEntriesByName("session-ready").length > 0,
          proxyReady: performance.getEntriesByName("proxy-ready").length > 0,
          shellReady:
            performance.getEntriesByName("neuvillette:shell-ready").length > 0,
        },
      }),
    [
      ready,
      sessionLoading,
      session,
      proxyStatus,
      pageLoading,
      message,
      currentUrl,
      address,
      viewportSurface,
      failureNotice,
      challengeInfo.isChallenge,
      tabManager.tabs,
      tabManager.activeTab,
      downloads.length,
      themeMode,
      advancedCompatibility,
      topProgress.visible,
      topProgress.value,
      topProgress.closing,
    ]
  );
  // 缓存最后的 failure notice 用于离场动画期间显示
  if (visibleFailureNotice) lastFailureNoticeRef.current = visibleFailureNotice;
  useSurfaceClosingEffect({
    authenticated,
    challengeActive: challengeInfo.isChallenge,
    failureVisible: Boolean(visibleFailureNotice),
    surfaceClosing,
    setSurfaceClosing,
    surfaceCloseTimerRef,
  });
  useAppTitleSync({
    showRakkoSearchHome,
    activeTab: tabManager.activeTab,
    currentUrl,
    address,
    homeDisplayUrl: HOME_DISPLAY_URL,
    setAddress,
    finishLoadingFeedback,
  });
  if (isAuthCallback) {
    return <AuthCallbackPage />;
  }
  // 首次加载时不显示顶栏以展示完整启动页；后续标签页的起始页保留顶栏。
  const hideToolbarForStarter =
    showRakkoSearchHome && !settingsOpen && !isInitialLoadCompleteRef.current;
  const appShellClassName = [
    "app-shell",
    !authenticated ? "auth-gate-shell" : "",
    toolbarCollapsed ? "toolbar-collapsed" : "",
    hideToolbarForStarter ? "starter-toolbar-hidden" : ""
  ].filter(Boolean).join(" ");
  const duckDuckGoFallbackLabel =
    challengeInfo.isChallenge && challengeInfo.searchTerm
      ? `Search with ${PRODUCT_NAME}`
      : `Open ${PRODUCT_NAME}`;
  const challengeDirectUrl = challengeInfo.originalUrl || currentUrl;
  async function handleLogin() {
    setMessage("");
    preserveProxyTargetForLogin(
      window.location.search,
      isRakkoSearchHomeUrl(address) ? "" : address
    );
    if (session?.devAuthAvailable) {
      window.location.assign("/auth/dev-login");
      return;
    }
    if (!session?.auth?.priestess) {
      window.location.assign("/auth/login");
      return;
    }
    try {
      await startPriestessLogin();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "登录失败");
    }
  }
  async function navigateToTarget(
    rawTarget: string,
    options: { skipNavigationPreflight?: boolean } = {}
  ) {
    setMessage("");
    if (!session?.authenticated) {
      setMessage("请先登录");
      return;
    }
    const blockedHosts = session.proxyPolicy?.securityBlockedHosts;
    const rawBlocked = getSecurityBlockedNavigation(
      rawTarget,
      blockedHosts,
      currentUrlRef.current || address
    );
    const targetUrl = canonicalizeProxyTargetUrl(normalizeAddressInput(rawTarget));
    const targetBlocked =
      rawBlocked || getSecurityBlockedNavigation(targetUrl, blockedHosts);
    if (targetBlocked) {
      showSecurityBlockedNavigation({
        url: targetBlocked.url,
        addressEditingRef,
        starterHomeActiveRef,
        tabManager,
        setInstantStarterHome,
        setAddress,
        setCurrentUrl,
        setFailureNotice,
        setMessage,
        finishLoadingFeedback,
      });
      return;
    }
    // 使用活跃标签的 frame controller 进行导航，而非始终使用初始帧。
    const activeController =
      tabManager.activeTab?.frameController ?? frameRef.current;
    if (!activeController) {
      setMessage("代理还在准备中");
      return;
    }
    startTopProgress();
    setPageLoading(true);
    const validation = await validateTargetUrl(targetUrl);
    if (!validation.ok) {
      if (validation.blocking) {
        const diagnosis = await diagnoseTargetUrl(targetUrl);
        const failureFromDiagnosis = failureNoticeFromDiagnose(
          diagnosis,
          targetUrl
        );
        if (failureFromDiagnosis) {
          setAddress(failureFromDiagnosis.url || targetUrl);
          setCurrentUrl(failureFromDiagnosis.url || targetUrl);
          setFailureNotice(failureFromDiagnosis);
          setMessage("");
          finishLoadingFeedback();
          return;
        }
      }
      setFailureNotice(null);
      setMessage(validation.error);
      finishLoadingFeedback();
      return;
    }
    addressEditingRef.current = false;
    setAddress(validation.normalizedUrl);
    setCurrentUrl(validation.normalizedUrl);
    replaceShellUrlTarget(validation.normalizedUrl);
    setFailureNotice(null);
    const isStarterHomeTarget = isRakkoSearchHomeUrl(validation.normalizedUrl);
    starterHomeActiveRef.current = isStarterHomeTarget;
    if (tabManager.activeTabId) {
      tabManager.updateTab(tabManager.activeTabId, {
        url: validation.normalizedUrl,
        title: displayTitleForPage("", validation.normalizedUrl),
        isLoading: !isStarterHomeTarget,
      });
    }
    if (!isStarterHomeTarget) setInstantStarterHome(false);
    if (isStarterHomeTarget) {
      // 首页由 React 静态起始页接管，不打开 DuckDuckGo Lite 空首页，避免上游首页闪现。
      finishLoadingFeedback();
      return;
    }
    // 首次离开起始页导航：之后回到起始页时保留顶栏方便操作
    if (!isInitialLoadCompleteRef.current) {
      isInitialLoadCompleteRef.current = true;
    }
    let navigationUrl = validation.normalizedUrl;
    if (runNavigationPreflightRef.current && !options.skipNavigationPreflight) {
      const diagnosis = await diagnoseTargetUrl(validation.normalizedUrl);
      const failureFromDiagnosis = failureNoticeFromDiagnose(
        diagnosis,
        validation.normalizedUrl
      );
      if (failureFromDiagnosis) {
        setAddress(failureFromDiagnosis.url || validation.normalizedUrl);
        setCurrentUrl(failureFromDiagnosis.url || validation.normalizedUrl);
        setFailureNotice(failureFromDiagnosis);
        setMessage("");
        finishLoadingFeedback();
        return;
      }
      if (!diagnosis.ok) {
        setMessage(diagnosis.error);
        finishLoadingFeedback();
        return;
      }
      navigationUrl = diagnosis.url;
      setAddress(navigationUrl);
      setCurrentUrl(navigationUrl);
      replaceShellUrlTarget(navigationUrl);
      if (tabManager.activeTabId) {
        tabManager.updateTab(tabManager.activeTabId, {
          url: navigationUrl,
          title: displayTitleForPage("", navigationUrl),
          isLoading: true,
        });
      }
      if (diagnosis.risks.length > 0) {
        const firstRisk = diagnosis.risks[0];
        if (firstRisk) {
          const compatMsg = formatCompatibilityMessage({
            kind: mapPreflightRiskCodeToKind(firstRisk.code),
            message: firstRisk.message,
            url: navigationUrl,
            source: "preflight",
          });
          setMessage(compatMsg);
          maybeTriggerCompatibilityToast(
            toastTriggerRef.current,
            compatMsg,
            navigationUrl
          );
        }
      }
    }
    activeController.go(navigationUrl);
    writeHistoryEntry(navigationUrl);
  }
  async function handleNavigate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await navigateToTarget(address);
  }
  async function handleDuckDuckGoFallback() {
    await navigateToTarget(challengeInfo.duckDuckGoUrl);
  }
  async function handleReset() {
    setFailureNotice(null);
    await navigateToTarget(RAKKO_HOME_URL);
  }
  function handleOpenSearchTab() {
    if (!ready) {
      setMessage("代理还在准备中");
      return;
    }
    const tabId = tabManager.openTab(RAKKO_HOME_URL);
    if (!tabId) {
      setMessage("标签页已达到上限");
      return;
    }
    clearToolbarCollapseTimer();
    setToolbarClosing(false);
    setToolbarCollapsed(false);
    setFloatingControlClosing(false);
    setSettingsOpen(false);
    setFailureNotice(null);
    setInstantStarterHome(true);
    finishLoadingFeedback();
    starterHomeActiveRef.current = true;
    setCurrentUrl(RAKKO_HOME_URL);
    setAddress(HOME_DISPLAY_URL);
    replaceShellUrlTarget(RAKKO_HOME_URL);
  }
  async function handleSearchHome() {
    // 安静展开顶栏（不播浮动按钮离场动画），后续由 hideToolbarForStarter 决定可见性
    clearToolbarCollapseTimer();
    setToolbarClosing(false);
    setToolbarCollapsed(false);
    setFloatingControlClosing(false);
    setSettingsOpen(false);
    setFailureNotice(null);
    // 回到起始页时重置"首次加载完成"标志，使顶栏收起呈现干净的起始体验。
    // 后续离开起始页时由 navigateToTarget 恢复该标志。
    isInitialLoadCompleteRef.current = false;
    // 如果当前正在显示起始页，先播离场动画再导航
    if (showRakkoSearchHome && !starterClosing) {
      setStarterClosing(true);
      starterCloseTimerRef.current = window.setTimeout(async () => {
        setStarterClosing(false);
        starterCloseTimerRef.current = null;
        setInstantStarterHome(true);
        await exitBrowserFullscreen();
        await handleReset();
      }, 240);
      return;
    }
    setInstantStarterHome(true);
    await exitBrowserFullscreen();
    await handleReset();
  }
  async function handleRetryFailure() {
    const retryUrl = failureNotice?.url || currentUrl || address;
    const skipNavigationPreflight =
      failureNotice?.kind === "access_control_challenge";
    setFailureNotice(null);
    await navigateToTarget(retryUrl, { skipNavigationPreflight });
  }
  async function handleFailureHome() {
    setFailureNotice(null);
    await handleReset();
  }
  async function handleLogout() {
    const shouldPurge = await logout();
    if (shouldPurge) await purgeProxyStorage();
    window.location.assign("/");
  }
  function clearToolbarCollapseTimer() {
    if (toolbarCollapseTimerRef.current === null) return;
    window.clearTimeout(toolbarCollapseTimerRef.current);
    toolbarCollapseTimerRef.current = null;
  }
  function handleCollapseToolbar() {
    if (toolbarCollapsed || toolbarClosing) return;
    setSettingsOpen(false);
    setToolbarClosing(true);
    clearToolbarCollapseTimer();
    const shouldReduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const collapseDelay = shouldReduceMotion ? 0 : TOOLBAR_COLLAPSE_ANIMATION_MS;
    // 先保留顶栏 DOM 播放收起动画，再切到浮动展开按钮。
    toolbarCollapseTimerRef.current = window.setTimeout(() => {
      setToolbarCollapsed(true);
      setToolbarClosing(false);
      toolbarCollapseTimerRef.current = null;
    }, collapseDelay);
  }
  function handleShowToolbar() {
    clearToolbarCollapseTimer();
    setToolbarClosing(false);
    // 浮动按钮先播放离场动画，再切到顶栏
    if (toolbarCollapsed && !floatingControlClosing) {
      setFloatingControlClosing(true);
      if (floatingCloseTimerRef.current !== null) {
        window.clearTimeout(floatingCloseTimerRef.current);
      }
      floatingCloseTimerRef.current = window.setTimeout(() => {
        setToolbarCollapsed(false);
        setFloatingControlClosing(false);
        floatingCloseTimerRef.current = null;
      }, 200);
      return;
    }
    setToolbarCollapsed(false);
  }
  function handleResetFloatingControl() {
    floatingDrag.resetPosition();
    setSettingsNotice("浮动按钮位置已重置");
  }
  function handleFloatingClick() {
    if (floatingDrag.consumeClickSuppression()) return;
    handleShowToolbar();
  }
  async function handleClearProxyData() {
    setSettingsNotice("正在清理代理数据");
    await purgeProxyStorage();
    writeToolbarCollapsedPreference(toolbarCollapsed);
    writeThemeModePreference(themeMode);
    floatingDrag.commitPosition();
    window.location.reload();
  }
  async function handleDefaultSearchFromSettings() {
    if (!authenticated) {
      setSettingsNotice("请先登录");
      return;
    }
    setSettingsOpen(false);
    setToolbarClosing(false);
    setToolbarCollapsed(false);
    await handleReset();
  }
  function handleDefaultCollapsedChange(nextCollapsed: boolean) {
    setSettingsNotice("");
    if (nextCollapsed) {
      handleCollapseToolbar();
    } else {
      handleShowToolbar();
    }
  }
  function handleThemeModeChange(nextMode: ThemeMode) {
    setThemeMode(nextMode);
    setSettingsNotice("外观已更新");
  }
  function handleDismissDownload(id: string) {
    setDownloads((prev) => prev.filter((d) => d.id !== id));
  }

  function handleClearDownloads() {
    setDownloads([]);
  }

  function handleAdvancedCompatibilityChange(
    patch: Partial<AdvancedCompatibilityPreferences>
  ) {
    setAdvancedCompatibility((current) => ({ ...current, ...patch }));
    setSettingsNotice("高级兼容设置已保存，刷新或重新打开当前页面后完全生效");
  }
  return (
    <ErrorBoundary>
    <TabProvider value={tabManager}>
    <main className={appShellClassName}>
      {authenticated && (topProgress.visible || topProgress.closing) ? (
        <div
          className={`top-progress${topProgress.closing ? " closing" : ""}`}
          role="progressbar"
          aria-label="页面加载进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(topProgress.value)}
        >
          <span
            style={{
              transform: `scaleX(${Math.max(topProgress.value, 4) / 100})`
            }}
          />
        </div>
      ) : null}
      {authenticated && !toolbarCollapsed && !hideToolbarForStarter ? (
        <Toolbar
          ready={ready}
          address={address}
          currentUrl={currentUrl}
          zoomLevel={zoomLevel}
          toolbarClosing={toolbarClosing}
          tabManager={tabManager}
          statusDetails={statusDetails}
          activeController={tabManager.activeTab?.frameController ?? frameRef.current}
          authenticated={authenticated}
          onCycleZoom={handleCycleZoom}
          onAddressChange={setAddress}
          onNavigateSubmit={handleNavigate}
          onOpenSearchTab={handleOpenSearchTab}
          onOpenSettings={() => { setSettingsNotice(""); setSettingsOpen(true); }}
          onCollapseToolbar={handleCollapseToolbar}
          onNavigate={(url: string) => void navigateToTarget(url)}
          addressEditingRef={addressEditingRef}
        />
      ) : (authenticated && toolbarCollapsed && !hideToolbarForStarter) || floatingControlClosing ? (
        <FloatingDomainControl
          currentUrl={currentUrl}
          address={address}
          dragging={floatingDrag.floatingDragging}
          position={floatingDrag.floatingPosition}
          floatingControlRef={floatingControlRef}
          tabCount={tabManager.tabs.length}
          closing={floatingControlClosing}
          onPointerDown={floatingDrag.handlePointerDown}
          onPointerMove={floatingDrag.handlePointerMove}
          onPointerUp={floatingDrag.handlePointerEnd}
          onPointerCancel={floatingDrag.handlePointerEnd}
          onClick={handleFloatingClick}
        />
      ) : null}
      <section
        className="viewport-shell"
        data-surface={viewportSurface}
        data-surface-key={viewportSurfaceKey}
        aria-label="代理浏览器"
      >
        <ViewportContent
          viewportTransition={viewportTransition}
          viewportSurface={viewportSurface}
          viewportSurfaceKey={viewportSurfaceKey}
          authenticated={authenticated}
          sessionLoading={sessionLoading}
          ready={ready}
          proxyStatus={proxyStatus}
          pageLoading={pageLoading}
          message={message}
          address={address}
          currentUrl={currentUrl}
          visibleFailureNotice={visibleFailureNotice}
          lastFailureNoticeRef={lastFailureNoticeRef}
          surfaceClosing={surfaceClosing}
          challengeInfo={challengeInfo}
          challengeDirectUrl={challengeDirectUrl}
          duckDuckGoFallbackLabel={duckDuckGoFallbackLabel}
          showRakkoSearchHome={showRakkoSearchHome}
          starterClosing={starterClosing}
          instantStarterHome={instantStarterHome}
          isInitialLoadCompleteRef={isInitialLoadCompleteRef}
          frameHostRef={frameHostRef}
          getActiveIframeRef={getActiveIframeRef}
          onLogin={() => void handleLogin()}
          onRetryFailure={handleRetryFailure}
          onFailureHome={handleFailureHome}
          onReset={() => void handleReset()}
          onDuckDuckGoFallback={() => void handleDuckDuckGoFallback()}
          onSearchHome={() => void handleSearchHome()}
          onNavigate={(url: string) => void navigateToTarget(url)}
        />
      </section>
      <AnimatedSettingsLayer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        session={session}
        sessionLoading={sessionLoading}
        authenticated={authenticated}
        ready={ready}
        settingsNotice={settingsNotice}
        message={message}
        themeMode={themeMode}
        toolbarCollapsed={toolbarCollapsed}
        advancedCompatibility={advancedCompatibility}
        onLogin={() => void handleLogin()}
        onLogout={() => void handleLogout()}
        onDefaultSearch={() => void handleDefaultSearchFromSettings()}
        onClearProxyData={() => void handleClearProxyData()}
        onThemeModeChange={handleThemeModeChange}
        onDefaultCollapsedChange={handleDefaultCollapsedChange}
        onResetFloatingControl={handleResetFloatingControl}
        onAdvancedCompatibilityChange={handleAdvancedCompatibilityChange}
      />
      <CompatibilityToast
        state={toastState}
        onDismiss={toastTrigger.dismiss}
      />
      <DownloadPanel
        downloads={downloads}
        onDismiss={handleDismissDownload}
        onClear={handleClearDownloads}
      />
    </main>
    <TabOverview />
    </TabProvider>
    </ErrorBoundary>
  );
}
