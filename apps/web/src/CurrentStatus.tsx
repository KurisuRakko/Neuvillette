/**
 * CurrentStatus — 顶栏右侧的轻量运行状态。
 *
 * 使用 PerformanceResourceTiming 的已完成资源体积计算本页实时接收速率；
 * Network Information API 只作为 title 辅助信息，避免把浏览器估算值当成实时网速。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Download, WifiOff } from "lucide-react";

type NetworkConnection = EventTarget & {
  downlink?: number;
  effectiveType?: string;
  rtt?: number;
  saveData?: boolean;
};

type NavigatorWithConnection = Navigator & {
  connection?: NetworkConnection;
  mozConnection?: NetworkConnection;
  webkitConnection?: NetworkConnection;
};

export type NetworkStatusSnapshot = {
  online: boolean;
  bytesPerSecond: number;
  totalBytes: number;
  resourceCount: number;
  downlink?: number;
  effectiveType?: string;
  rtt?: number;
  saveData?: boolean;
};

type ResourceTimingLike = Pick<
  PerformanceResourceTiming,
  "name" | "startTime" | "transferSize" | "encodedBodySize" | "decodedBodySize"
>;

const SAMPLE_INTERVAL_MS = 1000;

function readConnection(): NetworkConnection | undefined {
  const nav = navigator as NavigatorWithConnection;
  return nav.connection || nav.mozConnection || nav.webkitConnection;
}

function readNetworkStatus(): NetworkStatusSnapshot {
  const connection = readConnection();
  return {
    online: navigator.onLine,
    bytesPerSecond: 0,
    totalBytes: 0,
    resourceCount: 0,
    downlink: connection?.downlink,
    effectiveType: connection?.effectiveType,
    rtt: connection?.rtt,
    saveData: connection?.saveData,
  };
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.max(0, Math.round(bytes))} B`;
}

function formatByteRate(bytesPerSecond: number): string {
  if (bytesPerSecond < 1) return "已连接";
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function bytesForResourceEntry(entry: ResourceTimingLike): number {
  return Math.max(
    0,
    entry.transferSize || entry.encodedBodySize || entry.decodedBodySize || 0
  );
}

export function formatNetworkStatus(snapshot: NetworkStatusSnapshot): {
  label: string;
  detail: string;
} {
  if (!snapshot.online) {
    return { label: "离线", detail: "网络断开" };
  }

  const active = snapshot.bytesPerSecond >= 1;
  const idleDetail =
    snapshot.totalBytes > 0 ? `累计 ${formatBytes(snapshot.totalBytes)}` : "已连接";
  return {
    label: active ? "收发中" : "在线",
    detail: active
      ? `${formatByteRate(snapshot.bytesPerSecond)} · ${formatBytes(snapshot.totalBytes)}`
      : idleDetail,
  };
}

export function CurrentStatus() {
  const [status, setStatus] = useState<NetworkStatusSnapshot>(() =>
    readNetworkStatus()
  );
  const seenEntriesRef = useRef<Set<string>>(new Set());
  const totalBytesRef = useRef(0);
  const resourceCountRef = useRef(0);
  const lastSampleTimeRef = useRef(
    typeof performance !== "undefined" ? performance.now() : Date.now()
  );

  useEffect(() => {
    const connection = readConnection();
    const readTraffic = () => {
      let newBytes = 0;
      let newResources = 0;
      const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      for (const entry of entries) {
        const key = `${entry.name}:${entry.startTime}`;
        if (seenEntriesRef.current.has(key)) continue;
        seenEntriesRef.current.add(key);
        const bytes = bytesForResourceEntry(entry);
        if (bytes <= 0) continue;
        newBytes += bytes;
        newResources += 1;
      }

      const now = performance.now();
      const elapsedSeconds = Math.max(
        0.001,
        (now - lastSampleTimeRef.current) / 1000
      );
      lastSampleTimeRef.current = now;
      totalBytesRef.current += newBytes;
      resourceCountRef.current += newResources;
      const base = readNetworkStatus();
      setStatus({
        ...base,
        bytesPerSecond: newBytes / elapsedSeconds,
        totalBytes: totalBytesRef.current,
        resourceCount: resourceCountRef.current,
      });
    };
    const update = () => readTraffic();

    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    connection?.addEventListener?.("change", update);
    const interval = window.setInterval(readTraffic, SAMPLE_INTERVAL_MS);
    readTraffic();

    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      connection?.removeEventListener?.("change", update);
      window.clearInterval(interval);
    };
  }, []);

  const display = useMemo(() => formatNetworkStatus(status), [status]);
  const Icon = status.online ? Download : WifiOff;
  const connectionDetail = [
    status.effectiveType?.toUpperCase(),
    typeof status.rtt === "number" && status.rtt > 0
      ? `${Math.round(status.rtt)} ms`
      : "",
    status.saveData ? "省流量" : "",
    `${status.resourceCount} 个资源`,
  ].filter(Boolean).join(" · ");

  return (
    <div
      className={`current-status${status.online ? "" : " offline"}`}
      title={`当前实际接收：${display.detail}${connectionDetail ? ` · ${connectionDetail}` : ""}`}
      aria-label={`当前实际接收：${display.detail}`}
    >
      <Activity size={13} aria-hidden="true" className="status-pulse" />
      <Icon size={14} aria-hidden="true" />
      <span className="status-label">{display.label}</span>
      <span className="status-detail">{display.detail}</span>
    </div>
  );
}
