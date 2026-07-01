import { useEffect, useRef, type RefObject } from "react";
import { PRODUCT_NAME } from "./branding";
import { displayTitleForPage } from "./pageTitle";
import { shouldRunNavigationPreflight } from "./proxyUi";
import {
  themeAttributeForMode,
  writeAdvancedCompatibilityPreference,
  writeThemeModePreference,
  writeToolbarCollapsedPreference,
  type AdvancedCompatibilityPreferences,
  type ThemeMode,
} from "./uiPreferences";
import type { Tab } from "./types";

export type SurfaceClosingKey = "" | "login" | "challenge" | "failure";

function applyThemeMode(mode: ThemeMode): void {
  const themeAttribute = themeAttributeForMode(mode);
  if (themeAttribute) {
    document.documentElement.dataset.theme = themeAttribute;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

export async function exitBrowserFullscreen(): Promise<void> {
  if (!document.fullscreenElement) return;
  if (typeof document.exitFullscreen !== "function") return;
  // 回主页时尝试退出浏览器全屏；失败也继续回到搜索主页。
  await document.exitFullscreen().catch(() => undefined);
}

export function useAppPreferenceEffects({
  toolbarCollapsed,
  themeMode,
  advancedCompatibility,
  runNavigationPreflightRef,
}: {
  toolbarCollapsed: boolean;
  themeMode: ThemeMode;
  advancedCompatibility: AdvancedCompatibilityPreferences;
  runNavigationPreflightRef: RefObject<boolean>;
}): void {
  useEffect(() => writeToolbarCollapsedPreference(toolbarCollapsed), [toolbarCollapsed]);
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
  }, [advancedCompatibility, runNavigationPreflightRef]);
}

export function useTimerCleanup(
  timerRefs: Array<RefObject<number | null>>
): void {
  useEffect(() => {
    return () => {
      for (const timerRef of timerRefs) {
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      }
    };
  }, timerRefs);
}

export function useSurfaceClosingEffect({
  authenticated,
  challengeActive,
  failureVisible,
  surfaceClosing,
  setSurfaceClosing,
  surfaceCloseTimerRef,
}: {
  authenticated: boolean;
  challengeActive: boolean;
  failureVisible: boolean;
  surfaceClosing: SurfaceClosingKey;
  setSurfaceClosing: (value: SurfaceClosingKey) => void;
  surfaceCloseTimerRef: RefObject<number | null>;
}): void {
  const prevAuthRef = useRef(authenticated);
  const prevChallengeRef = useRef(challengeActive);
  const prevFailureRef = useRef(failureVisible);
  useEffect(() => {
    const wasAuth = prevAuthRef.current;
    const wasChallenge = prevChallengeRef.current;
    const wasFailure = prevFailureRef.current;
    prevAuthRef.current = authenticated;
    prevChallengeRef.current = challengeActive;
    prevFailureRef.current = failureVisible;
    let closingKey: SurfaceClosingKey = "";
    if (wasAuth === false && authenticated === true) closingKey = "login";
    else if (wasChallenge === true && challengeActive === false) closingKey = "challenge";
    else if (wasFailure === true && !failureVisible) closingKey = "failure";
    if (closingKey && !surfaceClosing) {
      setSurfaceClosing(closingKey);
      surfaceCloseTimerRef.current = window.setTimeout(() => {
        setSurfaceClosing("");
        surfaceCloseTimerRef.current = null;
      }, 200);
    }
  }, [
    authenticated,
    challengeActive,
    failureVisible,
    surfaceClosing,
    setSurfaceClosing,
    surfaceCloseTimerRef,
  ]);
}

export function useAppTitleSync({
  showRakkoSearchHome,
  activeTab,
  currentUrl,
  address,
  homeDisplayUrl,
  setAddress,
  finishLoadingFeedback,
}: {
  showRakkoSearchHome: boolean;
  activeTab: Tab | null;
  currentUrl: string;
  address: string;
  homeDisplayUrl: string;
  setAddress: (value: string) => void;
  finishLoadingFeedback: () => void;
}): void {
  const finishLoadingFeedbackRef = useRef(finishLoadingFeedback);
  finishLoadingFeedbackRef.current = finishLoadingFeedback;
  useEffect(() => {
    const shellTitle = displayTitleForPage(
      activeTab?.title,
      activeTab?.url || currentUrl || address
    );
    if (showRakkoSearchHome) {
      finishLoadingFeedbackRef.current();
      document.title = PRODUCT_NAME;
      setAddress(homeDisplayUrl);
      return;
    }
    document.title = shellTitle;
  }, [
    showRakkoSearchHome,
    activeTab?.title,
    activeTab?.url,
    currentUrl,
    address,
    homeDisplayUrl,
    setAddress,
  ]);
}
