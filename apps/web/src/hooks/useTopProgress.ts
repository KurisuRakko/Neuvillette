/**
 * useTopProgress — 加载进度条状态管理。
 *
 * 提供 start（递增进度的区间定时器）和 finish（填满 100% 后淡出）方法，
 * 返回 visible、value、closing 状态供组件渲染。
 */

import { useCallback, useEffect, useRef, useState } from "react";

const PROGRESS_TICK_MS = 260;
const PROGRESS_HIDE_MS = 260;

export type TopProgress = {
  visible: boolean;
  value: number;
  closing: boolean;
  start: () => void;
  finish: () => void;
};

export function useTopProgress(): TopProgress {
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState(0);
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    setVisible(true);
    setValue((current) => (current > 0 && current < 94 ? current : 12));

    if (timerRef.current !== null) return;
    timerRef.current = window.setInterval(() => {
      setValue((current) => {
        if (current >= 92) return current;
        const step = current < 45 ? 8 : current < 75 ? 4 : 1.5;
        return Math.min(92, current + step);
      });
    }, PROGRESS_TICK_MS);
  }, []);

  const finish = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    setValue((current) => (current === 0 ? 0 : 100));

    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setClosing(true);
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        setValue(0);
        setClosing(false);
        hideTimerRef.current = null;
      }, 180);
    }, PROGRESS_HIDE_MS);
  }, []);

  // 清理
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  return { visible, value, closing, start, finish };
}
