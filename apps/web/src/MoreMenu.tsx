/**
 * MoreMenu — 更多操作下拉菜单。
 *
 * 包含历史记录、收藏（与首页同步）、重新加载、设置。
 * 使用 AnimatedSettingsLayer 的状态机模式（closing + setTimeout）。
 * 菜单通过 createPortal 渲染到 document.body，避免被 topbar 的
 * stacking context（position:relative + z-index）限制点击捕获范围。
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  Clock,
  Info,
  MoreHorizontal,
  Printer,
  RefreshCw,
  Settings,
} from "lucide-react";
import { domainLabel } from "./domainLabel";
import { readHistory, type HistoryEntry } from "./history";
import type { StatusDetailsSnapshot } from "./statusDetails";

/** 与首页同步的收藏快捷入口 */
export const BOOKMARK_SHORTCUTS: ReadonlyArray<{
  label: string;
  url: string;
  iconSrc: string;
}> = [
  {
    label: "YouTube",
    url: "https://www.youtube.com/",
    iconSrc: "https://www.youtube.com/favicon.ico",
  },
  {
    label: "X",
    url: "https://x.com/",
    iconSrc: "https://x.com/favicon.ico",
  },
  {
    label: "ChatGPT",
    url: "https://chatgpt.com/",
    iconSrc: "https://chatgpt.com/favicon.ico",
  },
  {
    label: "AO3",
    url: "https://archiveofourown.org/",
    iconSrc: "https://archiveofourown.org/favicon.ico",
  },
  {
    label: "Google",
    url: "https://www.google.com/",
    iconSrc: "https://www.google.com/favicon.ico",
  },
  {
    label: "Google 学术",
    url: "https://scholar.google.com/",
    iconSrc: "https://scholar.google.com/favicon.ico",
  },
  {
    label: "Wikipedia",
    url: "https://www.wikipedia.org/",
    iconSrc: "https://www.wikipedia.org/favicon.ico",
  },
  {
    label: "rakko.cn",
    url: "https://rakko.cn/",
    iconSrc: "https://rakko.cn/favicon.ico",
  },
];

// ─── Component ────────────────────────────────────────────────────────

const EXIT_DURATION_MS = 180;

export function MoreMenu({
  disabled,
  statusDetails,
  onReload,
  onNavigate,
  onOpenSettings,
  onPrint,
}: {
  disabled: boolean;
  statusDetails: StatusDetailsSnapshot;
  onReload: () => void;
  onNavigate: (url: string) => void;
  onOpenSettings: () => void;
  onPrint?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [tab, setTab] = useState<"menu" | "history" | "bookmarks" | "details">("menu");
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const closingTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    setOpen(false);
    closingTimerRef.current = window.setTimeout(() => {
      setClosing(false);
      setTab("menu");
      closingTimerRef.current = null;
    }, EXIT_DURATION_MS);
  }, [closing]);

  // 打开时加载历史记录；重新打开时重置关闭态
  useEffect(() => {
    if (!open) return;
    setClosing(false);
    if (closingTimerRef.current !== null) {
      window.clearTimeout(closingTimerRef.current);
      closingTimerRef.current = null;
    }
    setHistoryEntries(readHistory());
  }, [open]);

  // 点击外部关闭：scrim 作为全屏遮罩捕获背景点击。
  // 由于 topbar 的 position:relative + z-index 可能创建独立层叠上下文导致 scrim
  // 无法截获 topbar 区域的点击，因此同时使用 document mousedown 作为兜底。
  // iframe 内点击不会冒泡到父文档，所以此方案不影响 iframe 内交互。

  // mousedown 兜底关闭（处理 scrim 未覆盖的区域，如 topbar）
  useEffect(() => {
    if (!open || closing) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // 点击面板内部 → 不关闭
      if (menuRef.current?.contains(target)) return;
      // 点击触发按钮 → 不关闭（由按钮自身的 onClick 处理 toggle）
      if (triggerRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [open, closing, close]);

  // Escape 关闭
  useEffect(() => {
    if (!open || closing) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (tab !== "menu") {
          setTab("menu");
        } else {
          close();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, closing, tab, close]);

  // 清理计时器
  useEffect(() => {
    return () => {
      if (closingTimerRef.current !== null) {
        window.clearTimeout(closingTimerRef.current);
      }
    };
  }, []);

  if (!open && !closing) {
    return (
      <button
        ref={triggerRef}
        className="icon-button"
        type="button"
        title="更多"
        aria-label="更多"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <MoreHorizontal size={17} aria-hidden="true" />
      </button>
    );
  }

  const effectiveClosing = closing && !open;

  return (
    <>
      <button
        ref={triggerRef}
        className="icon-button"
        type="button"
        title="更多"
        aria-label="更多"
        aria-expanded={open}
        disabled={disabled}
        onClick={close}
      >
        <MoreHorizontal size={17} aria-hidden="true" />
      </button>

      {createPortal(
        <div
          className={`more-menu-scrim${effectiveClosing ? " closing" : ""}`}
          ref={menuRef}
          role="menu"
          aria-label="更多操作"
          onClick={close}
        >
          <div
            className={`more-menu-panel${effectiveClosing ? " closing" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            {tab === "menu" && (
            <>
              <button
                className="more-menu-item"
                role="menuitem"
                onClick={() => setTab("history")}
              >
                <Clock size={16} aria-hidden="true" />
                <span>历史记录</span>
              </button>
              <button
                className="more-menu-item"
                role="menuitem"
                onClick={() => setTab("bookmarks")}
              >
                <Bookmark size={16} aria-hidden="true" />
                <span>收藏</span>
              </button>
              <button
                className="more-menu-item"
                role="menuitem"
                onClick={() => setTab("details")}
              >
                <Info size={16} aria-hidden="true" />
                <span>详细信息</span>
              </button>
              <button
                className="more-menu-item"
                role="menuitem"
                onClick={() => {
                  onPrint?.();
                  close();
                }}
              >
                <Printer size={16} aria-hidden="true" />
                <span>打印…</span>
              </button>
              <button
                className="more-menu-item"
                role="menuitem"
                onClick={() => {
                  onReload();
                  close();
                }}
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span>重新加载</span>
              </button>
              <div className="more-menu-divider" />
              <button
                className="more-menu-item"
                role="menuitem"
                onClick={() => {
                  onOpenSettings();
                  close();
                }}
              >
                <Settings size={16} aria-hidden="true" />
                <span>设置</span>
              </button>
            </>
          )}

          {tab === "history" && (
            <>
              <div className="more-menu-header">
                <button
                  className="more-menu-back"
                  aria-label="返回更多菜单"
                  onClick={() => setTab("menu")}
                >
                  ← 返回
                </button>
                <span>历史记录</span>
              </div>
              <div className="more-menu-scroll">
                {historyEntries.length === 0 ? (
                  <p className="more-menu-empty">暂无历史记录</p>
                ) : (
                  historyEntries.map((entry) => (
                    <button
                      key={`${entry.url}-${entry.visitedAt}`}
                      className="more-menu-item"
                      role="menuitem"
                      onClick={() => {
                        onNavigate(entry.url);
                        close();
                      }}
                    >
                      <span className="more-menu-item-domain">
                        {domainLabel(entry.url)}
                      </span>
                      <span className="more-menu-item-url">{entry.url}</span>
                    </button>
                  ))
                )}
              </div>
            </>
          )}

          {tab === "bookmarks" && (
            <>
              <div className="more-menu-header">
                <button
                  className="more-menu-back"
                  aria-label="返回更多菜单"
                  onClick={() => setTab("menu")}
                >
                  ← 返回
                </button>
                <span>收藏</span>
              </div>
              <div className="more-menu-scroll">
                {BOOKMARK_SHORTCUTS.map((bm) => (
                  <button
                    key={bm.url}
                    className="more-menu-item"
                    role="menuitem"
                    onClick={() => {
                      onNavigate(bm.url);
                      close();
                    }}
                  >
                    <img
                      className="more-menu-favicon"
                      src={bm.iconSrc}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                    />
                    <span>{bm.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === "details" && (
            <>
              <div className="more-menu-header">
                <button
                  className="more-menu-back"
                  aria-label="返回更多菜单"
                  onClick={() => setTab("menu")}
                >
                  ← 返回
                </button>
                <span>详细信息</span>
              </div>
              <div className="more-menu-scroll details-scroll">
                <p className="details-generated">
                  快照时间 {new Date(statusDetails.generatedAt).toLocaleTimeString()}
                </p>
                {statusDetails.sections.map((section) => (
                  <section className="details-section" key={section.title}>
                    <h3>{section.title}</h3>
                    <dl className="details-grid">
                      {section.rows.map((item) => (
                        <div
                          className={`details-row tone-${item.tone || "normal"}`}
                          key={`${section.title}-${item.label}`}
                        >
                          <dt>{item.label}</dt>
                          <dd>{item.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            </>
          )}
        </div>
      </div>,
      document.body
    )}
    </>
  );
}
