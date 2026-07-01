import { createRoot } from "react-dom/client";
import App from "./App";
import {
  recoverProxyFallbackNavigation,
  renderProxyFallbackRecoveryPage
} from "./proxyFallbackRecovery";
import "./styles.css";
import "./settingsPanel.css";
import "./viewportTransitions.css";
import "./starterPage.css";
import "./tabBar.css";
import "./tabOverview.css";
import "./moreMenuDetails.css";

// 处理 Service Worker 尚未接管时，/proxy/... 被 Vite/SPA fallback 当成前端页面打开的情况。
const proxyFallbackRecovery = recoverProxyFallbackNavigation();
const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element not found");
}

if (proxyFallbackRecovery.shouldRenderApp) {
  performance.mark("neuvillette:shell-ready");
  createRoot(root).render(<App />);
} else {
  renderProxyFallbackRecoveryPage(root);
}
