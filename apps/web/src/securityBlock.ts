import type { RefObject } from "react";
import type { TabManager } from "./hooks/useTabManager";
import { securityBlockedNotice, type ProxyFailureNotice } from "./proxyFailure";
import { replaceShellUrlTarget } from "./proxyUi";

type SecurityBlockPresentationInput = {
  url: string;
  addressEditingRef: RefObject<boolean>;
  starterHomeActiveRef: RefObject<boolean>;
  tabManager: TabManager;
  setInstantStarterHome: (value: boolean) => void;
  setAddress: (value: string) => void;
  setCurrentUrl: (value: string) => void;
  setFailureNotice: (notice: ProxyFailureNotice | null) => void;
  setMessage: (value: string) => void;
  finishLoadingFeedback: () => void;
};

export function showSecurityBlockedNavigation({
  url,
  addressEditingRef,
  starterHomeActiveRef,
  tabManager,
  setInstantStarterHome,
  setAddress,
  setCurrentUrl,
  setFailureNotice,
  setMessage,
  finishLoadingFeedback,
}: SecurityBlockPresentationInput): void {
  addressEditingRef.current = false;
  starterHomeActiveRef.current = false;
  setInstantStarterHome(false);
  setAddress(url);
  setCurrentUrl(url);
  replaceShellUrlTarget(url);
  setFailureNotice(securityBlockedNotice(url));
  setMessage("");
  finishLoadingFeedback();

  if (tabManager.activeTabId) {
    tabManager.updateTab(tabManager.activeTabId, {
      url,
      title: "链接已屏蔽",
      isLoading: false,
    });
  }
}
