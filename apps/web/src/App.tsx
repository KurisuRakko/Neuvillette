import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  AlertCircle,
  Lock,
  LogIn,
  Move,
  PanelTopClose,
  PanelTopOpen,
  RotateCw,
  Search,
  Settings,
} from "lucide-react";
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
import { AppSettingsPanel } from "./AppSettingsPanel";
import { PRODUCT_NAME } from "./branding";
import { useProxyInit, type ProxyStatus } from "./hooks/useProxyInit";
import { useFloatingDrag } from "./hooks/useFloatingDrag";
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
  createShellUrlForTarget,
  DEFAULT_PROXY_PLACEHOLDER,
  DEFAULT_PROXY_URL,
  consumePendingProxyTarget,
  getGoogleChallengeInfo,
  isRakkoSearchHomeUrl,
  normalizeAddressInput,
  readInitialTargetFromSearch,
  shouldRunNavigationPreflight,
  shouldSyncAddressFromFrame
} from "./proxyUi";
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

const TOOLBAR_COLLAPSE_ANIMATION_MS = 220;
const TOP_PROGRESS_TICK_MS = 260;
const TOP_PROGRESS_HIDE_MS = 260;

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

function replaceShellUrlTarget(targetUrl: string): void {
  if (window.location.pathname !== "/") return;
  if (getGoogleChallengeInfo(targetUrl).isChallenge) return;

  const nextShellUrl = createShellUrlForTarget(targetUrl, window.location.search);
  const currentShellUrl = `${window.location.pathname}${window.location.search}`;
  if (nextShellUrl === currentShellUrl) return;

  // 只同步地址栏里的启动参数，不触发页面跳转；刷新/热更新时就不会回到旧目标。
  window.history.replaceState(null, "", nextShellUrl);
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
  const [instantStarterHome, setInstantStarterHome] = useState(false);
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
  const topProgressTimerRef = useRef<number | null>(null);
  const topProgressHideTimerRef = useRef<number | null>(null);
  const currentUrlRef = useRef(currentUrl);
  currentUrlRef.current = currentUrl;
  const addressEditingRef = useRef(false);
  const starterHomeActiveRef = useRef(isRakkoSearchHomeUrl(initialTarget));
  const runNavigationPreflightRef = useRef(
    advancedCompatibility.navigationPreflight ||
      shouldRunNavigationPreflight(window.location.search)
  );
  const navigateToTargetRef = useRef<
    (rawTarget: string) => Promise<void> | void
  >(() => undefined);
  const { state: toastState, trigger: toastTrigger } = useCompatibilityToast();
  const toastTriggerRef = useRef<ToastTrigger>(toastTrigger);
  toastTriggerRef.current = toastTrigger;

  function clearRecoveredFailureNotice() {
    setFailureNotice((notice) => {
      if (!notice || notice.kind === "security_level_unsupported") {
        return notice;
      }
      return null;
    });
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

    setTopProgressValue((current) => (current === 0 ? 0 : 100));
    if (topProgressHideTimerRef.current !== null) {
      window.clearTimeout(topProgressHideTimerRef.current);
    }
    topProgressHideTimerRef.current = window.setTimeout(() => {
      setTopProgressVisible(false);
      setTopProgressValue(0);
      topProgressHideTimerRef.current = null;
    }, TOP_PROGRESS_HIDE_MS);
  }

  // ====== 提取的 hooks ======

  // 浮动按钮拖拽
  const floatingDrag = useFloatingDrag();

  // 代理初始化（动态 import scramjet，并行启动）
  const frameRef = useProxyInit({
    session,
    frameHostRef,
    initialTarget,
    advancedCompatibility,
    onUrlChange: (nextUrl) => {
      finishTopProgress();
      const canonicalUrl = canonicalizeFrameReportedProxyUrl(
        nextUrl,
        currentUrlRef.current || address
      );
      if (starterHomeActiveRef.current && !isRakkoSearchHomeUrl(canonicalUrl)) {
        // 起始页接管视图时，旧 iframe 可能还在汇报上一个页面的 URL，不能把顶栏重新顶出来。
        return;
      }
      if (canonicalUrl !== nextUrl) {
        frameRef.current?.go(canonicalUrl);
        setCurrentUrl(canonicalUrl);
        setAddress(canonicalUrl);
        replaceShellUrlTarget(canonicalUrl);
        return;
      }

      const challenge = getGoogleChallengeInfo(canonicalUrl);
      clearRecoveredFailureNotice();
      setCurrentUrl(canonicalUrl);
      if (!challenge.isChallenge) {
        replaceShellUrlTarget(canonicalUrl);
      }
      setMessage(
        challenge.isChallenge
          ? `Google 正在要求真人验证，建议回到 ${PRODUCT_NAME}`
          : ""
      );
      if (challenge.isChallenge) {
        triggerRakkoConnectToastForUrl(
          toastTriggerRef.current,
          canonicalUrl
        );
      }
      if (shouldSyncAddressFromFrame(addressEditingRef.current, canonicalUrl)) {
        setAddress(canonicalUrl);
      }
    },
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
      void navigateToTarget(url);
    },
    onFrameReady: async (frame) => {
      frame.frame.addEventListener("load", () => finishTopProgress());
      setMessage("");
      await navigateToTarget(initialTarget);
    },
    setProxyStatus,
    setFailureNotice,
    setMessage,
  });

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
    writeAdvancedCompatibilityPreference(advancedCompatibility);
    runNavigationPreflightRef.current =
      advancedCompatibility.navigationPreflight ||
      shouldRunNavigationPreflight(window.location.search);
  }, [advancedCompatibility]);

  useEffect(() => {
    return () => {
      if (toolbarCollapseTimerRef.current === null) return;
      window.clearTimeout(toolbarCollapseTimerRef.current);
      toolbarCollapseTimerRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      clearTopProgressTimers();
    };
  }, []);

  const resetPositionRef = useRef(floatingDrag.resetPosition);
  resetPositionRef.current = floatingDrag.resetPosition;

  useEffect(() => {
    function clampStoredPosition() {
      resetPositionRef.current();
    }

    window.addEventListener("resize", clampStoredPosition);
    return () => window.removeEventListener("resize", clampStoredPosition);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setSettingsOpen(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [settingsOpen]);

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
        void navigateToTarget(data.url);
      }

      if (data.type === "neuvillette:urlchange" && typeof data.url === "string") {
        const url = canonicalizeFrameReportedProxyUrl(
          data.url,
          currentUrlRef.current || address
        );
        if (starterHomeActiveRef.current && !isRakkoSearchHomeUrl(url)) {
          // 起始页显示期间忽略隐藏 iframe 的滞后地址同步。
          return;
        }
        if (url !== data.url) {
          void navigateToTarget(url);
          return;
        }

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
    }

    window.addEventListener("message", handleProxyMessage);
    return () => window.removeEventListener("message", handleProxyMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, proxyStatus]);

  if (isAuthCallback) {
    return <AuthCallbackPage />;
  }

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
  const hideToolbarForStarter = showRakkoSearchHome && !settingsOpen;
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

  async function navigateToTarget(rawTarget: string) {
    setMessage("");

    if (!session?.authenticated) {
      setMessage("请先登录");
      return;
    }

    if (!frameRef.current) {
      setMessage("代理还在准备中");
      return;
    }

    startTopProgress();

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
    if (runNavigationPreflightRef.current) {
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

    frameRef.current.go(navigationUrl);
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
    clearToolbarCollapseTimer();
    setToolbarClosing(false);
    setSettingsOpen(false);
    setToolbarCollapsed(false);
    setFailureNotice(null);
    setInstantStarterHome(true);
    await exitBrowserFullscreen();
    await handleReset();
  }

  async function handleRetryFailure() {
    const retryUrl = failureNotice?.url || currentUrl || address;
    setFailureNotice(null);
    await navigateToTarget(retryUrl);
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
      clearToolbarCollapseTimer();
      setToolbarClosing(false);
      setToolbarCollapsed(false);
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
    <main className={appShellClassName}>
      {authenticated && topProgressVisible ? (
        <div
          className="top-progress"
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
          <form className="address-form" onSubmit={handleNavigate}>
            <button
              className="topbar-brand"
              type="button"
              title="回到搜索主页"
              aria-label="回到搜索主页"
              disabled={!ready}
              onClick={() => void handleSearchHome()}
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
              onClick={() => frameRef.current?.back()}
            >
              <ArrowLeft size={17} aria-hidden="true" />
            </button>

            <label className="address-field">
              <Lock size={15} aria-hidden="true" />
              <input
                value={address}
                onFocus={() => {
                  addressEditingRef.current = true;
                }}
                onBlur={() => {
                  addressEditingRef.current = false;
                }}
                onChange={(event) => {
                  addressEditingRef.current = true;
                  setAddress(event.target.value);
                }}
                placeholder={DEFAULT_PROXY_PLACEHOLDER}
                spellCheck={false}
                disabled={!authenticated}
                aria-label="地址"
              />
            </label>
            <button
              className="icon-button"
              type="button"
              title="设置"
              aria-label="设置"
              aria-expanded={settingsOpen}
              onClick={() => {
                setSettingsNotice("");
                setSettingsOpen(true);
              }}
            >
              <Settings size={17} aria-hidden="true" />
            </button>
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
      ) : authenticated && toolbarCollapsed && !hideToolbarForStarter ? (
        <button
          ref={floatingControlRef}
          className={floatingDrag.floatingDragging ? "floating-control dragging" : "floating-control"}
          type="button"
          aria-label="展开顶栏"
          title="展开顶栏"
          style={{
            transform: `translate3d(${floatingDrag.floatingPosition.x}px, ${floatingDrag.floatingPosition.y}px, 0)`
          }}
          onPointerDown={floatingDrag.handlePointerDown}
          onPointerMove={floatingDrag.handlePointerMove}
          onPointerUp={floatingDrag.handlePointerEnd}
          onPointerCancel={floatingDrag.handlePointerEnd}
          onClick={handleFloatingClick}
        >
          <PanelTopOpen size={18} aria-hidden="true" />
          <Move size={11} aria-hidden="true" className="floating-grip" />
        </button>
      ) : null}

      <section className="viewport-shell" aria-label="代理浏览器">
        {!authenticated ? (
          <div className="login-gate">
            <div className="project-mark project-mark-large" aria-hidden="true">
              <span className="project-mark-stroke stroke-a" />
              <span className="project-mark-stroke stroke-b" />
              <span className="project-mark-stroke stroke-c" />
            </div>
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

        {authenticated && proxyStatus === "loading" ? (
          <div className="loading-state">
            <div className="project-mark" aria-hidden="true">
              <span className="project-mark-stroke stroke-a" />
              <span className="project-mark-stroke stroke-b" />
              <span className="project-mark-stroke stroke-c" />
            </div>
          </div>
        ) : null}

        {authenticated && proxyStatus === "error" ? (
          <ProxyFailureView
            notice={
              visibleFailureNotice ||
              initializationFailedNotice(message || "代理初始化失败")
            }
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

        {authenticated && proxyStatus !== "error" && visibleFailureNotice ? (
          <ProxyFailureView
            notice={visibleFailureNotice}
            onRetry={handleRetryFailure}
            onHome={handleFailureHome}
          />
        ) : null}

        {authenticated && !visibleFailureNotice && challengeInfo.isChallenge ? (
          <div className="challenge-state">
            <AlertCircle size={28} aria-hidden="true" />
            <h1>Google 正在要求真人验证</h1>
            <p>代理内可能无法完成 reCAPTCHA，建议回到 {PRODUCT_NAME}。</p>
            <div className="challenge-actions">
              <button
                className="login-button primary"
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

        {showRakkoSearchHome ? (
          <RakkoSearchHome
            disabled={!ready}
            skipIntro={instantStarterHome}
            onBeforeNavigate={requestBrowserFullscreen}
            onSearch={navigateToTarget}
          />
        ) : null}
      </section>

      {settingsOpen ? (
        <AppSettingsPanel
          session={session}
          sessionLoading={sessionLoading}
          authenticated={authenticated}
          ready={ready}
          settingsNotice={settingsNotice}
          message={message}
          themeMode={themeMode}
          toolbarCollapsed={toolbarCollapsed}
          advancedCompatibility={advancedCompatibility}
          onClose={() => setSettingsOpen(false)}
          onLogin={() => void handleLogin()}
          onLogout={() => void handleLogout()}
          onDefaultSearch={() => void handleDefaultSearchFromSettings()}
          onClearProxyData={() => void handleClearProxyData()}
          onThemeModeChange={handleThemeModeChange}
          onDefaultCollapsedChange={handleDefaultCollapsedChange}
          onResetFloatingControl={handleResetFloatingControl}
          onAdvancedCompatibilityChange={handleAdvancedCompatibilityChange}
        />
      ) : null}

      <CompatibilityToast
        state={toastState}
        onDismiss={toastTrigger.dismiss}
      />
    </main>
  );
}
