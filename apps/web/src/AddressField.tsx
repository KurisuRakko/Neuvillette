/**
 * AddressField — 双模式地址栏组件。
 *
 * 闲置模式：显示页面标题 + 域名，点击切换为编辑模式。
 * 编辑模式：显示原始 URL 输入框，失焦后切换回闲置模式。
 *
 * 遵循 MD2 设计：圆角容器、强调色聚焦环、平滑过渡动画。
 */
import { Lock } from "lucide-react";
import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from "react";
import { domainLabel } from "./domainLabel";

export type AddressFieldProps = {
  address: string;
  currentUrl: string;
  pageTitle: string;
  addressEditingRef: RefObject<boolean>;
  onAddressChange: (value: string) => void;
  placeholder: string;
  disabled: boolean;
};

/** 从完整 URL 生成简洁的显示用域名+路径 */
function formatDisplayPath(url: string): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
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
}: AddressFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const displayTitle = pageTitle || domainLabel(currentUrl || address);
  const displaySubtitle = formatDisplayPath(currentUrl || address);

  const handleFocus = useCallback(() => {
    addressEditingRef.current = true;
    setIsFocused(true);
  }, [addressEditingRef]);

  const handleBlur = useCallback(() => {
    addressEditingRef.current = false;
    setIsFocused(false);
  }, [addressEditingRef]);

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      addressEditingRef.current = true;
      onAddressChange(e.target.value);
    },
    [addressEditingRef, onAddressChange],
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
      {/* 闲置模式：锁图标 + 标题/域名覆盖层 */}
      <div
        className="address-display"
        onClick={handleDisplayClick}
        aria-hidden={isFocused}
      >
        <Lock size={15} aria-hidden="true" className="address-lock-icon" />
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
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        disabled={disabled}
        aria-label="地址"
      />
    </label>
  );
}
