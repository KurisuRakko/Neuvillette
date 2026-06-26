/**
 * TabChip — 顶栏标签页药丸芯片。
 *
 * 显示 favicon + 域名标签 + 关闭按钮。
 * 活跃标签有强调色边框和阴影。
 * 关闭时播放 tab-chip-exit 动画，延迟从 tab 列表移除。
 */
import { useEffect, useRef, useState } from "react";
import { Globe, X } from "lucide-react";
import { domainLabel } from "./domainLabel";
import type { Tab } from "./types";

const EXIT_DURATION_MS = 180;

export function TabChip({
  tab,
  isActive,
  onSwitch,
  onClose,
}: {
  tab: Tab;
  isActive: boolean;
  onSwitch: () => void;
  onClose: () => void;
}) {
  const label = tab.title || domainLabel(tab.url) || "New Tab";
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

  const chipClass = [
    "tab-chip",
    isActive ? "active" : "",
    closing ? "closing" : "",
  ].filter(Boolean).join(" ");

  return (
    <button
      className={chipClass}
      title={tab.url || label}
      aria-label={`${isActive ? "Active tab: " : ""}${label}`}
      aria-selected={isActive}
      role="tab"
      onClick={(e) => {
        if (closing) return;
        onSwitch();
      }}
    >
      {tab.favicon ? (
        <img
          className="chip-favicon"
          src={tab.favicon}
          alt=""
          aria-hidden="true"
        />
      ) : (
        <Globe size={14} className="chip-favicon" aria-hidden="true" />
      )}
      <span className="chip-label">{label}</span>
      <span
        className="chip-close"
        role="button"
        tabIndex={0}
        aria-label={`Close ${label}`}
        onClick={handleClose}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            handleClose(e);
          }
        }}
      >
        <X size={12} aria-hidden="true" />
      </span>
    </button>
  );
}
