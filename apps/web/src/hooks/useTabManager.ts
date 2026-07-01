/**
 * useTabManager — 多标签页核心状态机。
 *
 * 管理标签页数组和活跃标签切换，不包含 UI 渲染逻辑。
 * 由 TabContext 包装后提供给整个应用。
 *
 * 优化要点：
 *  - 切换标签时先通知地址栏更新，再处理 iframe 可见性
 *  - 后台标签的 iframe 仅用 CSS 隐藏，不导航到 about:blank，
 *    确保切回时内容瞬间恢复
 *  - 所有状态更新使用函数式 setter 避免闭包过期
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Tab } from "../types";
import { DEFAULT_PROXY_URL } from "../proxyUi";

const MAX_TABS = 8;
/** 后台标签页惰性挂起的空闲时间阈值（5分钟） */
const INACTIVE_SUSPEND_MS = 5 * 60 * 1000;
/** 惰性挂起检查间隔 */
const SUSPEND_CHECK_INTERVAL_MS = 60_000;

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

export type TabManager = {
  tabs: Tab[];
  activeTabId: string | null;
  activeTab: Tab | null;
  openTab: (url: string) => string;
  closeTab: (id: string) => void;
  switchToTab: (id: string) => void;
  updateTab: (id: string, patch: Partial<Tab>) => void;
  pinTab: (id: string) => void;
  unpinTab: (id: string) => void;
  reorderTabs: (fromIndex: number, toIndex: number) => void;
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
            // 仅 CSS 隐藏旧标签，不卸载内容（保证切回时瞬间显示）
            if (t.iframeElement) setFrameHidden(t.iframeElement);
            return { ...t, isActive: false };
          }
          return t;
        });
        return [...deactivated, tab];
      });
      setActiveTabId(id);

      // 通知外部创建 iframe 并导航（异步，不阻塞状态更新）
      setTimeout(() => onActiveTabSwitchRef.current?.(tab), 0);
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
          // 立即通知地址栏更新
          setActiveTabId(nextActive.id);
          // 使用 setTimeout 避免在 setTabs updater 内调用外部回调
          setTimeout(() => onActiveTabSwitchRef.current?.(nextActive), 0);
        } else if (remaining.length === 0) {
          // 最后一个标签关闭：跳转到默认首页而不是关闭
          return prev.map((t) =>
            t.id === id
              ? { ...t, url: DEFAULT_PROXY_URL, title: "" }
              : t
          );
        }

        return remaining;
      });
    },
    []
  );

  const switchToTab = useCallback((id: string) => {
    const currentTabs = tabsRef.current;
    const target = currentTabs.find((t) => t.id === id);
    if (!target || target.isActive) return;

    // ⚡ 立即通知地址栏更新（优先于 iframe 操作）
    onActiveTabSwitchRef.current?.(target);
    setActiveTabId(id);

    // 然后处理 iframe 可见性切换（不卸载内容，仅 CSS 显隐）
    setTabs((prev) => {
      const oldActive = prev.find((t) => t.isActive) ?? null;

      if (oldActive && oldActive.id !== id) {
        if (oldActive.iframeElement) setFrameHidden(oldActive.iframeElement);
      }

      return prev.map((t) => {
        if (t.id === id) {
          if (t.iframeElement) setFrameVisible(t.iframeElement);
          return { ...t, isActive: true };
        }
        if (t.isActive) {
          return { ...t, isActive: false };
        }
        return t;
      });
    });
  }, []);

  /** 拖拽重新排序标签 */
  const reorderTabs = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    setTabs((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  /** 固定/取消固定标签 */
  const pinTab = useCallback((id: string) => {
    setTabs((prev) => {
      const next = prev.map((t) =>
        t.id === id ? { ...t, pinned: true } : t
      );
      // 排序：固定标签始终排在最前
      next.sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return 0;
      });
      return next;
    });
  }, []);

  const unpinTab = useCallback((id: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, pinned: false } : t))
    );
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

  // ─── 惰性挂起 ───────────────────────────────────────────────────
  // 记录每个标签最后活跃时间（用于在标签数较多时释放内存）
  const lastActiveTimestamps = useRef<Map<string, number>>(new Map());
  const suspendTimersRef = useRef<Map<string, number>>(new Map());

  // 当标签页变为非活跃时，记录时间戳
  const currentTabs = tabsRef.current;
  for (const tab of currentTabs) {
    if (tab.isActive) {
      lastActiveTimestamps.current.set(tab.id, Date.now());
    } else if (!lastActiveTimestamps.current.has(tab.id)) {
      // 首次变为非活跃
      lastActiveTimestamps.current.set(tab.id, Date.now());
    }
  }

  // 惰性挂起检查：每 60s 扫描一次后台标签，挂起超过 5min 未活跃的标签
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const tabList = tabsRef.current;
      // 仅在标签数超过 4 时启用惰性挂起
      if (tabList.length <= 4) return;

      const now = Date.now();
      const timestamps = lastActiveTimestamps.current;

      for (const tab of tabList) {
        if (tab.isActive) continue;
        if (!tab.iframeElement || !tab.frameController) continue;
        if (!tab.url || tab.url === "about:blank") continue;

        const lastActive = timestamps.get(tab.id);
        if (!lastActive) continue;
        if (now - lastActive < INACTIVE_SUSPEND_MS) continue;

        // 避免重复挂起同一标签
        if (suspendTimersRef.current.has(tab.id)) continue;

        // 导航到 about:blank 释放内存
        try {
          tab.iframeElement.src = "about:blank";
          suspendTimersRef.current.set(tab.id, now);
        } catch {
          // 安全忽略
        }
      }
    }, SUSPEND_CHECK_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, []);

  // 当标签被切换为活跃时，恢复已挂起的标签
  useEffect(() => {
    if (!activeTabId) return;
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) return;

    // 如果标签已被惰性挂起（iframe src 为 about:blank），恢复导航
    if (
      tab.iframeElement &&
      tab.frameController &&
      tab.iframeElement.src === "about:blank" &&
      tab.url &&
      tab.url !== "about:blank"
    ) {
      suspendTimersRef.current.delete(tab.id);
      // 通过 frameController 恢复
      try {
        tab.frameController.go(tab.url);
      } catch {
        // 安全忽略
      }
    }
  }, [activeTabId, tabs]);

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
    pinTab,
    unpinTab,
    reorderTabs,
    setTabFrame,
    registerInitialTab,
    tabOverviewOpen,
    setTabOverviewOpen,
  };
}
