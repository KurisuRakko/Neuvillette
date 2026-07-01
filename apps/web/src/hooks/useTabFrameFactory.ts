/**
 * useTabFrameFactory — 为新增标签页创建 frame 的工厂回调。
 *
 * 从 App.tsx 提取以减少主文件行数。封装 per-tab onUrlChange/onNavigate
 * 回调的创建逻辑，使新标签页能正确同步 URL 变化和导航请求。
 *
 * 使用 addressEditingRef 和 currentUrlRef（而非 state 值）避免每次
 * 地址栏键入都重建所有标签回调。
 */
import { useCallback, type RefObject } from "react";
import type { TabManager } from "./useTabManager";
import type { CreateTabFrameFn } from "./useProxyInit";
import type { CompatibilityIssue } from "../compatibility";
import type { ToastTrigger } from "../CompatibilityToast";
import {
  canonicalizeFrameReportedProxyUrl,
  getGoogleChallengeInfo,
  isInternalBrowserUrl,
  isRakkoSearchHomeUrl,
  replaceShellUrlTarget,
} from "../proxyUi";
import { displayTitleForPage } from "../pageTitle";
import { maybeTriggerCompatibilityToast } from "../useCompatibilityToast";

/**
 * 创建一个 onCreateFrame 回调，用于 useTabManager。
 *
 * 使用 tabManagerRef（mutable ref）而非直接传 tabManager 对象，
 * 以避免 useTabManager(tabManager) ← tabManager callback 的循环依赖。
 * tabManagerRef.current 在 useTabManager 返回后被填充。
 */
export function useTabFrameFactory({
  createTabFrameRef,
  frameHostRef,
  tabManagerRef,
  currentUrlRef,
  addressEditingRef,
  setCurrentUrl,
  setAddress,
  setMessage,
  toastTriggerRef,
  navigateToTargetFn,
}: {
  createTabFrameRef: RefObject<CreateTabFrameFn | null>;
  frameHostRef: RefObject<HTMLDivElement | null>;
  tabManagerRef: RefObject<TabManager | null>;
  currentUrlRef: RefObject<string>;
  addressEditingRef: RefObject<boolean>;
  setCurrentUrl: (u: string) => void;
  setAddress: (u: string) => void;
  setMessage: (m: string) => void;
  toastTriggerRef: RefObject<ToastTrigger>;
  navigateToTargetFn: (rawTarget: string) => Promise<void> | void;
}) {
  return useCallback(
    (tabId: string, url: string) => {
      const tm = tabManagerRef.current;
      if (!tm) return;

      const factory = createTabFrameRef.current;
      if (!factory || !frameHostRef.current) return;

      const frame = factory(
        frameHostRef.current,
        /* onUrlChange: 按标签过滤的被动 URL 同步 */
        (nextUrl: string) => {
          const canonical = canonicalizeFrameReportedProxyUrl(
            nextUrl,
            currentUrlRef.current || ""
          );
          // 跳过 about:blank 等内部 URL，防止标签挂起时覆盖真实地址
          if (!isInternalBrowserUrl(canonical)) {
            tm.updateTab(tabId, { url: canonical, isLoading: false });
          }
          if (tm.activeTabId === tabId) {
            setCurrentUrl(canonical);
            if (!getGoogleChallengeInfo(canonical).isChallenge) {
              replaceShellUrlTarget(canonical);
            }
            if (
              !addressEditingRef.current &&
              !getGoogleChallengeInfo(canonical).isChallenge
            ) {
              setAddress(canonical);
            }
          }
        },
        (msg: string, issue?: CompatibilityIssue) => {
          setMessage(msg);
          if (issue) {
            maybeTriggerCompatibilityToast(
              toastTriggerRef.current,
              msg,
              currentUrlRef.current
            );
          }
        },
        (navigateUrl: string) => {
          if (tm.activeTabId !== tabId) {
            tm.switchToTab(tabId);
          }
          void navigateToTargetFn(navigateUrl);
        }
      );

      tm.setTabFrame(tabId, frame.frame, {
        go: (u) => frame.go(String(u)),
        back: () => frame.back(),
        forward: () => frame.forward(),
        reload: () => frame.reload(),
      });
      if (isRakkoSearchHomeUrl(url)) {
        tm.updateTab(tabId, {
          title: displayTitleForPage("", url),
          isLoading: false,
        });
        return;
      }
      frame.go(url);
    },
    [
      createTabFrameRef,
      frameHostRef,
      tabManagerRef,
      currentUrlRef,
      addressEditingRef,
      setCurrentUrl,
      setAddress,
      setMessage,
      toastTriggerRef,
      navigateToTargetFn,
    ]
  );
}
