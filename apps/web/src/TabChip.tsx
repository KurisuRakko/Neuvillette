/**
 * TabChip — 顶栏标签页药丸芯片。
 *
 * 显示 favicon + 域名标签 + 关闭按钮。
 * 活跃标签有强调色边框和阴影。
 * 支持拖拽重新排序。
 * 关闭时播放 tab-chip-exit 动画，延迟从 tab 列表移除。
 */
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Globe, Volume2, X } from "lucide-react";
import { isRakkoSearchHomeUrl } from "./proxyUi";
import { displayTitleForPage } from "./pageTitle";
import type { Tab } from "./types";

const EXIT_DURATION_MS = 180;

export const TabChip = memo(function TabChip({
  tab,
  index,
  isActive,
  isDragOver,
  canDrag,
  onSwitch,
  onClose,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onContextMenu,
  onDragEnd,
}: {
  tab: Tab;
  index: number;
  isActive: boolean;
  isDragOver: boolean;
  canDrag: boolean;
  onSwitch: () => void;
  onClose: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onDragStart: (index: number) => void;
  onDragOver: (e: React.DragEvent, index: number) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent, index: number) => void;
  onDragEnd: () => void;
}) {
  const label = displayTitleForPage(tab.title, tab.url) || "New Tab";
  const [closing, setClosing] = useState(false);
  const closingTimerRef = useRef<number | null>(null);
  const chipRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    return () => {
      if (closingTimerRef.current !== null) {
        window.clearTimeout(closingTimerRef.current);
      }
    };
  }, []);

  const handleClose = useCallback((e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    if (closing) return;
    setClosing(true);
    closingTimerRef.current = window.setTimeout(() => {
      onClose();
      closingTimerRef.current = null;
    }, EXIT_DURATION_MS);
  }, [closing, onClose]);

  const handleDragStartInternal = useCallback(
    (e: React.DragEvent) => {
      if (!canDrag) return;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", tab.id);
      // 让被拖拽的芯片半透明
      if (chipRef.current) {
        requestAnimationFrame(() => {
          if (chipRef.current) chipRef.current.style.opacity = "0.4";
        });
      }
      onDragStart(index);
    },
    [canDrag, tab.id, index, onDragStart]
  );

  const handleDragEndInternal = useCallback(() => {
    if (chipRef.current) chipRef.current.style.opacity = "";
    onDragEnd();
  }, [onDragEnd]);

  const isPinned = tab.pinned;
  const titleAttribute = isRakkoSearchHomeUrl(tab.url) ? label : tab.url || label;
  const chipClass = [
    "tab-chip",
    isActive ? "active" : "",
    closing ? "closing" : "",
    isDragOver ? "drag-over" : "",
    canDrag ? "draggable" : "",
    isPinned ? "pinned" : "",
    tab.audible ? "audible" : "",
  ].filter(Boolean).join(" ");

  return (
    <button
      ref={chipRef}
      className={chipClass}
      title={titleAttribute}
      aria-label={`${isActive ? "Active tab: " : ""}${label}`}
      aria-selected={isActive}
      role="tab"
      draggable={canDrag}
      onContextMenu={onContextMenu}
      onDragStart={handleDragStartInternal}
      onDragOver={(e) => onDragOver(e, index)}
      onDragLeave={onDragLeave}
      onDrop={(e) => onDrop(e, index)}
      onDragEnd={handleDragEndInternal}
      onClick={(e) => {
        if (closing) return;
        onSwitch();
      }}
    >
      {tab.audible ? (
        <Volume2 size={12} className="chip-audio-icon" aria-hidden="true" />
      ) : tab.favicon ? (
        <img
          className="chip-favicon"
          src={tab.favicon}
          alt=""
          aria-hidden="true"
        />
      ) : (
        <Globe size={14} className="chip-favicon" aria-hidden="true" />
      )}
      {!isPinned ? (
        <span className="chip-label">{label}</span>
      ) : null}
      {!isPinned ? (
        <span
          className="chip-close"
          role="button"
          tabIndex={0}
          aria-label={`关闭 ${label}`}
          onClick={handleClose}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              handleClose(e);
            }
          }}
        >
          <X size={12} aria-hidden="true" />
        </span>
      ) : null}
    </button>
  );
});
