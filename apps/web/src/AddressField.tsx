/**
 * AddressField — 双模式地址栏组件。
 *
 * 闲置模式：显示页面标题 + 域名，点击切换为编辑模式。
 * 编辑模式：显示原始 URL 输入框，失焦后切换回闲置模式。
 * 支持显示缩放级别和点击循环切换。
 *
 * 遵循 MD2 设计：圆角容器、强调色聚焦环、平滑过渡动画。
 */
import { Globe, Lock, ShieldAlert, Star } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from "react";
import { domainLabel } from "./domainLabel";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { isBookmarked, addBookmark, removeBookmark } from "./bookmarks";
import { readHistory, rankHistoryEntries, type HistoryEntry } from "./history";

export type AddressFieldProps = {
  address: string;
  currentUrl: string;
  pageTitle: string;
  addressEditingRef: RefObject<boolean>;
  onAddressChange: (value: string) => void;
  placeholder: string;
  disabled: boolean;
  /** 当前缩放级别（百分比，如 100） */
  zoomLevel?: number;
  /** 缩放级别点击循环切换回调 */
  onCycleZoom?: () => void;
  /** 选中条目后的导航回调 */
  onNavigate?: (url: string) => void;
};

/** 从完整 URL 生成简洁的显示用域名+路径 */
function formatDisplayPath(url: string): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "neuvillette.static.rakko.cn") {
      return "Neuvillette";
    }
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const query = parsed.search ? parsed.search.slice(0, 32) : "";
    const display = host + path + query;
    return display.length > 60 ? display.slice(0, 57) + "..." : display;
  } catch {
    return url;
  }
}

export function AddressField({
  address,
  currentUrl,
  pageTitle,
  addressEditingRef,
  onAddressChange,
  placeholder,
  disabled,
  zoomLevel = 100,
  onCycleZoom,
  onNavigate,
}: AddressFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [autocompleteIndex, setAutocompleteIndex] = useState(-1);
  const [autocompleteMatches, setAutocompleteMatches] = useState<HistoryEntry[]>([]);
  const [bookmarked, setBookmarked] = useState(() => isBookmarked(currentUrl || address));
  const inputRef = useRef<HTMLInputElement>(null);

  // 当 URL 变化时重新检测书签状态
  const prevUrlRef = useRef(currentUrl);
  if (currentUrl !== prevUrlRef.current) {
    prevUrlRef.current = currentUrl;
    setBookmarked(isBookmarked(currentUrl || address));
  }

  const displayTitle = pageTitle || domainLabel(currentUrl || address);
  const displaySubtitle = formatDisplayPath(currentUrl || address);

  function schemeIcon(): { icon: React.ReactNode; className: string } {
    let scheme: "https" | "http" | "none" = "none";
    try {
      const p = new URL(currentUrl || address);
      scheme = p.protocol === "https:" ? "https" : "http";
    } catch { /* ignore */ }
    const iconSize = 15;
    switch (scheme) {
      case "https":
        return { icon: <Lock size={iconSize} />, className: "address-lock-icon secure" };
      case "http":
        return { icon: <ShieldAlert size={iconSize} />, className: "address-lock-icon insecure" };
      case "none":
        return { icon: <Globe size={iconSize} />, className: "address-lock-icon neutral" };
    }
  }
  const { icon: schemeIconEl, className: schemeIconClass } = schemeIcon();

  // 输入变化时计算自动补全匹配
  useEffect(() => {
    if (isFocused && address.length > 0) {
      const history = readHistory();
      const ranked = rankHistoryEntries(history, address, 6);
      setAutocompleteMatches(ranked);
    } else {
      setAutocompleteMatches([]);
    }
  }, [address, isFocused]);

  const showAutocomplete = isFocused && address.length > 0 && autocompleteMatches.length > 0;

  const resetAutocomplete = useCallback(() => {
    setAutocompleteIndex(-1);
    setAutocompleteMatches([]);
  }, []);

  const handleFocus = useCallback(() => {
    addressEditingRef.current = true;
    setIsFocused(true);
  }, [addressEditingRef]);

  const handleBlur = useCallback(() => {
    addressEditingRef.current = false;
    setIsFocused(false);
    resetAutocomplete();
  }, [addressEditingRef, resetAutocomplete]);

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      addressEditingRef.current = true;
      onAddressChange(e.target.value);
      setAutocompleteIndex(-1);
    },
    [addressEditingRef, onAddressChange],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Up/Down/Enter/Escape 由 autocomplete 处理
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setAutocompleteIndex((prev) => prev + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setAutocompleteIndex((prev) => Math.max(-1, prev - 1));
      } else if (e.key === "Enter" && autocompleteIndex >= 0 && autocompleteMatches[autocompleteIndex]) {
        // Enter 时自动补全高亮 → 导航到选中的 URL，不提交表单
        e.preventDefault();
        const selected = autocompleteMatches[autocompleteIndex];
        handleAutocompleteSelect(selected.url);
      } else if (e.key === "Escape") {
        resetAutocomplete();
        inputRef.current?.blur();
      }
    },
    [autocompleteIndex, resetAutocomplete],
  );

  const handleAutocompleteSelect = useCallback(
    (url: string) => {
      onAddressChange(url);
      resetAutocomplete();
      setIsFocused(false);
      addressEditingRef.current = false;
      onNavigate?.(url);
    },
    [onAddressChange, onNavigate, resetAutocomplete, addressEditingRef],
  );

  const handleDisplayClick = useCallback(() => {
    inputRef.current?.focus();
  }, []);

  const containerClass = [
    "address-field",
    isFocused ? "editing" : "",
  ].filter(Boolean).join(" ");

  return (
    <label className={containerClass}>
      {/* 闲置模式：锁图标 + 缩放级别 + 书签星 + 标题/域名覆盖层 */}
      <div
        className="address-display"
        onClick={handleDisplayClick}
        aria-hidden={isFocused}
      >
        <span className={schemeIconClass} aria-hidden="true">
          {schemeIconEl}
        </span>
        <button
          className={`address-bookmark-btn${bookmarked ? " bookmarked" : ""}`}
          type="button"
          title={bookmarked ? "取消书签" : "添加书签"}
          aria-label={bookmarked ? "取消书签" : "添加书签"}
          onClick={(e) => {
            e.stopPropagation();
            const url = currentUrl || address;
            if (bookmarked) {
              removeBookmark(url);
              setBookmarked(false);
            } else {
              addBookmark(url, pageTitle);
              setBookmarked(true);
            }
          }}
        >
          <Star
            size={13}
            aria-hidden="true"
            fill={bookmarked ? "currentColor" : "none"}
          />
        </button>
        {zoomLevel !== 100 ? (
          <button
            className="zoom-badge"
            type="button"
            title={`缩放: ${zoomLevel}%，点击循环切换`}
            aria-label={`页面缩放 ${zoomLevel}%`}
            onClick={(e) => {
              e.stopPropagation();
              onCycleZoom?.();
            }}
          >
            {zoomLevel}%
          </button>
        ) : null}
        <span className="address-display-text">
          <span className="address-display-title">{displayTitle}</span>
          <span className="address-display-domain">{displaySubtitle}</span>
        </span>
      </div>

      {/* 编辑模式：URL 输入框 */}
      <input
        ref={inputRef}
        type="text"
        value={address}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        disabled={disabled}
        aria-label="地址"
      />
      {/* 历史自动补全下拉 */}
      <AddressAutocomplete
        matches={autocompleteMatches}
        visible={showAutocomplete}
        selectedIndex={autocompleteIndex}
        onSelect={handleAutocompleteSelect}
        onHighlightChange={setAutocompleteIndex}
      />
    </label>
  );
}
