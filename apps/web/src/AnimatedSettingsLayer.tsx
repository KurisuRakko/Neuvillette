/**
 * AnimatedSettingsLayer — 设置面板动画状态机。
 *
 * 负责进场/离场阶段管理、延迟卸载、Escape 关闭。
 * 不额外渲染 DOM 结构——只把 closing 状态注入 AppSettingsPanel。
 * App.tsx 只保留布尔状态和回调传递，避免超过 1000 行。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppSettingsPanel } from "./AppSettingsPanel";
import type { SessionResponse } from "./types";
import type { AdvancedCompatibilityPreferences, ThemeMode } from "./uiPreferences";

export type AnimatedSettingsLayerProps = {
  open: boolean;
  /** 离场动画持续时间（ms），用于延迟卸载 DOM */
  closingDurationMs?: number;
  onClose: () => void;
  /** 离场动画完成、DOM 卸载后的回调 */
  onExited?: () => void;
  session: SessionResponse | null;
  sessionLoading: boolean;
  authenticated: boolean;
  ready: boolean;
  settingsNotice: string;
  message: string;
  themeMode: ThemeMode;
  toolbarCollapsed: boolean;
  advancedCompatibility: AdvancedCompatibilityPreferences;
  onLogin: () => void;
  onLogout: () => void;
  onDefaultSearch: () => void;
  onClearProxyData: () => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onDefaultCollapsedChange: (collapsed: boolean) => void;
  onResetFloatingControl: () => void;
  onAdvancedCompatibilityChange: (patch: Partial<AdvancedCompatibilityPreferences>) => void;
};

/**
 * 状态流转：
 *   外部 open=true  → 立即渲染（CSS 自动播放入场动画）
 *   用户/代码触发关闭 → closing=true（追加 .closing 类播放离场动画）
 *   离场计时结束 → 卸载 DOM（不再渲染）
 *
 * 不通过 effect 反向 setState——closing 是唯一由本组件管理的状态，
 * 其生命周期完全由 handleClose 控制。
 */
export function AnimatedSettingsLayer({
  open,
  closingDurationMs = 220,
  onClose,
  onExited,
  ...panelProps
}: AnimatedSettingsLayerProps) {
  const [closing, setClosing] = useState(false);
  const closingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // closing 只在 open=false 时生效；open=true 时忽略残留 closing 态（由入场动画接管）
  const effectiveClosing = closing && !open;

  const handleClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    // 延迟卸载：等 CSS 离场动画播完再移除 DOM
    closingTimerRef.current = setTimeout(() => {
      setClosing(false);
      closingTimerRef.current = null;
      onExited?.();
    }, closingDurationMs);
    onClose();
  }, [closing, closingDurationMs, onClose, onExited]);

  // 当 open 重新变为 true（外部重新打开），清除残留关闭计时器
  useEffect(() => {
    if (!open) return;
    if (closingTimerRef.current !== null) {
      clearTimeout(closingTimerRef.current);
      closingTimerRef.current = null;
    }
  }, [open]);

  // Escape 键关闭（只在未离场时响应）
  useEffect(() => {
    if (!open || closing) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") handleClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, closing, handleClose]);

  // 清理计时器
  useEffect(() => {
    return () => {
      if (closingTimerRef.current !== null) {
        clearTimeout(closingTimerRef.current);
      }
    };
  }, []);

  // 非 open 且非 closing → 不渲染任何内容
  if (!open && !closing) return null;

  return (
    <AppSettingsPanel
      {...panelProps}
      closing={effectiveClosing}
      onClose={handleClose}
    />
  );
}
