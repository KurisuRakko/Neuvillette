/**
 * TabContext — 多标签页 React Context。
 *
 * 提供 useTabContext() hook，暴露标签数组、活跃标签、
 * 以及 openTab / closeTab / switchToTab / updateTab 等操作方法。
 */
import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { type TabManager } from "./hooks/useTabManager";

const TabCtx = createContext<TabManager | null>(null);

export function TabProvider({
  value,
  children,
}: {
  value: TabManager;
  children: ReactNode;
}) {
  // 稳定引用：当 tabs 或 activeTabId 变化时自动更新 context value
  const stableValue = useMemo(
    () => value,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value.tabs, value.activeTabId, value.tabOverviewOpen]
  );
  return <TabCtx.Provider value={stableValue}>{children}</TabCtx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTabContext(): TabManager {
  const ctx = useContext(TabCtx);
  if (!ctx) {
    throw new Error("useTabContext must be used within a TabProvider");
  }
  return ctx;
}
