/**
 * TabBar — 顶栏标签芯片条。
 *
 * 水平可滚动，单标签时隐藏以节省空间。
 * 支持拖拽重新排序标签和右键上下文菜单。
 */
import { useCallback, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useTabContext } from "./TabContext";
import { TabChip } from "./TabChip";
import { TabContextMenu } from "./TabContextMenu";
import { CurrentStatus } from "./CurrentStatus";
import { RAKKO_HOME_URL } from "./proxyUi";

export function TabBar() {
  const { tabs, activeTabId, switchToTab, closeTab, openTab, reorderTabs } = useTabContext();
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const dragSourceIndexRef = useRef<number | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    tabId: string;
    position: { x: number; y: number };
  } | null>(null);

  const handleDragStart = useCallback((index: number) => {
    dragSourceIndexRef.current = index;
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverIndex(index);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOverIndex(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, dropIndex: number) => {
      e.preventDefault();
      const fromIndex = dragSourceIndexRef.current;
      dragSourceIndexRef.current = null;
      setDragOverIndex(null);
      if (fromIndex !== null && fromIndex !== dropIndex) {
        reorderTabs(fromIndex, dropIndex);
      }
    },
    [reorderTabs]
  );

  const handleDragEnd = useCallback(() => {
    dragSourceIndexRef.current = null;
    setDragOverIndex(null);
  }, []);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, tabId: string) => {
      e.preventDefault();
      e.stopPropagation();
      setContextMenu({ tabId, position: { x: e.clientX, y: e.clientY } });
    },
    []
  );

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  return (
    <nav
      ref={barRef}
      className={`tab-bar${dragOverIndex !== null ? " dragging" : ""}`}
      role="tablist"
      aria-label="标签页"
    >
      {tabs.map((tab, index) => (
        <TabChip
          key={tab.id}
          tab={tab}
          index={index}
          isActive={tab.id === activeTabId}
          isDragOver={dragOverIndex === index}
          canDrag={tabs.length > 1}
          onSwitch={() => switchToTab(tab.id)}
          onClose={() => closeTab(tab.id)}
          onContextMenu={(e) => handleContextMenu(e, tab.id)}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onDragEnd={handleDragEnd}
        />
      ))}
      <button
        className="tab-bar-new"
        aria-label="新建标签页"
        title="新建标签页"
        onClick={() => openTab(RAKKO_HOME_URL)}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
      <CurrentStatus />
      {contextMenu ? (
        <TabContextMenu
          tabId={contextMenu.tabId}
          position={contextMenu.position}
          onClose={closeContextMenu}
        />
      ) : null}
    </nav>
  );
}
