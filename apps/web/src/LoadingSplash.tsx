import { useEffect, useMemo, useState } from "react";
import "./LoadingSplash.css";

// 功能小贴士：在加载网页时轮播展示，让用户了解 Neuvillette 的各项能力。
const FEATURE_TIPS: ReadonlyArray<string> = [
  "在手机或电脑上，你可以同时打开多个标签页，轻松切换不同网站喵。",
  "点击右上角的历史记录按钮，可以随时查看和搜索你访问过的页面喵。",
  "Neuvillette 在桌面端和移动端都能获得一致流畅的浏览体验喵。",
  "点击地址栏左侧的锁图标，可以查看当前页面的安全连接状态喵。",
  "在设置中你可以自定义壁纸和模糊效果，打造属于你自己的浏览器外观喵。",
  "长按或右键点击链接，可以选择在新标签页中打开喵。",
  "你可以将 Neuvillette 添加到手机主屏幕，像原生应用一样快速启动喵。",
  "Neuvillette 的智能兼容系统会自动检测并适配不同的网站环境喵。",
  "地址栏支持直接搜索，输入关键词即可快速找到你想要的内容喵。",
  "在标签页概览中，你可以看到所有打开的页面并一键切换喵。",
];

interface LoadingSplashProps {
  loadingUrl?: string;
}

// 从 URL 中提取纯域名（如 youtube.com），用于加载提示。
function extractDomain(url: string): string {
  try {
    const hostname = new URL(url).hostname;
    return hostname.startsWith("www.") ? hostname.slice(4) : hostname;
  } catch {
    return "";
  }
}

export function LoadingSplash({ loadingUrl }: LoadingSplashProps) {
  const [tipIndex, setTipIndex] = useState(
    () => Math.floor(Math.random() * FEATURE_TIPS.length)
  );
  const [tipVisible, setTipVisible] = useState(true);

  // 轮播小贴士：每 4.2 秒淡出 → 切换内容 → 淡入。
  useEffect(() => {
    const timer = setInterval(() => {
      setTipVisible(false);

      const switchTimer = setTimeout(() => {
        setTipIndex((prev) => (prev + 1) % FEATURE_TIPS.length);
        setTipVisible(true);
      }, 320);

      return () => clearTimeout(switchTimer);
    }, 4200);

    return () => clearInterval(timer);
  }, []);

  // 根据目标 URL 提取域名，生成加载提示文字。
  const loadingLabel = useMemo(() => {
    const domain = loadingUrl ? extractDomain(loadingUrl) : "";
    return domain ? `正在加载 ${domain}...` : "正在加载网页...";
  }, [loadingUrl]);

  return (
    <div className="loading-splash">
      <div className="loading-splash-panel">
        {/* MD2 风格圆形不定长进度指示器 */}
        <div className="loading-spinner" role="progressbar" aria-label="加载中">
          <svg viewBox="0 0 48 48" className="loading-spinner-svg">
            <circle
              cx="24"
              cy="24"
              r="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              className="loading-spinner-track"
            />
          </svg>
        </div>

        {/* 当前加载域名 */}
        <p className="loading-stage-text">{loadingLabel}</p>

        {/* 功能小贴士 */}
        <div
          className={
            tipVisible
              ? "loading-tip-card tip-visible"
              : "loading-tip-card tip-hidden"
          }
        >
          <span className="loading-tip-label">你知道吗？</span>
          <span className="loading-tip-content">
            {FEATURE_TIPS[tipIndex]}
          </span>
        </div>
      </div>
    </div>
  );
}
