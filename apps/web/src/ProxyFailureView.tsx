/**
 * ProxyFailureView — 代理视图失败态。
 *
 * 只负责展示阻断/渲染失败提示，不参与导航和诊断决策。
 */
import {
  AlertCircle,
  ExternalLink,
  Home,
  RotateCw,
  ShieldOff
} from "lucide-react";
import type { ProxyFailureNotice } from "./proxyFailure";

export function ProxyFailureView({
  notice,
  closing = false,
  onRetry,
  onHome
}: {
  notice: ProxyFailureNotice;
  closing?: boolean;
  onRetry: () => void;
  onHome: () => void;
}) {
  const Icon =
    notice.kind === "security_level_unsupported" ? ShieldOff : AlertCircle;
  const directUrl = notice.directUrl || notice.url;
  const showDirectOpen = notice.kind === "access_control_challenge" && directUrl;
  const retryLabel =
    notice.kind === "access_control_challenge" ? "在代理内尝试" : "重试";

  const stateClass = [
    "proxy-failure-state",
    notice.kind,
    closing ? "closing" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={stateClass}>
      <Icon size={30} aria-hidden="true" />
      <h1>{notice.title}</h1>
      <p className="proxy-failure-message">{notice.message}</p>
      {notice.detail ? (
        <p className="proxy-failure-detail">{notice.detail}</p>
      ) : null}
      <div className="challenge-actions">
        {showDirectOpen ? (
          <a
            className="login-button primary"
            href={directUrl}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={16} aria-hidden="true" />
            直接打开
          </a>
        ) : null}
        <button
          className={showDirectOpen ? "login-button" : "login-button primary"}
          type="button"
          onClick={onRetry}
        >
          <RotateCw size={16} aria-hidden="true" />
          {retryLabel}
        </button>
        <button className="login-button" type="button" onClick={onHome}>
          <Home size={16} aria-hidden="true" />
          返回首页
        </button>
      </div>
    </div>
  );
}
