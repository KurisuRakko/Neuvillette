/**
 * TabOverview — Safari 风格标签页总览浮层。
 *
 * 使用 AnimatedSettingsLayer 的状态机模式（closing boolean + setTimeout）。
 * 全屏遮罩 + CSS Grid 卡片布局 + 搜索过滤 + 交错进出动画。
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Plus, Search, X } from "lucide-react";
import { useTabContext } from "./TabContext";
import { TabOverviewCard } from "./TabOverviewCard";
import { DEFAULT_PROXY_URL } from "./proxyUi";

const EXIT_DURATION_MS = 220;

export function TabOverview() {
  const {
    tabs,
    activeTabId,
    switchToTab,
    closeTab,
    openTab,
    tabOverviewOpen,
    setTabOverviewOpen,
  } = useTabContext();

  const [closing, setClosing] = useState(false);
  const [filter, setFilter] = useState("");
  const closingTimerRef = useRef<number | null>(null);

  // closing 在 close() 设置 open=false 后立即生效；重新打开时 useEffect 重置 closing
  const effectiveClosing = closing;

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    setTabOverviewOpen(false);
    closingTimerRef.current = window.setTimeout(() => {
      setClosing(false);
      setFilter("");
      closingTimerRef.current = null;
    }, EXIT_DURATION_MS);
  }, [closing, setTabOverviewOpen]);

  // 当 tabOverviewOpen 重新变为 true，重置 closing 态并清除残留关闭计时器
  useEffect(() => {
    if (!tabOverviewOpen) return;
    setClosing(false);
    if (closingTimerRef.current !== null) {
      window.clearTimeout(closingTimerRef.current);
      closingTimerRef.current = null;
    }
  }, [tabOverviewOpen]);

  // Escape 键关闭
  useEffect(() => {
    if (!tabOverviewOpen || closing) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [tabOverviewOpen, closing, close]);

  // 清理计时器
  useEffect(() => {
    return () => {
      if (closingTimerRef.current !== null) {
        window.clearTimeout(closingTimerRef.current);
      }
    };
  }, []);

  if (!tabOverviewOpen && !effectiveClosing) return null;

  const lowerFilter = filter.toLowerCase().trim();
  const filteredTabs = lowerFilter
    ? tabs.filter(
        (t) =>
          t.url.toLowerCase().includes(lowerFilter) ||
          t.title.toLowerCase().includes(lowerFilter)
      )
    : tabs;

  return (
    <div
      className={`tab-overview-scrim${effectiveClosing ? " closing" : ""}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      role="dialog"
      aria-label="标签页总览"
      aria-modal="true"
    >
      <div className="tab-overview-header">
        <h2>标签页</h2>
        <button
          className="tab-overview-new"
          aria-label="新建标签页"
          title="新建标签页"
          onClick={() => {
            openTab(DEFAULT_PROXY_URL);
            close();
          }}
        >
          <Plus size={20} aria-hidden="true" />
        </button>
        <button
          className="tab-overview-new"
          aria-label="关闭总览"
          title="关闭总览"
          onClick={close}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="tab-overview-search">
        <Search size={17} className="search-icon" aria-hidden="true" />
        <input
          type="text"
          placeholder="搜索标签页"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="搜索标签页"
        />
      </div>

      <div className="tab-overview-grid">
        {filteredTabs.length === 0 ? (
          <p className="tab-overview-empty">
            {lowerFilter ? "没有匹配的标签页" : "暂无标签页"}
          </p>
        ) : (
          filteredTabs.map((tab, i) => (
            <TabOverviewCard
              key={tab.id}
              tab={tab}
              index={i}
              onSwitch={() => {
                if (tab.id !== activeTabId) switchToTab(tab.id);
                close();
              }}
              onClose={() => closeTab(tab.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
