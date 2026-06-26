/**
 * useTabManager — 多标签页核心状态机。
 *
 * 管理标签页数组和活跃标签切换，不包含 UI 渲染逻辑。
 * 由 TabContext 包装后提供给整个应用。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Tab } from "../types";
import { DEFAULT_PROXY_URL } from "../proxyUi";

const MAX_TABS = 8;

function generateTabId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyTab(id: string): Tab {
  return {
    id,
    url: "",
    title: "",
    isActive: false,
    isLoading: true,
    canGoBack: false,
    canGoForward: false,
    iframeElement: null,
    frameController: null,
  };
}

/** 标签可见性管理：通过 CSS class 而非 inline style，避免 React 状态更新覆盖 DOM 操作。 */
function setFrameVisible(frame: HTMLIFrameElement): void {
  frame.classList.remove("tab-frame-hidden");
}

function setFrameHidden(frame: HTMLIFrameElement): void {
  frame.classList.add("tab-frame-hidden");
}

/**
 * 挂起后台标签页的 iframe：导航到 about:blank 释放 JS 堆和网络资源。
 * display:none 只是视觉隐藏，无法阻止站点 JS、Service Worker、定时器等继续运行；
 * 多个 iframe 同时运行会迅速耗尽内存导致卡死。
 */
function suspendFrame(tab: Tab): void {
  if (!tab.iframeElement) return;
  // 仅挂起已加载过真实页面的标签；url 为空说明 tab 刚创建还没导航过。
  if (!tab.url || tab.url === "about:blank") return;
  try {
    tab.iframeElement.src = "about:blank";
  } catch {
    // 跨域限制可能在极端情况下阻止 src 写入，静默忽略。
  }
}

/**
 * 恢复后台标签页的 iframe：从 about:blank 导航回保存的 URL。
 * 使用 Scramjet frameController.go() 而非直接设置 src，确保走代理通道。
 */
function resumeFrame(tab: Tab): void {
  if (!tab.iframeElement || !tab.frameController) return;
  if (!tab.url || tab.url === "about:blank") return;
  try {
    tab.frameController.go(tab.url);
  } catch {
    // frameController 可能因 Scramjet 状态异常而失败，静默忽略。
  }
}

export type TabManager = {
  tabs: Tab[];
  activeTabId: string | null;
  activeTab: Tab | null;
  openTab: (url: string) => string;
  closeTab: (id: string) => void;
  switchToTab: (id: string) => void;
  updateTab: (id: string, patch: Partial<Tab>) => void;
  setTabFrame: (
    id: string,
    iframeElement: HTMLIFrameElement,
    frameController: Tab["frameController"]
  ) => void;
  /** 注册初始标签页（不触发 onCreateFrame，因为 frame 已由 useProxyInit 创建） */
  registerInitialTab: (url: string) => string;
  tabOverviewOpen: boolean;
  setTabOverviewOpen: (open: boolean) => void;
};

export function useTabManager(
  onCreateFrame: (tabId: string, url: string) => void,
  onActiveTabSwitch?: (tab: Tab) => void,
): TabManager {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [tabOverviewOpen, setTabOverviewOpen] = useState(false);
  // 防止异步 callback 内的 setTabs 使用旧闭包
  const tabsRef = useRef(tabs);
  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);
  // onActiveTabSwitch 同样需要 ref 避免闭包过期
  const onActiveTabSwitchRef = useRef(onActiveTabSwitch);
  onActiveTabSwitchRef.current = onActiveTabSwitch;

  const activeTab =
    tabs.find((t) => t.id === activeTabId) ?? null;

  const openTab = useCallback(
    (url: string): string => {
      if (tabsRef.current.length >= MAX_TABS) {
        return "";
      }

      const id = generateTabId();
      const tab: Tab = { ...createEmptyTab(id), url, isActive: true };

      setTabs((prev) => {
        const deactivated = prev.map((t) => {
          if (t.isActive) {
            // 挂起旧活跃标签的 iframe 以释放资源
            if (t.iframeElement) setFrameHidden(t.iframeElement);
            suspendFrame(t);
            return { ...t, isActive: false };
          }
          return t;
        });
        return [...deactivated, tab];
      });
      setActiveTabId(id);

      // 通知外部创建 iframe 并导航（异步，不阻塞状态更新）
      onCreateFrame(id, url);
      return id;
    },
    [onCreateFrame]
  );

  const closeTab = useCallback(
    (id: string) => {
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === id);
        if (idx === -1) return prev;

        const removed = prev[idx];
        const remaining = prev.filter((t) => t.id !== id);

        // 隐藏被关闭标签的 iframe
        if (removed.iframeElement) {
          setFrameHidden(removed.iframeElement);
        }

        // 如果关闭的是活跃标签，激活相邻标签
        if (removed.isActive && remaining.length > 0) {
          // 优先右侧邻居，否则左侧
          const nextActiveIdx = Math.min(idx, remaining.length - 1);
          remaining[nextActiveIdx] = {
            ...remaining[nextActiveIdx],
            isActive: true,
          };
          const nextActive = remaining[nextActiveIdx];
          // 显示新活跃标签的 iframe
          if (nextActive.iframeElement) {
            setFrameVisible(nextActive.iframeElement);
          }
          // 恢复可能已被挂起的后台标签 iframe
          if (nextActive.iframeElement && nextActive.frameController) {
            resumeFrame(nextActive);
          }
          setActiveTabId(nextActive.id);
          // 通知外部更新地址栏等
          onActiveTabSwitchRef.current?.(nextActive);
        } else if (remaining.length === 0) {
          // 最后一个标签关闭：打开默认首页
          setActiveTabId(null);
          // 延迟一帧调用 openTab 避免 setState 嵌套
          setTimeout(() => {
            const newId = openTab(DEFAULT_PROXY_URL);
            if (!newId) {
              // openTab 失败（如超过上限），直接刷新回到稳定状态
              window.location.reload();
            }
          }, 0);
        }

        return remaining;
      });
    },
    [openTab]
  );

  const switchToTab = useCallback((id: string) => {
    setTabs((prev) => {
      const target = prev.find((t) => t.id === id);
      if (!target || target.isActive) return prev;

      // 记录旧活跃标签，用于挂起和恢复
      const oldActive = prev.find((t) => t.isActive) ?? null;

      const next = prev.map((t) => {
        if (t.id === id) {
          // 显示新活跃标签的 iframe
          if (t.iframeElement) setFrameVisible(t.iframeElement);
          return { ...t, isActive: true };
        }
        if (t.isActive) {
          // 隐藏并挂起旧活跃标签的 iframe
          if (t.iframeElement) {
            setFrameHidden(t.iframeElement);
          }
          return { ...t, isActive: false };
        }
        return t;
      });

      // 挂起旧标签并恢复新标签：挂起释放内存，恢复走代理通道。
      // DOM 操作在 setState updater 内同步执行，避免 React 批量更新延迟导致 iframe 状态不一致。
      if (oldActive) {
        suspendFrame(oldActive);
      }
      if (target.iframeElement && target.frameController) {
        resumeFrame(target);
      }

      // 通知外部更新地址栏（使用更新后的 tab 数据）
      const switchedTab = next.find((t) => t.id === id);
      if (switchedTab) {
        onActiveTabSwitchRef.current?.(switchedTab);
      }

      return next;
    });
    setActiveTabId(id);
  }, []);

  const updateTab = useCallback((id: string, patch: Partial<Tab>) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  }, []);

  const setTabFrame = useCallback(
    (
      id: string,
      iframeElement: HTMLIFrameElement,
      frameController: Tab["frameController"]
    ) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === id
            ? { ...t, iframeElement, frameController, isLoading: false }
            : t
        )
      );
      // 非活跃标签的 iframe 初始隐藏。
      // activeTabId 为 null 时表示首个标签尚未通过 registerInitialTab 完成激活，
      // 此时不可隐藏 iframe，否则初始帧会被永久设为 display:none 导致白屏。
      if (activeTabId !== null && id !== activeTabId) {
        setFrameHidden(iframeElement);
      }
    },
    [activeTabId]
  );

  // 注册初始标签页：不调用 onCreateFrame，因为 frame 已由 useProxyInit 创建。
  const registerInitialTab = useCallback((url: string): string => {
    const id = generateTabId();
    const tab: Tab = { ...createEmptyTab(id), url, isActive: true };
    setTabs([tab]);
    setActiveTabId(id);
    return id;
  }, []);

  return {
    tabs,
    activeTabId,
    activeTab,
    openTab,
    closeTab,
    switchToTab,
    updateTab,
    setTabFrame,
    registerInitialTab,
    tabOverviewOpen,
    setTabOverviewOpen,
  };
}
