/**
 * useTabKeyboardShortcuts — 标签页全局键盘快捷键。
 *
 * 快捷键：
 *   Ctrl/Cmd+T      → 新建标签页
 *   Ctrl/Cmd+W      → 关闭当前标签
 *   Ctrl+Tab        → 下一个标签
 *   Ctrl+Shift+Tab  → 上一个标签
 *   Ctrl/Cmd+P      → 打印当前页面
 *   Ctrl/Cmd+[1-8]  → 切换到第 N 个标签
 *
 * 通过 App 已创建的 TabManager 挂载快捷键，避免 Provider 初始化前读取 Context。
 */
import { useEffect } from "react";
import type { TabManager } from "./useTabManager";
import { DEFAULT_PROXY_URL } from "../proxyUi";

export function useTabKeyboardShortcuts(tabManager: TabManager): void {
  const { tabs, activeTabId, activeTab, openTab, closeTab, switchToTab } = tabManager;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isCtrlOrCmd = event.ctrlKey || event.metaKey;
      const isShift = event.shiftKey;
      const isAlt = event.altKey;

      // 如果输入框有焦点，不拦截 Ctrl+W/T 等快捷键
      const tag = (event.target as HTMLElement)?.tagName;
      const isInputFocused =
        tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      // Ctrl+T / Cmd+T — 新建标签页
      if (isCtrlOrCmd && !isShift && !isAlt && event.key === "t") {
        if (isInputFocused) return;
        event.preventDefault();
        openTab(DEFAULT_PROXY_URL);
        return;
      }

      // Ctrl+W / Cmd+W — 关闭当前标签
      if (isCtrlOrCmd && !isShift && !isAlt && event.key === "w") {
        if (isInputFocused) return;
        event.preventDefault();
        if (activeTabId) closeTab(activeTabId);
        return;
      }

      // Ctrl+Tab — 下一个标签
      if (isCtrlOrCmd && !isAlt && event.key === "Tab" && !isShift) {
        if (isInputFocused) return;
        event.preventDefault();
        if (tabs.length < 2) return;
        const currentIdx = tabs.findIndex((t) => t.id === activeTabId);
        const nextIdx = (currentIdx + 1) % tabs.length;
        switchToTab(tabs[nextIdx].id);
        return;
      }

      // Ctrl+Shift+Tab — 上一个标签
      if (isCtrlOrCmd && !isAlt && event.key === "Tab" && isShift) {
        if (isInputFocused) return;
        event.preventDefault();
        if (tabs.length < 2) return;
        const currentIdx = tabs.findIndex((t) => t.id === activeTabId);
        const prevIdx = (currentIdx - 1 + tabs.length) % tabs.length;
        switchToTab(tabs[prevIdx].id);
        return;
      }

      // Ctrl/Cmd+P — 打印
      if (isCtrlOrCmd && !isShift && !isAlt && event.key === "p") {
        if (isInputFocused) return;
        event.preventDefault();
        activeTab?.iframeElement?.contentWindow?.print();
        return;
      }

      // Ctrl/Cmd+[1-8] — 按序号选择标签
      if (isCtrlOrCmd && !isShift && !isAlt && /^[1-8]$/.test(event.key)) {
        if (isInputFocused) return;
        event.preventDefault();
        const idx = parseInt(event.key, 10) - 1;
        if (idx < tabs.length) {
          switchToTab(tabs[idx].id);
        }
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [tabs, activeTabId, activeTab, openTab, closeTab, switchToTab]);
}
