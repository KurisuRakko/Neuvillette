import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  AlertCircle,
  ExternalLink,
  LayoutGrid,
  LogIn,
  PanelTopClose,
  RotateCw,
  Search,
} from "lucide-react";
import { TabProvider } from "./TabContext";
import { useTabManager } from "./hooks/useTabManager";
import { useTabFrameFactory } from "./hooks/useTabFrameFactory";
import { TabBar } from "./TabBar";
import { TabOverview } from "./TabOverview";
import {
  diagnoseTargetUrl,
  fetchSession,
  logout,
  validateTargetUrl,
} from "./api";
import {
  preserveProxyTargetForLogin,
  startPriestessLogin
} from "./authCallback";
import { AuthCallbackPage } from "./AuthCallbackPage";
import { AnimatedSettingsLayer } from "./AnimatedSettingsLayer";
import { PRODUCT_NAME } from "./branding";
import { AddressField } from "./AddressField";
import { LoadingSplash } from "./LoadingSplash";
import { useProxyInit, type ProxyStatus } from "./hooks/useProxyInit";
import { useFloatingDrag } from "./hooks/useFloatingDrag";
import {
  useViewportTransition,
  type ViewportSurface,
} from "./hooks/useViewportTransition";
import { purgeProxyStorage } from "./storage";
import type { SessionResponse } from "./types";
import {
  formatCompatibilityMessage,
  mapPreflightRiskCodeToKind,
} from "./compatibility";
import {
  CompatibilityToast,
  type ToastTrigger,
} from "./CompatibilityToast";
import {
  maybeTriggerCompatibilityToast,
  triggerRakkoConnectToastForUrl,
  useCompatibilityToast
} from "./useCompatibilityToast";
import {
  canonicalizeFrameReportedProxyUrl,
  canonicalizeProxyTargetUrl,
  DEFAULT_PROXY_PLACEHOLDER,
  DEFAULT_PROXY_URL,
  consumePendingProxyTarget,
  getGoogleChallengeInfo,
  isRakkoSearchHomeUrl,
  normalizeAddressInput,
  readInitialTargetFromSearch,
  replaceShellUrlTarget,
  shouldRunNavigationPreflight,
  shouldSyncAddressFromFrame
} from "./proxyUi";
import { domainLabel } from "./domainLabel";
import { FloatingDomainControl } from "./FloatingDomainControl";
import { MoreMenu, writeHistoryEntry } from "./MoreMenu";
import { createOnUrlChange } from "./onUrlChange";
import {
  failureNoticeFromCompatibilityIssue,
  failureNoticeFromDiagnose,
  failureNoticeFromProxyMessage,
  initializationFailedNotice,
  isProxyFailureMessage,
  shouldShowProxyFailureOverlay,
  type ProxyFailureNotice
} from "./proxyFailure";
import { ProxyFailureView } from "./ProxyFailureView";
import { RakkoSearchHome } from "./RakkoSearchHome";
import {
  readAdvancedCompatibilityPreference,
  readThemeModePreference,
  readToolbarCollapsedPreference,
  themeAttributeForMode,
  writeAdvancedCompatibilityPreference,
  writeThemeModePreference,
  writeToolbarCollapsedPreference,
  type AdvancedCompatibilityPreferences,
  type ThemeMode,
} from "./uiPreferences";
import { requestBrowserFullscreen } from "./fullscreen";
import { ErrorBoundary } from "./ErrorBoundary";

const TOOLBAR_COLLAPSE_ANIMATION_MS = 220;
const TOP_PROGRESS_TICK_MS = 260;
const TOP_PROGRESS_HIDE_MS = 260;
const VIEWPORT_TRANSITION_MS = 360;
const HOME_DISPLAY_URL = "https://neuvillette.static.rakko.cn";
function applyThemeMode(mode: ThemeMode): void {
  const themeAttribute = themeAttributeForMode(mode);
  if (themeAttribute) {
    document.documentElement.dataset.theme = themeAttribute;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

async function exitBrowserFullscreen(): Promise<void> {
  if (!document.fullscreenElement) return;
  if (typeof document.exitFullscreen !== "function") return;

  // 用户点击回主页时退出浏览器全屏；失败也继续回到搜索主页。
  await document.exitFullscreen().catch(() => undefined);
}

export default function App() {
  const isAuthCallback = window.location.pathname === "/auth/callback";
  const [initialTarget] = useState(() =>
    canonicalizeProxyTargetUrl(
      isAuthCallback
        ? DEFAULT_PROXY_URL
        : readInitialTargetFromSearch(window.location.search) ||
          consumePendingProxyTarget() ||
          DEFAULT_PROXY_URL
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
  const [topProgressVisible, setTopProgressVisible] = useState(false);
  const [topProgressValue, setTopProgressValue] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState("");
  const [toolbarClosing, setToolbarClosing] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [instantStarterHome, setInstantStarterHome] = useState(false);
  const [floatingControlClosing, setFloatingControlClosing] = useState(false);
  const [starterClosing, setStarterClosing] = useState(false);
  const [surfaceClosing, setSurfaceClosing] = useState<"" | "login" | "challenge" | "failure">("");
  const [topProgressClosing, setTopProgressClosing] = useState(false);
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
  const topProgressTimerRef = useRef<number | null>(null);
  const topProgressHideTimerRef = useRef<number | null>(null);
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
  const navigateToTargetRef = useRef<
    (
      rawTarget: string,
      options?: { skipNavigationPreflight?: boolean }
    ) => Promise<void> | void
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
    finishTopProgress();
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

  function clearTopProgressTimers() {
    if (topProgressTimerRef.current !== null) {
      window.clearInterval(topProgressTimerRef.current);
      topProgressTimerRef.current = null;
    }
    if (topProgressHideTimerRef.current !== null) {
      window.clearTimeout(topProgressHideTimerRef.current);
      topProgressHideTimerRef.current = null;
    }
  }

  function startTopProgress() {
    if (topProgressHideTimerRef.current !== null) {
      window.clearTimeout(topProgressHideTimerRef.current);
      topProgressHideTimerRef.current = null;
    }

    setTopProgressVisible(true);
    setTopProgressValue((current) =>
      current > 0 && current < 94 ? current : 12
    );

    if (topProgressTimerRef.current !== null) return;
    topProgressTimerRef.current = window.setInterval(() => {
      setTopProgressValue((current) => {
        if (current >= 92) return current;
        const step = current < 45 ? 8 : current < 75 ? 4 : 1.5;
        return Math.min(92, current + step);
      });
    }, TOP_PROGRESS_TICK_MS);
  }

  function finishTopProgress() {
    if (topProgressTimerRef.current !== null) {
      window.clearInterval(topProgressTimerRef.current);
      topProgressTimerRef.current = null;
    }

    setPageLoading(false);
    setTopProgressValue((current) => (current === 0 ? 0 : 100));
    if (topProgressHideTimerRef.current !== null) {
      window.clearTimeout(topProgressHideTimerRef.current);
    }
    // 进度条填满后先淡出整个容器，再移除 DOM
    topProgressHideTimerRef.current = window.setTimeout(() => {
      setTopProgressClosing(true);
      topProgressHideTimerRef.current = window.setTimeout(() => {
        setTopProgressVisible(false);
        setTopProgressValue(0);
        setTopProgressClosing(false);
        topProgressHideTimerRef.current = null;
      }, 180);
    }, TOP_PROGRESS_HIDE_MS);
  }

  // ====== 提取的 hooks ======

  // 浮动按钮拖拽
  const floatingDrag = useFloatingDrag();

  // 代理初始化（动态 import scramjet，并行启动）
  const { frameRef, createTabFrameRef } = useProxyInit({
    session,
    frameHostRef,
    initialTarget,
    advancedCompatibility,
    onUrlChange: createOnUrlChange({
      finishTopProgress,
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
      finishTopProgress();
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
    onNavigate: (url) => {
      navigateToTarget(url).catch((err) => console.warn("[Neuvillette] navigate failed:", err));
    },
    onFrameReady: async (frame) => {
      frame.frame.addEventListener("load", () => finishTopProgress());
      setMessage("");
      // 将初始 frame 注册为第一个标签页（不触发 onCreateFrame，frame 已存在）
      const initialId = tabManager.registerInitialTab(initialTarget);
      initialTabIdRef.current = initialId;
      isInitialLoadCompleteRef.current = true;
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

  useEffect(() => {
    writeToolbarCollapsedPreference(toolbarCollapsed);
  }, [toolbarCollapsed]);

  useEffect(() => {
    writeThemeModePreference(themeMode);
    applyThemeMode(themeMode);
  }, [themeMode]);

  useEffect(() => {
    if (advancedCompatibility.reducedMotion) {
      document.documentElement.dataset.reduceMotion = "";
    } else {
      delete document.documentElement.dataset.reduceMotion;
    }
  }, [advancedCompatibility.reducedMotion]);

  useEffect(() => {
    writeAdvancedCompatibilityPreference(advancedCompatibility);
    runNavigationPreflightRef.current =
      advancedCompatibility.navigationPreflight ||
      shouldRunNavigationPreflight(window.location.search);
  }, [advancedCompatibility]);

  // 清理所有计时器
  useEffect(() => {
    return () => {
      clearTopProgressTimers();
      if (toolbarCollapseTimerRef.current !== null) {
        window.clearTimeout(toolbarCollapseTimerRef.current);
        toolbarCollapseTimerRef.current = null;
      }
      if (floatingCloseTimerRef.current !== null) {
        window.clearTimeout(floatingCloseTimerRef.current);
      }
      if (starterCloseTimerRef.current !== null) {
        window.clearTimeout(starterCloseTimerRef.current);
      }
      if (surfaceCloseTimerRef.current !== null) {
        window.clearTimeout(surfaceCloseTimerRef.current);
      }
    };
  }, []);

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
        const activeFrame = tabManager.activeTab?.iframeElement;
        if (activeFrame && event.source !== activeFrame.contentWindow) {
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
        // 忽略空标题（about:blank 或卸载期间的滞后消息）
        const title = (data.title as string).trim();
        if (!title) return;

        const activeId = tabManager.activeTabId;
        if (activeId && tabManager.activeTab?.title !== title) {
          tabManager.updateTab(activeId, { title });
        }
        if (!showRakkoSearchHome) {
          document.title = title;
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
  const showRakkoSearchHome =
    authenticated &&
    ready &&
    !visibleFailureNotice &&
    !challengeInfo.isChallenge &&
    isRakkoSearchHomeUrl(currentUrl);
  const viewportSurface: ViewportSurface = !authenticated
    ? "auth"
    : proxyStatus === "loading"
      ? "loading"
      : proxyStatus === "error"
        ? "error"
        : visibleFailureNotice
          ? "failure"
          : challengeInfo.isChallenge
            ? "challenge"
            : showRakkoSearchHome
              ? "starter"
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

  // 缓存最后的 failure notice 用于离场动画期间显示
  if (visibleFailureNotice) lastFailureNoticeRef.current = visibleFailureNotice;

  // 表面离场动画：当 login-gate / challenge-state / proxy-failure-state 从可见变为不可见时，先播放离场动画再卸载 DOM
  const prevAuthRef = useRef(authenticated);
  const prevChallengeRef = useRef(challengeInfo.isChallenge);
  const prevFailureRef = useRef(Boolean(visibleFailureNotice));
  useEffect(() => {
    const wasAuth = prevAuthRef.current;
    const wasChallenge = prevChallengeRef.current;
    const wasFailure = prevFailureRef.current;
    prevAuthRef.current = authenticated;
    prevChallengeRef.current = challengeInfo.isChallenge;
    prevFailureRef.current = Boolean(visibleFailureNotice);

    let closingKey: "" | "login" | "challenge" | "failure" = "";
    if (wasAuth === false && authenticated === true) closingKey = "login";
    else if (wasChallenge === true && challengeInfo.isChallenge === false) closingKey = "challenge";
    else if (wasFailure === true && !visibleFailureNotice) closingKey = "failure";

    if (closingKey && !surfaceClosing) {
      setSurfaceClosing(closingKey);
      surfaceCloseTimerRef.current = window.setTimeout(() => {
        setSurfaceClosing("");
        surfaceCloseTimerRef.current = null;
      }, 200);
    }
  }, [authenticated, challengeInfo.isChallenge, visibleFailureNotice, surfaceClosing]);

  // 主页标题与地址栏：主页激活时统一替换为品牌信息
  useEffect(() => {
    if (showRakkoSearchHome) {
      document.title = PRODUCT_NAME;
      setAddress(HOME_DISPLAY_URL);
    } else {
      document.title = currentUrl
        ? domainLabel(currentUrl)
        : PRODUCT_NAME;
    }
    // 此 effect 仅响应主页进入/退出，不依赖 currentUrl 的连续变化，
    // 避免代理页面导航时频繁重写 document.title（页面自己的 <title> 已足够）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRakkoSearchHome]);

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
  const topbarClassName = toolbarClosing ? "topbar closing" : "topbar";
  const duckDuckGoFallbackLabel =
    challengeInfo.isChallenge && challengeInfo.searchTerm
      ? `Search with ${PRODUCT_NAME}`
      : `Open ${PRODUCT_NAME}`;
  const challengeDirectUrl = challengeInfo.originalUrl || currentUrl;

  async function handleLogin() {
    setMessage("");
    preserveProxyTargetForLogin(
      window.location.search,
      address === DEFAULT_PROXY_URL ? "" : address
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

    // 使用活跃标签的 frame controller 进行导航，而非始终使用初始帧。
    const activeController =
      tabManager.activeTab?.frameController ?? frameRef.current;
    if (!activeController) {
      setMessage("代理还在准备中");
      return;
    }

    startTopProgress();
    setPageLoading(true);

    const targetUrl = canonicalizeProxyTargetUrl(normalizeAddressInput(rawTarget));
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
          finishTopProgress();
          return;
        }
      }

      setFailureNotice(null);
      setMessage(validation.error);
      finishTopProgress();
      return;
    }

    addressEditingRef.current = false;
    setAddress(validation.normalizedUrl);
    setCurrentUrl(validation.normalizedUrl);
    replaceShellUrlTarget(validation.normalizedUrl);
    setFailureNotice(null);

    const isStarterHomeTarget = isRakkoSearchHomeUrl(validation.normalizedUrl);
    starterHomeActiveRef.current = isStarterHomeTarget;
    if (!isStarterHomeTarget) setInstantStarterHome(false);
    if (isStarterHomeTarget) {
      // 首页由 React 静态起始页接管，不打开 DuckDuckGo Lite 空首页，避免上游首页闪现。
      finishTopProgress();
      return;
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
        finishTopProgress();
        return;
      }

      if (!diagnosis.ok) {
        setMessage(diagnosis.error);
        finishTopProgress();
        return;
      }

      navigationUrl = diagnosis.url;
      setAddress(navigationUrl);
      setCurrentUrl(navigationUrl);
      replaceShellUrlTarget(navigationUrl);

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
  navigateToTargetRef.current = navigateToTarget;

  async function handleNavigate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await navigateToTarget(address);
  }

  async function handleDuckDuckGoFallback() {
    await navigateToTarget(challengeInfo.duckDuckGoUrl);
  }

  async function handleReset() {
    setFailureNotice(null);
    await navigateToTarget(DEFAULT_PROXY_URL);
  }

  async function handleSearchHome() {
    handleShowToolbar();
    setSettingsOpen(false);
    setFailureNotice(null);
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
      {authenticated && (topProgressVisible || topProgressClosing) ? (
        <div
          className={`top-progress${topProgressClosing ? " closing" : ""}`}
          role="progressbar"
          aria-label="页面加载进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(topProgressValue)}
        >
          <span
            style={{
              transform: `scaleX(${Math.max(topProgressValue, 4) / 100})`
            }}
          />
        </div>
      ) : null}

      {authenticated && !toolbarCollapsed && !hideToolbarForStarter ? (
        <header className={topbarClassName}>
          <TabBar />
          <form className="address-form" onSubmit={handleNavigate}>
            <button
              className="topbar-brand"
              type="button"
              title="回到搜索主页"
              aria-label="回到搜索主页"
              disabled={!ready}
              onClick={() => { handleSearchHome().catch((err) => console.warn("[Neuvillette] search home failed:", err)); }}
            >
              <Search size={17} aria-hidden="true" />
              <span>{PRODUCT_NAME}</span>
            </button>
            <button
              className="icon-button"
              type="button"
              title="返回"
              aria-label="返回"
              disabled={!ready}
              onClick={() => (tabManager.activeTab?.frameController ?? frameRef.current)?.back()}
            >
              <ArrowLeft size={17} aria-hidden="true" />
            </button>

            <AddressField
              address={address}
              currentUrl={currentUrl}
              pageTitle={tabManager.activeTab?.title || ""}
              addressEditingRef={addressEditingRef}
              onAddressChange={setAddress}
              placeholder={DEFAULT_PROXY_PLACEHOLDER}
              disabled={!authenticated}
            />
            <button
              className="icon-button tab-overview-btn"
              type="button"
              title="标签页总览"
              aria-label="标签页总览"
              disabled={!ready}
              onClick={() => tabManager.setTabOverviewOpen(true)}
            >
              <LayoutGrid size={17} aria-hidden="true" />
              {tabManager.tabs.length > 0 ? (
                <span className="tab-count-badge">
                  {tabManager.tabs.length}
                </span>
              ) : null}
            </button>
            <MoreMenu
              disabled={!ready}
              onReload={() => {
                const ctrl =
                  tabManager.activeTab?.frameController ?? frameRef.current;
                ctrl?.reload();
              }}
              onNavigate={(url) => {
                navigateToTarget(url).catch((err) => console.warn("[Neuvillette] RakkoSearch navigate failed:", err));
              }}
              onOpenSettings={() => {
                setSettingsNotice("");
                setSettingsOpen(true);
              }}
            />
            <button
              className="icon-button"
              type="button"
              title="收起顶栏"
              aria-label="收起顶栏"
              onClick={handleCollapseToolbar}
            >
              <PanelTopClose size={17} aria-hidden="true" />
            </button>
          </form>
        </header>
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
        {viewportTransition ? (
          <div
            key={viewportTransition.id}
            className="viewport-transition"
            data-from={viewportTransition.from}
            data-to={viewportTransition.to}
            aria-hidden="true"
          />
        ) : null}

        {authenticated && proxyStatus !== "error" && pageLoading ? (
          <LoadingSplash loadingUrl={currentUrl || address} />
        ) : null}

        {!authenticated || surfaceClosing === "login" ? (
          <div className={`login-gate${surfaceClosing === "login" ? " closing" : ""}`}>
            <h1>{PRODUCT_NAME}</h1>
            <p>{sessionLoading ? "正在读取登录状态" : "请登录后启动代理浏览器"}</p>
            {message ? <p className="login-message">{message}</p> : null}
            {!sessionLoading ? (
              <button
                className="login-button primary"
                type="button"
                onClick={handleLogin}
              >
                <LogIn size={16} aria-hidden="true" />
                登录
              </button>
            ) : null}
          </div>
        ) : null}

        {authenticated && (proxyStatus === "error" || surfaceClosing === "failure") ? (
          <ProxyFailureView
            notice={
              visibleFailureNotice ||
              initializationFailedNotice(message || "代理初始化失败")
            }
            closing={surfaceClosing === "failure"}
            onRetry={handleRetryFailure}
            onHome={handleFailureHome}
          />
        ) : null}

        {authenticated ? (
          <div
            className={!showRakkoSearchHome ? "frame-host active" : "frame-host"}
            ref={frameHostRef}
          />
        ) : null}

        {authenticated && proxyStatus !== "error" && (visibleFailureNotice || surfaceClosing === "failure") ? (
          <ProxyFailureView
            notice={visibleFailureNotice || lastFailureNoticeRef.current!}
            closing={surfaceClosing === "failure"}
            onRetry={handleRetryFailure}
            onHome={handleFailureHome}
          />
        ) : null}

        {authenticated && !visibleFailureNotice && (challengeInfo.isChallenge || surfaceClosing === "challenge") ? (
          <div className={`challenge-state${surfaceClosing === "challenge" ? " closing" : ""}`}>
            <AlertCircle size={28} aria-hidden="true" />
            <h1>Google 正在要求真人验证</h1>
            <p>
              代理内无法保证完成 reCAPTCHA，请直接打开目标站点完成验证。
            </p>
            <div className="challenge-actions">
              <a
                className="login-button primary"
                href={challengeDirectUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={16} aria-hidden="true" />
                直接打开
              </a>
              <button
                className="login-button"
                type="button"
                disabled={!ready}
                onClick={handleDuckDuckGoFallback}
              >
                <Search size={16} aria-hidden="true" />
                {duckDuckGoFallbackLabel}
              </button>
              <button
                className="login-button"
                type="button"
                disabled={!ready}
                onClick={handleReset}
              >
                <RotateCw size={16} aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>
        ) : null}

        {showRakkoSearchHome || starterClosing ? (
          <RakkoSearchHome
            disabled={!ready}
            skipIntro={instantStarterHome || isInitialLoadCompleteRef.current}
            closing={starterClosing}
            onBeforeNavigate={requestBrowserFullscreen}
            onSearch={navigateToTarget}
          />
        ) : null}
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
    </main>
    <TabOverview />
    </TabProvider>
    </ErrorBoundary>
  );
}
