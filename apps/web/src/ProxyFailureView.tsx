/**
 * ProxyFailureView — 代理视图失败态。
 *
 * 只负责展示阻断/渲染失败提示，不参与导航和诊断决策。
 */
import { AlertCircle, Home, RotateCw, ShieldOff } from "lucide-react";
import type { ProxyFailureNotice } from "./proxyFailure";

export function ProxyFailureView({
  notice,
  onRetry,
  onHome
}: {
  notice: ProxyFailureNotice;
  onRetry: () => void;
  onHome: () => void;
}) {
  const Icon =
    notice.kind === "security_level_unsupported" ? ShieldOff : AlertCircle;

  return (
    <div className={`proxy-failure-state ${notice.kind}`}>
      <Icon size={30} aria-hidden="true" />
      <h1>{notice.title}</h1>
      <p className="proxy-failure-message">{notice.message}</p>
      {notice.detail ? (
        <p className="proxy-failure-detail">{notice.detail}</p>
      ) : null}
      <div className="challenge-actions">
        <button className="login-button primary" type="button" onClick={onRetry}>
          <RotateCw size={16} aria-hidden="true" />
          重试
        </button>
        <button className="login-button" type="button" onClick={onHome}>
          <Home size={16} aria-hidden="true" />
          返回首页
        </button>
      </div>
    </div>
  );
}
