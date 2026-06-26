/**
 * useViewportTransition — 管理页面表面切换的轻量过渡动画。
 *
 * 当 viewportSurfaceKey 变化时触发一次扫光过渡，
 * 使得代理站点间域名切换和表面切换都更顺滑。
 */
import { useEffect, useRef, useState } from "react";

export type ViewportSurface =
  | "auth"
  | "loading"
  | "proxy"
  | "error"
  | "failure"
  | "challenge"
  | "starter";

export type ViewportTransitionState = {
  id: number;
  from: ViewportSurface;
  to: ViewportSurface;
} | null;

export function useViewportTransition(
  surface: ViewportSurface,
  surfaceKey: string,
  durationMs = 360
): ViewportTransitionState {
  const [transition, setTransition] = useState<ViewportTransitionState>(null);
  const previousKeyRef = useRef<string | null>(null);
  const idRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const previousKey = previousKeyRef.current;

    if (
      previousKey == null ||
      previousKey === surfaceKey ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      previousKeyRef.current = surfaceKey;
      return;
    }

    // 提取当前和上一个 surface（key 的第一段）
    const previousSurface = previousKey.split(":")[0] as ViewportSurface;

    // 清理上一个定时器
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setTransition({
      id: idRef.current + 1,
      from: previousSurface,
      to: surface
    });
    idRef.current += 1;
    previousKeyRef.current = surfaceKey;

    timerRef.current = window.setTimeout(() => {
      setTransition(null);
      timerRef.current = null;
    }, durationMs);
  }, [surface, surfaceKey, durationMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return transition;
}
