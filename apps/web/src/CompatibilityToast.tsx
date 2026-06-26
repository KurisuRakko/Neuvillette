/**
 * CompatibilityToast — 右下角轻提示组件。
 *
 * 当检测到 Google 验证码、reCAPTCHA、hCaptcha、Cloudflare Turnstile、
 * WAF challenge、空白风控页等不确定状态时，在右下角弹出非阻塞 toast。
 *
 * 行为规则：
 *   - 固定右下角，小尺寸，不盖住主页面
 *   - 自动消失（默认 8 秒），可手动关闭
 *   - 同一 host + kind 短时间内只提示一次（去重窗口 30 秒）
 *   - 文案固定为 "这个页面可能无法在代理内完成验证，建议直接打开目标站点"
 *
 * Hook 逻辑见 useCompatibilityToast.ts (React Fast Refresh 要求组件文件只导出组件)。
 */
import { AlertCircle, X } from "lucide-react";
import type { CompatibilityToastState } from "./types";

export { type ToastTrigger } from "./useCompatibilityToast";

export function CompatibilityToast({
  state,
  onDismiss,
}: {
  state: CompatibilityToastState;
  onDismiss: () => void;
}) {
  if (!state.visible) return null;

  const containerClass = [
    "compat-toast",
    state.closing ? "closing" : ""
  ].filter(Boolean).join(" ");

  return (
    <aside
      className={containerClass}
      role="status"
      aria-live="polite"
      aria-label="兼容性提示"
    >
      <span className="compat-toast-icon">
        <AlertCircle size={16} aria-hidden="true" />
      </span>
      <span className="compat-toast-text">{state.message}</span>
      <button
        className="compat-toast-close"
        type="button"
        aria-label="关闭提示"
        onClick={onDismiss}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </aside>
  );
}
