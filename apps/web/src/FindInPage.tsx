/**
 * FindInPage — 页面内查找组件（类 Ctrl+F）。
 *
 * 渲染在 viewport 底部，提供搜索输入、匹配计数、上下导航和关闭功能。
 * 通过 postMessage 与 Scramjet 代理页面内的查找引擎通讯。
 *
 * 快捷键：
 *   Ctrl+F / Cmd+F — 打开查找
 *   Enter — 下一个匹配
 *   Shift+Enter — 上一个匹配
 *   Escape — 关闭查找
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { ArrowUp, ArrowDown, X, Search } from "lucide-react";

type FindState = {
  count: number;
  current: number;
};

export type FindInPageHandle = {
  open: () => void;
};

/**
 * 通过 Ref 传递获取活跃 iframe 的函数，避免引用在 React 生命周期中不稳定。
 */
export type GetActiveIframeFn = () => HTMLIFrameElement | null | undefined;

export function FindInPage({
  getActiveIframeRef,
}: {
  getActiveIframeRef: React.RefObject<GetActiveIframeFn | null>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [findState, setFindState] = useState<FindState>({ count: 0, current: -1 });
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<number | null>(null);

  // 清理 debounce
  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  // 监听查找结果消息
  useEffect(() => {
    if (!open) return;

    function handleMessage(event: MessageEvent) {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "neuvillette:findresult") {
        setFindState({
          count: typeof data.count === "number" ? data.count : 0,
          current: typeof data.current === "number" ? data.current : -1,
        });
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [open]);

  // 打开时 focus 输入框
  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      // 选中已有文本
      inputRef.current?.select();
    }
  }, [open]);

  function postToFrame(action: string, payload?: Record<string, unknown>) {
    const iframe = getActiveIframeRef.current?.();
    if (!iframe?.contentWindow) return;
    iframe.contentWindow.postMessage(
      { type: "neuvillette:find", action, query: query || "", ...payload },
      "*"
    );
  }

  function handleOpen() {
    setOpen(true);
    setFindState({ count: 0, current: -1 });
  }

  function handleClose() {
    setOpen(false);
    setQuery("");
    setFindState({ count: 0, current: -1 });
    // 通知 iframe 清除高亮
    postToFrame("clear");
  }

  const performSearch = useCallback(
    (searchQuery: string) => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
      debounceRef.current = window.setTimeout(() => {
        if (searchQuery) {
          postToFrame("search", { query: searchQuery });
        } else {
          postToFrame("clear");
          setFindState({ count: 0, current: -1 });
        }
        debounceRef.current = null;
      }, 80);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- getActiveIframeRef is stable
    [getActiveIframeRef]
  );

  function handleInputChange(value: string) {
    setQuery(value);
    performSearch(value);
  }

  function handleNext() {
    postToFrame("next");
  }

  function handlePrev() {
    postToFrame("prev");
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.shiftKey) {
        handlePrev();
      } else {
        handleNext();
      }
    }
    if (event.key === "Escape") {
      handleClose();
    }
  }

  // 暴露 open 方法给父组件
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "f" &&
        !event.shiftKey &&
        !event.altKey
      ) {
        event.preventDefault();
        if (!open) {
          handleOpen();
        } else {
          // 已打开则 focus 输入框
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [open]);

  if (!open) return null;

  const matchLabel =
    findState.count > 0
      ? `${findState.current}/${findState.count}`
      : query
        ? "0/0"
        : "";

  return (
    <div className="find-in-page" role="search" aria-label="在页面中查找">
      <div className="find-in-page-input-wrap">
        <Search size={15} aria-hidden="true" className="find-in-page-icon" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="在页面中查找…"
          spellCheck={false}
          autoComplete="off"
          aria-label="搜索词"
        />
      </div>
      {matchLabel ? (
        <span className="find-in-page-count" aria-live="polite">
          {matchLabel}
        </span>
      ) : null}
      <button
        className="find-in-page-btn"
        type="button"
        title="上一个匹配 (Shift+Enter)"
        aria-label="上一个匹配"
        disabled={findState.count === 0}
        onClick={handlePrev}
      >
        <ArrowUp size={15} aria-hidden="true" />
      </button>
      <button
        className="find-in-page-btn"
        type="button"
        title="下一个匹配 (Enter)"
        aria-label="下一个匹配"
        disabled={findState.count === 0}
        onClick={handleNext}
      >
        <ArrowDown size={15} aria-hidden="true" />
      </button>
      <button
        className="find-in-page-btn close"
        type="button"
        title="关闭查找 (Escape)"
        aria-label="关闭查找"
        onClick={handleClose}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
