/**
 * useZoom — 页面缩放状态管理。
 *
 * 提供缩放级别循环切换、键盘快捷键（Ctrl+Plus/Minus/0）、
 * 自动为 iframe 应用 CSS transform scale() 的能力。
 */
import { useCallback, useEffect, useRef, useState } from "react";

const ZOOM_STORAGE_KEY = "neuvillette_zoom_level";
const ZOOM_LEVELS = [100, 125, 150, 75] as const;

function readStoredZoom(): number {
  try {
    const raw = localStorage.getItem(ZOOM_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 100;
    return parsed >= 25 && parsed <= 200 ? parsed : 100;
  } catch {
    return 100;
  }
}

function applyZoomToFrame(iframe: HTMLIFrameElement, zoomLevel: number): void {
  const zoom = zoomLevel / 100;
  if (zoom !== 1) {
    iframe.style.transform = `scale(${zoom})`;
    iframe.style.transformOrigin = "top left";
    iframe.style.width = `${100 / zoom}%`;
    iframe.style.height = `${100 / zoom}%`;
  } else {
    iframe.style.transform = "";
    iframe.style.transformOrigin = "";
    iframe.style.width = "";
    iframe.style.height = "";
  }
}

export type ZoomControls = {
  zoomLevel: number;
  cycleZoom: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
};

export function useZoom(
  frameHostRef: React.RefObject<HTMLDivElement | null>
): ZoomControls {
  const [zoomLevel, setZoomLevel] = useState<number>(readStoredZoom);

  // 持久化到 localStorage
  useEffect(() => {
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, String(zoomLevel));
    } catch {
      // 忽略
    }
  }, [zoomLevel]);

  // 缩放变化时应用到所有已有 iframe
  useEffect(() => {
    const frames = frameHostRef.current?.querySelectorAll<HTMLIFrameElement>(
      ".proxy-frame"
    );
    if (!frames) return;
    for (const iframe of frames) {
      applyZoomToFrame(iframe, zoomLevel);
    }
  }, [zoomLevel, frameHostRef]);

  // MutationObserver 监听新添加的 iframe
  useEffect(() => {
    const container = frameHostRef.current;
    if (!container) return;

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const added of mutation.addedNodes) {
          if (added instanceof HTMLIFrameElement) {
            applyZoomToFrame(added, zoomLevel);
          }
        }
      }
    });

    observer.observe(container, { childList: true, subtree: false });
    return () => observer.disconnect();
  }, [zoomLevel, frameHostRef]);

  // 键盘快捷键
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.shiftKey || event.altKey) return;

      if (event.key === "=" || event.key === "+") {
        event.preventDefault();
        setZoomLevel((current) => {
          const idx = ZOOM_LEVELS.indexOf(current as (typeof ZOOM_LEVELS)[number]);
          return ZOOM_LEVELS[(idx + 1) % ZOOM_LEVELS.length];
        });
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        setZoomLevel((current) => {
          const idx = ZOOM_LEVELS.indexOf(current as (typeof ZOOM_LEVELS)[number]);
          const prevIdx = (idx - 1 + ZOOM_LEVELS.length) % ZOOM_LEVELS.length;
          return ZOOM_LEVELS[prevIdx];
        });
      } else if (event.key === "0") {
        event.preventDefault();
        setZoomLevel(100);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const cycleZoom = useCallback(() => {
    setZoomLevel((current) => {
      const idx = ZOOM_LEVELS.indexOf(current as (typeof ZOOM_LEVELS)[number]);
      return ZOOM_LEVELS[(idx + 1) % ZOOM_LEVELS.length];
    });
  }, []);

  const zoomOut = useCallback(() => {
    setZoomLevel((current) => {
      const idx = ZOOM_LEVELS.indexOf(current as (typeof ZOOM_LEVELS)[number]);
      const prevIdx = (idx - 1 + ZOOM_LEVELS.length) % ZOOM_LEVELS.length;
      return ZOOM_LEVELS[prevIdx];
    });
  }, []);

  const resetZoom = useCallback(() => {
    setZoomLevel(100);
  }, []);

  return { zoomLevel, cycleZoom, zoomOut, resetZoom };
}
