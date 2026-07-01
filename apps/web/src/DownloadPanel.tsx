/**
 * DownloadPanel — 下载面板组件。
 *
 * 固定于视口底部，显示正在下载和已完成的文件列表。
 * 支持点击直接打开/保存文件。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { domainLabel } from "./domainLabel";

export type DownloadItem = {
  id: string;
  url: string;
  filename: string;
  startedAt: number;
  complete: boolean;
};

export type DownloadPanelProps = {
  downloads: DownloadItem[];
  onDismiss: (id: string) => void;
  onClear: () => void;
};

export function DownloadPanel({ downloads, onDismiss, onClear }: DownloadPanelProps) {
  const [closing, setClosing] = useState(false);
  const [closingIds, setClosingIds] = useState<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleDismiss = useCallback((id: string) => {
    setClosingIds((prev) => new Set(prev).add(id));
    timerRef.current = window.setTimeout(() => {
      onDismiss(id);
      setClosingIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
    }, 200);
  }, [onDismiss]);

  if (downloads.length === 0) return null;

  return (
    <div className={`download-panel${closing ? " closing" : ""}`}>
      <div className="download-panel-header">
        <span className="download-panel-title">
          <Download size={14} aria-hidden="true" />
          下载 ({downloads.length})
        </span>
        {downloads.every((d) => d.complete) ? (
          <button className="download-panel-clear" type="button" onClick={onClear}>
            清除全部
          </button>
        ) : null}
      </div>
      <div className="download-panel-list">
        {downloads.map((item) => (
          <div
            key={item.id}
            className={`download-item${closingIds.has(item.id) ? " closing" : ""}`}
          >
            <a
              className="download-item-link"
              href={item.url}
              download={item.filename}
              target="_blank"
              rel="noreferrer"
            >
              <span className="download-item-icon">
                <Download size={14} aria-hidden="true" />
              </span>
              <span className="download-item-info">
                <span className="download-item-name">{item.filename}</span>
                <span className="download-item-domain">
                  {domainLabel(item.url)}
                  {!item.complete ? " — 下载中" : ""}
                </span>
              </span>
            </a>
            <button
              className="download-item-dismiss"
              type="button"
              aria-label="移除"
              onClick={() => handleDismiss(item.id)}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
