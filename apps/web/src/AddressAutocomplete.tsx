/**
 * AddressAutocomplete — 地址栏历史自动补全下拉菜单。
 *
 * 接收父组件已计算好的匹配结果，渲染下拉列表。
 * 支持鼠标选择和高亮同步。
 */
import { useEffect, useRef } from "react";
import { Globe } from "lucide-react";
import type { HistoryEntry } from "./history";

export type AddressAutocompleteProps = {
  matches: HistoryEntry[];
  visible: boolean;
  selectedIndex: number;
  onSelect: (url: string) => void;
  onHighlightChange: (index: number) => void;
};

export function AddressAutocomplete({
  matches,
  visible,
  selectedIndex,
  onSelect,
  onHighlightChange,
}: AddressAutocompleteProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 确保选中项在视口内
  useEffect(() => {
    if (!containerRef.current || selectedIndex < 0) return;
    const item = containerRef.current.querySelector(
      `[data-index="${selectedIndex}"]`
    ) as HTMLElement | null;
    item?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (!visible || matches.length === 0) return null;

  return (
    <div className="address-autocomplete" ref={containerRef}>
      {matches.map((entry, index) => (
        <button
          key={`${entry.url}-${entry.visitedAt}`}
          className={`autocomplete-item${index === selectedIndex ? " selected" : ""}`}
          data-index={index}
          type="button"
          onMouseDown={(e) => {
            e.preventDefault(); // 阻止失焦
            onSelect(entry.url);
          }}
          onMouseEnter={() => onHighlightChange(index)}
        >
          <Globe size={14} className="autocomplete-favicon" aria-hidden="true" />
          <span className="autocomplete-text">
            <span className="autocomplete-title">{entry.title}</span>
            <span className="autocomplete-url">{entry.url}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
