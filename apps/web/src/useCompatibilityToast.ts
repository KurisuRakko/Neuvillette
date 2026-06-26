/**
 * useCompatibilityToast — 右下角兼容性提示 Hook。
 *
 * 管理 toast 的可见性、去重、自动关闭逻辑。
 * 从 CompatibilityToast.tsx 中拆分出来以满足 React Fast Refresh 要求。
 */
import { useEffect, useRef, useState } from "react";
import type { CompatibilityAction, CompatibilityToastState } from "./types";

const TOAST_AUTO_DISMISS_MS = 8_000;
const TOAST_DEDUP_WINDOW_MS = 30_000;
export const OPEN_DIRECT_TOAST_MESSAGE =
  "这个页面可能无法在代理内完成验证，建议直接打开目标站点";
/** @deprecated 旧名称保留给未迁移调用，文案语义已经改为直接打开目标站点。 */
export const RAKKO_CONNECT_TOAST_MESSAGE = OPEN_DIRECT_TOAST_MESSAGE;

/** toast 去重记录：host + kind → 上次展示时间戳 */
const recentToastKeys = new Map<string, number>();

function toastDedupKey(host: string, kind: string): string {
  return `${host}::${kind}`;
}

function shouldShowToast(host: string, kind: string): boolean {
  const key = toastDedupKey(host, kind);
  const lastShown = recentToastKeys.get(key);
  if (!lastShown) return true;
  return Date.now() - lastShown > TOAST_DEDUP_WINDOW_MS;
}

function recordToastShown(host: string, kind: string): void {
  const key = toastDedupKey(host, kind);
  recentToastKeys.set(key, Date.now());

  // 定期清理过期记录，防止 Map 无限增长
  if (recentToastKeys.size > 50) {
    const cutoff = Date.now() - TOAST_DEDUP_WINDOW_MS;
    for (const [k, timestamp] of recentToastKeys) {
      if (timestamp < cutoff) recentToastKeys.delete(k);
    }
  }
}

export type ToastTrigger = {
  /** 触发 toast 展示 */
  show: (host: string, kind: string, action?: CompatibilityAction) => void;
  /** 隐藏 toast */
  dismiss: () => void;
};

function hostFromUrl(url: string | undefined): string {
  if (!url) return "";

  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** 对不确定的验证码/风控页面统一提示用户直接打开目标站点。 */
export function triggerOpenDirectToastForUrl(
  trigger: ToastTrigger,
  url?: string,
  kind = "captcha_or_bot_protection"
): void {
  trigger.show(hostFromUrl(url), kind, "open_direct");
}

/** @deprecated 保留旧导出名，实际行为已改为直接打开目标站点。 */
export function triggerRakkoConnectToastForUrl(
  trigger: ToastTrigger,
  url?: string,
  kind = "captcha_or_bot_protection"
): void {
  triggerOpenDirectToastForUrl(trigger, url, kind);
}

/**
 * 从风险代码中判断是否应触发直接打开 toast。
 * challenge/WAF/captcha/rate-limit 类风险统一为 open_direct。
 */
const toastDirectAccessRiskCodes = new Set([
  "cloudflare_challenge",
  "akamai_bot_manager",
  "imperva_incapsula",
  "datadome_challenge",
  "perimeterx_challenge",
  "f5_shape_challenge",
  "hcaptcha_challenge",
  "recaptcha_challenge",
  "turnstile_challenge",
  "sucuri_waf",
  "cloudfront_waf",
  "fastly_waf",
  "barracuda_waf",
  "generic_waf",
  "rate_limited",
  "access_denied"
]);

/** 根据风险代码触发直接打开 toast，跳过 Cloudflare 525 等不可操作的错误。 */
export function maybeTriggerToastFromRiskCodes(
  trigger: ToastTrigger,
  riskCodes: string[] | undefined,
  url?: string
): void {
  if (!riskCodes || riskCodes.length === 0) return;

  const hasActionableRisk = riskCodes.some((code) =>
    toastDirectAccessRiskCodes.has(code)
  );
  if (hasActionableRisk) {
    const primaryRisk = riskCodes[0];
    triggerOpenDirectToastForUrl(trigger, url, primaryRisk);
  }
}

/** 从兼容提示文案中识别验证码/风控类问题，并触发直接打开提示。 */
export function maybeTriggerCompatibilityToast(
  trigger: ToastTrigger,
  message: string,
  url?: string
): void {
  if (!message.startsWith("兼容提示：")) return;

  const lowerMessage = message.toLowerCase();
  // Cloudflare 525 是目标站上游 SSL 问题，应该引导重试，不能误判成验证码/风控。
  if (
    lowerMessage.includes("525") ||
    lowerMessage.includes("ssl 握手") ||
    lowerMessage.includes("ssl handshake")
  ) {
    return;
  }

  if (
    lowerMessage.includes("captcha") ||
    lowerMessage.includes("验证") ||
    lowerMessage.includes("recaptcha") ||
    lowerMessage.includes("hcaptcha") ||
    lowerMessage.includes("turnstile") ||
    lowerMessage.includes("cloudflare") ||
    lowerMessage.includes("akamai") ||
    lowerMessage.includes("datadome") ||
    lowerMessage.includes("imperva") ||
    lowerMessage.includes("perimeterx") ||
    lowerMessage.includes("风控") ||
    lowerMessage.includes("反自动化") ||
    lowerMessage.includes("静默拦截") ||
    lowerMessage.includes("空页面") ||
    lowerMessage.includes("空白") ||
    lowerMessage.includes("人机验证") ||
    lowerMessage.includes("机器人") ||
    lowerMessage.includes("waf") ||
    lowerMessage.includes("防火墙") ||
    lowerMessage.includes("rate limit") ||
    lowerMessage.includes("限流") ||
    lowerMessage.includes("too many requests") ||
    lowerMessage.includes("429") ||
    lowerMessage.includes("sucuri") ||
    lowerMessage.includes("fastly") ||
    lowerMessage.includes("barracuda") ||
    lowerMessage.includes("cloudfront")
  ) {
    triggerOpenDirectToastForUrl(trigger, url);
  }
}

/**
 * 管理右下角兼容性 toast 的状态和触发器。
 * 将 trigger 传递给传输层/诊断回调以在检测到风控时自动弹出提示。
 */
export function useCompatibilityToast(): {
  state: CompatibilityToastState;
  trigger: ToastTrigger;
} {
  const [state, setState] = useState<CompatibilityToastState>({
    visible: false,
    host: "",
    kind: "",
    message: "",
  });
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const closingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (closingTimerRef.current !== null) {
      clearTimeout(closingTimerRef.current);
      closingTimerRef.current = null;
    }
  };

  /** 先播离场动画，再真正移除 DOM */
  const dismiss = () => {
    clearTimer();
    // 如果已经在离场中，不再重复触发
    setState((prev) => {
      if (prev.closing) return prev;
      return { ...prev, closing: true };
    });
    closingTimerRef.current = setTimeout(() => {
      setState((prev) => ({ ...prev, visible: false, closing: false }));
      closingTimerRef.current = null;
    }, 200);
  };

  const trigger: ToastTrigger = {
    show: (host, kind, action) => {
      if (!shouldShowToast(host, kind)) return;

      recordToastShown(host, kind);
      clearTimer();

      setState({
        visible: true,
        host,
        kind,
        message: OPEN_DIRECT_TOAST_MESSAGE,
        action,
      });

      dismissTimerRef.current = setTimeout(dismiss, TOAST_AUTO_DISMISS_MS);
    },
    dismiss,
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  return { state, trigger };
}
