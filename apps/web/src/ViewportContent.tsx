/**
 * ViewportContent — 浏览器视口内容层。
 *
 * 包含代理 iframe host、登录门、错误/失败覆盖层、
 * Google 验证挑战、起始页、加载动画和页面内查找。
 */
import { type RefObject } from "react";
import {
  AlertCircle,
  ExternalLink,
  LogIn,
  RotateCw,
  Search,
} from "lucide-react";
import { PRODUCT_NAME } from "./branding";
import type { GoogleChallengeInfo } from "./proxyUi";
import { ProxyFailureView } from "./ProxyFailureView";
import { LoadingSplash } from "./LoadingSplash";
import { RakkoSearchHome } from "./RakkoSearchHome";
import { FindInPage, type GetActiveIframeFn } from "./FindInPage";
import {
  initializationFailedNotice,
  type ProxyFailureNotice,
} from "./proxyFailure";
import type { ViewportSurface } from "./hooks/useViewportTransition";
import { requestBrowserFullscreen } from "./fullscreen";

export type ViewportContentProps = {
  viewportSurface: ViewportSurface;
  viewportSurfaceKey: string;
  viewportTransition: { id: number; from: ViewportSurface; to: ViewportSurface } | null;
  authenticated: boolean;
  sessionLoading: boolean;
  ready: boolean;
  proxyStatus: string;
  pageLoading: boolean;
  message: string;
  address: string;
  currentUrl: string;

  visibleFailureNotice: ProxyFailureNotice | null;
  lastFailureNoticeRef: RefObject<ProxyFailureNotice | null>;
  surfaceClosing: "" | "login" | "challenge" | "failure";

  challengeInfo: GoogleChallengeInfo;
  challengeDirectUrl: string;
  duckDuckGoFallbackLabel: string;

  showRakkoSearchHome: boolean;
  starterClosing: boolean;
  instantStarterHome: boolean;
  isInitialLoadCompleteRef: RefObject<boolean>;

  frameHostRef: RefObject<HTMLDivElement | null>;
  getActiveIframeRef: RefObject<GetActiveIframeFn | null>;

  onLogin: () => void;
  onRetryFailure: () => void;
  onFailureHome: () => void;
  onReset: () => void;
  onDuckDuckGoFallback: () => void;
  onSearchHome: () => void;
  onNavigate: (url: string) => void;
};

export function ViewportContent({
  viewportTransition,
  authenticated,
  sessionLoading,
  ready,
  proxyStatus,
  pageLoading,
  message,
  address,
  currentUrl,
  visibleFailureNotice,
  lastFailureNoticeRef,
  surfaceClosing,
  challengeInfo,
  challengeDirectUrl,
  duckDuckGoFallbackLabel,
  showRakkoSearchHome,
  starterClosing,
  instantStarterHome,
  isInitialLoadCompleteRef,
  frameHostRef,
  getActiveIframeRef,
  onLogin,
  onRetryFailure,
  onFailureHome,
  onReset,
  onDuckDuckGoFallback,
  onSearchHome,
  onNavigate,
}: ViewportContentProps) {
  const showFailureOverlay =
    authenticated &&
    proxyStatus !== "error" &&
    (visibleFailureNotice || surfaceClosing === "failure");

  return (
    <>
      {viewportTransition ? (
        <div
          key={viewportTransition.id}
          className="viewport-transition"
          data-from={viewportTransition.from}
          data-to={viewportTransition.to}
          aria-hidden="true"
        />
      ) : null}

      {authenticated && proxyStatus !== "error" && pageLoading && !showRakkoSearchHome ? (
        <LoadingSplash loadingUrl={currentUrl || address} />
      ) : null}

      {/* 登录门 */}
      {!authenticated || surfaceClosing === "login" ? (
        <div className={`login-gate${surfaceClosing === "login" ? " closing" : ""}`}>
          <h1>{PRODUCT_NAME}</h1>
          <p>{sessionLoading ? "正在读取登录状态" : "Discover. Innovate. Implementation."}</p>
          {message ? <p className="login-message">{message}</p> : null}
          {!sessionLoading ? (
            <button
              className="login-button primary"
              type="button"
              onClick={onLogin}
            >
              <LogIn size={16} aria-hidden="true" />
              登录
            </button>
          ) : null}
        </div>
      ) : null}

      {/* 代理初始化错误 */}
      {authenticated && proxyStatus === "error" ? (
        <ProxyFailureView
          notice={visibleFailureNotice || initializationFailedNotice(message)}
          closing={false}
          onRetry={onRetryFailure}
          onHome={onFailureHome}
        />
      ) : null}

      {/* iframe host */}
      {authenticated ? (
        <div
          className={!showRakkoSearchHome ? "frame-host active" : "frame-host"}
          ref={frameHostRef}
        />
      ) : null}

      {/* 代理失败覆盖层（非初始化错误） */}
      {showFailureOverlay ? (
        <ProxyFailureView
          notice={visibleFailureNotice || lastFailureNoticeRef.current!}
          closing={surfaceClosing === "failure"}
          onRetry={onRetryFailure}
          onHome={onFailureHome}
        />
      ) : null}

      {/* Google 验证挑战 */}
      {authenticated && !visibleFailureNotice && (challengeInfo.isChallenge || surfaceClosing === "challenge") ? (
        <div className={`challenge-state${surfaceClosing === "challenge" ? " closing" : ""}`}>
          <AlertCircle size={28} aria-hidden="true" />
          <h1>Google 正在要求真人验证</h1>
          <p>代理内无法保证完成 reCAPTCHA，请直接打开目标站点完成验证。</p>
          <div className="challenge-actions">
            <a className="login-button primary" href={challengeDirectUrl} target="_blank" rel="noreferrer">
              <ExternalLink size={16} aria-hidden="true" />
              直接打开
            </a>
            <button className="login-button" type="button" disabled={!ready} onClick={onDuckDuckGoFallback}>
              <Search size={16} aria-hidden="true" />
              {duckDuckGoFallbackLabel}
            </button>
            <button className="login-button" type="button" disabled={!ready} onClick={onReset}>
              <RotateCw size={16} aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>
      ) : null}

      {/* 起始页 */}
      {showRakkoSearchHome || starterClosing ? (
        <RakkoSearchHome
          disabled={!ready}
          skipIntro={instantStarterHome || isInitialLoadCompleteRef.current}
          closing={starterClosing}
          onBeforeNavigate={requestBrowserFullscreen}
          onSearch={onNavigate}
        />
      ) : null}

      {/* 页面内查找 */}
      {authenticated && proxyStatus !== "error" && !showRakkoSearchHome ? (
        <FindInPage getActiveIframeRef={getActiveIframeRef} />
      ) : null}
    </>
  );
}
