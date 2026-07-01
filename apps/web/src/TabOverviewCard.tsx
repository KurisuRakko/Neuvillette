/**
 * TabOverviewCard — 标签总览中的单个标签卡片。
 *
 * 显示预览区域（大 favicon + 域名）+ 底部信息栏（小 favicon + 标题 + 关闭按钮）。
 * 关闭时播放 tab-card-exit 动画，延迟卸载 DOM。
 */
import { memo, useEffect, useRef, useState } from "react";
import { Globe, X } from "lucide-react";
import { domainLabel } from "./domainLabel";
import { displayTitleForPage } from "./pageTitle";
import type { Tab } from "./types";

const EXIT_DURATION_MS = 180;

export const TabOverviewCard = memo(function TabOverviewCard({
  tab,
  index,
  onSwitch,
  onClose,
}: {
  tab: Tab;
  index: number;
  onSwitch: () => void;
  onClose: () => void;
}) {
  const domain = domainLabel(tab.url) || "New Tab";
  const title = displayTitleForPage(tab.title, tab.url) || domain;
  const [closing, setClosing] = useState(false);
  const closingTimerRef = useRef<number | null>(null);

  // 清理计时器
  useEffect(() => {
    return () => {
      if (closingTimerRef.current !== null) {
        window.clearTimeout(closingTimerRef.current);
      }
    };
  }, []);

  function handleClose(e: React.MouseEvent | React.KeyboardEvent) {
    e.stopPropagation();
    if (closing) return;
    setClosing(true);
    closingTimerRef.current = window.setTimeout(() => {
      onClose();
      closingTimerRef.current = null;
    }, EXIT_DURATION_MS);
  }

  return (
    <article
      className={`tab-overview-card${closing ? " closing" : ""}`}
      style={{ ["--card-index" as string]: index }}
      role="button"
      tabIndex={0}
      aria-label={`Switch to ${domain}`}
      onClick={(e) => {
        if (closing) return;
        onSwitch();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!closing) onSwitch();
        }
      }}
    >
      <div className="tab-overview-card-preview">
        {tab.favicon ? (
          <img
            className="preview-favicon"
            src={tab.favicon}
            alt=""
            aria-hidden="true"
          />
        ) : (
          <Globe size={36} className="preview-favicon" aria-hidden="true" />
        )}
        <span className="preview-domain">{domain}</span>
      </div>
      <div className="tab-overview-card-info">
        {tab.favicon ? (
          <img
            className="card-favicon"
            src={tab.favicon}
            alt=""
            aria-hidden="true"
          />
        ) : (
          <Globe size={16} className="card-favicon" aria-hidden="true" />
        )}
        <span className="card-title">{title}</span>
        <button
          className="card-close"
          aria-label={`Close ${domain}`}
          onClick={handleClose}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
});
