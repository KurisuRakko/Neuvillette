/**
 * ErrorBoundary — React 渲染错误兜底组件。
 *
 * 捕获组件树中的未处理渲染异常，显示恢复 UI 而非白屏。
 * 移动端渲染错误（如 YouTube iframe 内异常 DOM 操作）不会导致
 * 整个代理外壳崩溃。
 */
import { Component, type ErrorInfo, type ReactNode } from "react";

type ErrorBoundaryProps = {
  children: ReactNode;
  /** 自定义回退 UI，默认使用内联恢复面板 */
  fallback?: ReactNode;
};

type ErrorBoundaryState = {
  error: Error | null;
  errorInfo: ErrorInfo | null;
};

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    console.error("[Neuvillette] ErrorBoundary caught:", error.message, errorInfo.componentStack?.slice(0, 200));
  }

  private handleRetry = (): void => {
    this.setState({ error: null, errorInfo: null });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100dvh",
          padding: "24px",
          fontFamily: "system-ui, -apple-system, sans-serif",
          textAlign: "center",
          background: "#0f0f0f",
          color: "#e0e0e0",
        }}>
          <div style={{ fontSize: "48px", marginBottom: "16px" }}>⚠️</div>
          <h2 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 600 }}>
            页面渲染异常
          </h2>
          <p style={{
            margin: "0 0 24px",
            fontSize: "14px",
            color: "#999",
            maxWidth: "320px",
            lineHeight: 1.5,
          }}>
            代理外壳遇到了意外的渲染错误，目标页面可能仍正常运行。
          </p>
          <div style={{ display: "flex", gap: "12px" }}>
            <button
              onClick={this.handleRetry}
              style={{
                padding: "10px 24px",
                border: "none",
                borderRadius: "8px",
                background: "#3b82f6",
                color: "#fff",
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              重试恢复
            </button>
            <button
              onClick={this.handleReload}
              style={{
                padding: "10px 24px",
                border: "1px solid #444",
                borderRadius: "8px",
                background: "transparent",
                color: "#ccc",
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              刷新页面
            </button>
          </div>
          {this.state.error.message && (
            <details style={{ marginTop: "24px", maxWidth: "400px", textAlign: "left" }}>
              <summary style={{ fontSize: "12px", color: "#666", cursor: "pointer" }}>
                错误详情
              </summary>
              <pre style={{
                fontSize: "11px",
                color: "#888",
                background: "#1a1a1a",
                padding: "12px",
                borderRadius: "6px",
                overflow: "auto",
                maxHeight: "120px",
                marginTop: "8px",
              }}>
                {this.state.error.message}
                {"\n"}
                {this.state.errorInfo?.componentStack?.slice(0, 500)}
              </pre>
            </details>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}
