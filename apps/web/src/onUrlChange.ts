/**
 * createOnUrlChange — 创建被动 URL 同步回调，从 App.tsx 提取以控制文件行数。
 *
 * 此回调仅负责将 iframe 上报的 URL 变化同步到壳层状态（地址栏、currentUrl、
 * history.replaceState），不触发 iframe 导航。iframe 的主动导航由
 * navigateToTarget()（地址栏提交、neuvillette:navigate 等）负责。
 *
 * 多标签模式下：始终更新对应 tab 的 url/title，但仅当该 tab 为活跃标签时
 * 才更新全局地址栏和 shell URL。
 */
import type { RefObject } from "react";
import { type ToastTrigger } from "./CompatibilityToast";
import {
  canonicalizeFrameReportedProxyUrl,
  getGoogleChallengeInfo,
  isInternalBrowserUrl,
  isRakkoSearchHomeUrl,
  replaceShellUrlTarget,
  shouldSyncAddressFromFrame,
} from "./proxyUi";
import { PRODUCT_NAME } from "./branding";
import { triggerRakkoConnectToastForUrl } from "./useCompatibilityToast";

export function createOnUrlChange({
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
  isTabActive,
  onTabUpdate,
}: {
  finishTopProgress: () => void;
  currentUrlRef: RefObject<string>;
  address: string;
  starterHomeActiveRef: RefObject<boolean>;
  setCurrentUrl: (u: string) => void;
  setAddress: (u: string) => void;
  setMessage: (m: string) => void;
  clearRecoveredFailureNotice: () => void;
  toastTriggerRef: RefObject<ToastTrigger>;
  addressEditingRef: RefObject<boolean>;
  /** 多标签：检查当前 tab 是否为活跃标签 */
  isTabActive?: () => boolean;
  /** 多标签：始终更新对应 tab 的自身状态 */
  onTabUpdate?: (patch: { url?: string; title?: string }) => void;
}) {
  return (nextUrl: string) => {
    finishTopProgress();
    const canonicalUrl = canonicalizeFrameReportedProxyUrl(
      nextUrl,
      currentUrlRef.current || address
    );
    if (starterHomeActiveRef.current && !isRakkoSearchHomeUrl(canonicalUrl)) {
      return;
    }

    // 始终更新 tab 自身状态（多标签模式），无论该 tab 是否活跃。
    // 但跳过 about:blank / data: / blob: 等内部 URL，防止标签挂起时覆盖真实地址。
    if (!isInternalBrowserUrl(canonicalUrl)) {
      onTabUpdate?.({ url: canonicalUrl });
    }

    // 非活跃标签：不更新全局地址栏和 shell URL。
    if (isTabActive && !isTabActive()) {
      return;
    }

    // 状态级去重：规范化后的 URL 与当前 URL 相同时，只处理进度条和 challenge toast，
    // 不重复写 state，避免无意义的 React 重渲染和 history 条目堆积。
    if (canonicalUrl === currentUrlRef.current) {
      const challenge = getGoogleChallengeInfo(canonicalUrl);
      if (challenge.isChallenge) {
        setMessage(
          `Google 正在要求真人验证，建议回到 ${PRODUCT_NAME}`
        );
        triggerRakkoConnectToastForUrl(toastTriggerRef.current, canonicalUrl);
      }
      return;
    }

    // 被动同步：站点内部 history.pushState/replaceState 或 iframe onload 上报的
    // URL 变化只同步壳层状态（地址栏、currentUrl、history.replaceState），
    // 不调用 frame.go() 或 navigateToTarget()，避免把目标站自己的 SPA 路由变化
    // 变成代理层重新导航，从而形成自动刷新循环。
    clearRecoveredFailureNotice();
    setCurrentUrl(canonicalUrl);

    const challenge = getGoogleChallengeInfo(canonicalUrl);
    if (!challenge.isChallenge) {
      replaceShellUrlTarget(canonicalUrl);
    }
    setMessage(
      challenge.isChallenge
        ? `Google 正在要求真人验证，建议回到 ${PRODUCT_NAME}`
        : ""
    );
    if (challenge.isChallenge) {
      triggerRakkoConnectToastForUrl(toastTriggerRef.current, canonicalUrl);
    }
    if (shouldSyncAddressFromFrame(addressEditingRef.current, canonicalUrl)) {
      setAddress(canonicalUrl);
    }
  };
}
