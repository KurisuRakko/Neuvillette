/**
 * TabBar — 顶栏标签芯片条。
 *
 * 水平可滚动，单标签时隐藏以节省空间。
 * 使用 useTabContext() 获取标签数组和操作方法。
 */
import { Plus } from "lucide-react";
import { useTabContext } from "./TabContext";
import { TabChip } from "./TabChip";
import { DEFAULT_PROXY_URL } from "./proxyUi";

export function TabBar() {
  const { tabs, activeTabId, switchToTab, closeTab, openTab } = useTabContext();

  return (
    <nav className="tab-bar" role="tablist" aria-label="标签页">
      {tabs.map((tab) => (
        <TabChip
          key={tab.id}
          tab={tab}
          isActive={tab.id === activeTabId}
          onSwitch={() => switchToTab(tab.id)}
          onClose={() => closeTab(tab.id)}
        />
      ))}
      <button
        className="tab-bar-new"
        aria-label="新建标签页"
        title="新建标签页"
        onClick={() => openTab(DEFAULT_PROXY_URL)}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
