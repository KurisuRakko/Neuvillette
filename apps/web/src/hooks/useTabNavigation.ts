/**
 * useTabNavigation — 提取自 App.tsx navigateToTarget 的标签页导航逻辑。
 *
 * 处理 URL 验证、诊断、iframe 导航等完整流程，
 * 接受 session 和诊断依赖，返回 (tabId, url) => Promise<void>。
 */
import { useCallback } from "react";
import type { SessionResponse, Tab } from "../types";
import {
  diagnoseTargetUrl,
  validateTargetUrl,
} from "../api";
import {
  formatCompatibilityMessage,
  mapPreflightRiskCodeToKind,
} from "../compatibility";
import {
  maybeTriggerCompatibilityToast,
} from "../useCompatibilityToast";
import type { ToastTrigger } from "../CompatibilityToast";
import {
  canonicalizeProxyTargetUrl,
  isRakkoSearchHomeUrl,
  normalizeAddressInput,
  replaceShellUrlTarget,
} from "../proxyUi";
import {
  failureNoticeFromDiagnose,
  type ProxyFailureNotice,
} from "../proxyFailure";

export type TabNavigationDeps = {
  session: SessionResponse | null;
  updateTab: (id: string, patch: Partial<Tab>) => void;
  setAddress: (url: string) => void;
  setCurrentUrl: (url: string) => void;
  setMessage: (msg: string) => void;
  setFailureNotice: (notice: ProxyFailureNotice | null) => void;
  finishTopProgress: () => void;
  startTopProgress: () => void;
  toastTriggerRef: React.RefObject<ToastTrigger>;
  addressEditingRef: React.RefObject<boolean>;
  starterHomeActiveRef: React.RefObject<boolean>;
  runNavigationPreflightRef: React.RefObject<boolean>;
  setInstantStarterHome: (v: boolean) => void;
};

export function useTabNavigation(deps: TabNavigationDeps) {
  const {
    session,
    updateTab,
    setAddress,
    setCurrentUrl,
    setMessage,
    setFailureNotice,
    finishTopProgress,
    startTopProgress,
    toastTriggerRef,
    addressEditingRef,
    starterHomeActiveRef,
    runNavigationPreflightRef,
    setInstantStarterHome,
  } = deps;

  return useCallback(
    async (
      tabId: string,
      rawTarget: string,
      frameGo: (url: string) => void
    ) => {
      setMessage("");

      if (!session?.authenticated) {
        setMessage("请先登录");
        return;
      }

      startTopProgress();

      const targetUrl = canonicalizeProxyTargetUrl(
        normalizeAddressInput(rawTarget)
      );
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
            updateTab(tabId, {
              url: failureFromDiagnosis.url || targetUrl,
              isLoading: false,
            });
            setFailureNotice(failureFromDiagnosis);
            setMessage("");
            finishTopProgress();
            return;
          }
        }

        setFailureNotice(null);
        setMessage(validation.error);
        updateTab(tabId, { isLoading: false });
        finishTopProgress();
        return;
      }

      addressEditingRef.current = false;
      setAddress(validation.normalizedUrl);
      setCurrentUrl(validation.normalizedUrl);
      replaceShellUrlTarget(validation.normalizedUrl);
      setFailureNotice(null);
      updateTab(tabId, {
        url: validation.normalizedUrl,
        isLoading: false,
      });

      const isStarterHomeTarget = isRakkoSearchHomeUrl(
        validation.normalizedUrl
      );
      starterHomeActiveRef.current = isStarterHomeTarget;
      if (!isStarterHomeTarget) setInstantStarterHome(false);
      if (isStarterHomeTarget) {
        finishTopProgress();
        return;
      }

      let navigationUrl = validation.normalizedUrl;
      if (
        runNavigationPreflightRef.current
      ) {
        const diagnosis = await diagnoseTargetUrl(validation.normalizedUrl);
        const failureFromDiagnosis = failureNoticeFromDiagnose(
          diagnosis,
          validation.normalizedUrl
        );
        if (failureFromDiagnosis) {
          setAddress(failureFromDiagnosis.url || validation.normalizedUrl);
          setCurrentUrl(failureFromDiagnosis.url || validation.normalizedUrl);
          updateTab(tabId, {
            url: failureFromDiagnosis.url || validation.normalizedUrl,
            isLoading: false,
          });
          setFailureNotice(failureFromDiagnosis);
          setMessage("");
          finishTopProgress();
          return;
        }

        if (!diagnosis.ok) {
          setMessage(diagnosis.error);
          updateTab(tabId, { isLoading: false });
          finishTopProgress();
          return;
        }

        navigationUrl = diagnosis.url;
        setAddress(navigationUrl);
        setCurrentUrl(navigationUrl);
        replaceShellUrlTarget(navigationUrl);
        updateTab(tabId, { url: navigationUrl, isLoading: false });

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

      frameGo(navigationUrl);
    },
    [
      session,
      updateTab,
      setAddress,
      setCurrentUrl,
      setMessage,
      setFailureNotice,
      finishTopProgress,
      startTopProgress,
      toastTriggerRef,
      addressEditingRef,
      starterHomeActiveRef,
      runNavigationPreflightRef,
      setInstantStarterHome,
    ]
  );
}
