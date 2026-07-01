/**
 * TabContextMenu — 标签页右键菜单。
 *
 * 在 TabChip 上右键点击时弹出，提供：
 *   - 关闭标签页
 *   - 关闭其他标签页
 *   - 关闭右侧标签页
 *   - 复制标签页
 *
 * 使用 createPortal 渲染到 document.body，避免被裁剪。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTabContext } from "./TabContext";
import { DEFAULT_PROXY_URL } from "./proxyUi";

export type TabContextMenuProps = {
  /** 触发菜单的标签 ID */
  tabId: string;
  /** 菜单位置 */
  position: { x: number; y: number };
  /** 关闭菜单 */
  onClose: () => void;
};

export function TabContextMenu({ tabId, position, onClose }: TabContextMenuProps) {
  const { tabs, closeTab, openTab, switchToTab, pinTab, unpinTab } = useTabContext();
  const currentTab = tabs.find((t) => t.id === tabId);
  const isPinned = currentTab?.pinned ?? false;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const closingTimerRef = useRef<number | null>(null);
  const [closing, setClosing] = useState(false);

  // 确保菜单在视口内
  const adjustedPosition = useAdjustedPosition(position);

  const safeClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    closingTimerRef.current = window.setTimeout(() => {
      onClose();
      closingTimerRef.current = null;
    }, 150);
  }, [closing, onClose]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        safeClose();
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") safeClose();
    }
    // 延迟添加以防止点击事件立即关闭菜单
    const clickTimer = window.setTimeout(() => {
      document.addEventListener("mousedown", handleClick);
    }, 0);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(clickTimer);
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("keydown", handleKeyDown);
      if (closingTimerRef.current !== null) {
        window.clearTimeout(closingTimerRef.current);
      }
    };
  }, [safeClose]);

  const tabIndex = tabs.findIndex((t) => t.id === tabId);
  const isLast = tabIndex === tabs.length - 1;

  function handleClose() {
    closeTab(tabId);
    safeClose();
  }

  function handleCloseOthers() {
    const toClose = tabs.filter((t) => t.id !== tabId);
    const activeIsBeingClosed = toClose.some((t) => t.id === tabs.find((t2) => t2.isActive)?.id);
    toClose.forEach((t) => closeTab(t.id));
    if (activeIsBeingClosed && tabs.find((t) => t.id === tabId)) {
      switchToTab(tabId);
    }
    safeClose();
  }

  function handleCloseRight() {
    if (tabIndex === -1) return;
    const toClose = tabs.slice(tabIndex + 1);
    toClose.forEach((t) => closeTab(t.id));
    safeClose();
  }

  function handlePinToggle() {
    if (isPinned) {
      unpinTab(tabId);
    } else {
      pinTab(tabId);
    }
    safeClose();
  }

  function handleDuplicate() {
    const tab = tabs.find((t) => t.id === tabId);
    if (tab?.url) openTab(tab.url === DEFAULT_PROXY_URL ? DEFAULT_PROXY_URL : tab.url);
    safeClose();
  }

  const menuClass = `tab-context-menu${closing ? " closing" : ""}`;

  return createPortal(
    <div
      ref={menuRef}
      className={menuClass}
      style={{
        left: adjustedPosition.x,
        top: adjustedPosition.y,
      }}
      role="menu"
      aria-label="标签页操作"
    >
      <button className="tab-context-item" role="menuitem" onClick={handleClose}>
        关闭标签页
      </button>
      <button className="tab-context-item" role="menuitem" onClick={handleCloseOthers}>
        关闭其他标签页
      </button>
      <button className="tab-context-item" role="menuitem" disabled={isLast} onClick={handleCloseRight}>
        关闭右侧标签页
      </button>
      <div className="tab-context-divider" />
      <button className="tab-context-item" role="menuitem" onClick={handlePinToggle}>
        {isPinned ? "取消固定标签页" : "固定标签页"}
      </button>
      <div className="tab-context-divider" />
      <button className="tab-context-item" role="menuitem" onClick={handleDuplicate}>
        复制标签页
      </button>
    </div>,
    document.body
  );
}

/** 调整菜单位置使其不超出视口 */
function useAdjustedPosition(position: { x: number; y: number }) {
  return {
    x: Math.min(position.x, window.innerWidth - 200),
    y: Math.min(position.y, window.innerHeight - 200),
  };
}
