/**
 * FloatingDomainControl — 折叠顶栏后显示的可拖拽域名胶囊。
 *
 * 显示锁图标 + 当前站点主域名 + 展开图标 + 拖拽手柄。
 */
import { Globe, Lock, Move, PanelTopOpen, ShieldAlert } from "lucide-react";
import { type PointerEvent, type RefObject } from "react";
import { domainLabel } from "./domainLabel";

export type FloatingDomainControlProps = {
  currentUrl: string;
  address: string;
  dragging: boolean;
  position: { x: number; y: number };
  floatingControlRef: RefObject<HTMLButtonElement | null>;
  tabCount?: number;
  closing?: boolean;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => void;
  onClick: () => void;
};

export function FloatingDomainControl({
  currentUrl,
  address,
  dragging,
  position,
  floatingControlRef,
  tabCount,
  closing = false,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onClick
}: FloatingDomainControlProps) {
  const label = domainLabel(currentUrl || address);

  const controlClass = [
    "floating-control",
    dragging ? "dragging" : "",
    closing ? "closing" : "",
  ].filter(Boolean).join(" ");

  return (
    <button
      ref={floatingControlRef}
      className={controlClass}
      type="button"
      aria-label={`展开顶栏，当前站点 ${label}`}
      title={`展开顶栏，当前站点 ${label}`}
      style={{
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={onClick}
    >
      {(() => {
        let scheme: "https" | "http" | "none" = "none";
        try {
          const p = new URL(currentUrl || address);
          scheme = p.protocol === "https:" ? "https" : "http";
        } catch { /* ignore */ }
        switch (scheme) {
          case "https":
            return <Lock size={13} aria-hidden="true" className="floating-lock-icon secure" />;
          case "http":
            return <ShieldAlert size={13} aria-hidden="true" className="floating-lock-icon insecure" />;
          case "none":
            return <Globe size={13} aria-hidden="true" className="floating-lock-icon neutral" />;
        }
      })()}
      <span className="floating-domain-text">{label}</span>
      {tabCount && tabCount > 1 ? (
        <span className="floating-tab-count">{tabCount}</span>
      ) : null}
      <PanelTopOpen size={16} aria-hidden="true" className="floating-expand-icon" />
      <Move size={11} aria-hidden="true" className="floating-grip" />
    </button>
  );
}
