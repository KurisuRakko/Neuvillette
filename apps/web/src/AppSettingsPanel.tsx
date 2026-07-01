import { useEffect, useRef, useState } from "react";
import {
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RotateCw,
  Search,
  Sun,
  Trash2,
  X
} from "lucide-react";
import { PRODUCT_NAME } from "./branding";
import type { SessionResponse } from "./types";
import type {
  AcceptLanguageMode,
  AdvancedCompatibilityPreferences,
  RequestTimeoutMode,
  SearchEngineMode,
  ServiceWorkerCompatibilityMode,
  ThemeMode,
  UserAgentMode
} from "./uiPreferences";

type AppSettingsPanelProps = {
  session: SessionResponse | null;
  sessionLoading: boolean;
  authenticated: boolean;
  ready: boolean;
  settingsNotice: string;
  message: string;
  themeMode: ThemeMode;
  toolbarCollapsed: boolean;
  advancedCompatibility: AdvancedCompatibilityPreferences;
  /** 父组件通知面板正在离场，追加 .closing 类触发 CSS 离场动画 */
  closing?: boolean;
  onClose: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onDefaultSearch: () => void;
  onClearProxyData: () => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onDefaultCollapsedChange: (collapsed: boolean) => void;
  onResetFloatingControl: () => void;
  onAdvancedCompatibilityChange: (
    patch: Partial<AdvancedCompatibilityPreferences>
  ) => void;
};

type CompatibilityToggleProps = {
  checked: boolean;
  label: string;
  description: string;
  onChange: (checked: boolean) => void;
};

function displayUser(session: SessionResponse | null): string {
  if (!session?.user) return "";
  return session.user.name || session.user.email || session.user.id;
}

function CompatibilityToggle({
  checked,
  label,
  description,
  onChange
}: CompatibilityToggleProps) {
  return (
    <label className="settings-toggle">
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </label>
  );
}

export function AppSettingsPanel({
  session,
  sessionLoading,
  authenticated,
  ready,
  settingsNotice,
  message,
  themeMode,
  toolbarCollapsed,
  advancedCompatibility,
  closing,
  onClose,
  onLogin,
  onLogout,
  onDefaultSearch,
  onClearProxyData,
  onThemeModeChange,
  onDefaultCollapsedChange,
  onResetFloatingControl,
  onAdvancedCompatibilityChange
}: AppSettingsPanelProps) {
  const [noticeClosing, setNoticeClosing] = useState(false);
  const noticeCloseTimerRef = useRef<number | null>(null);
  const prevNoticeRef = useRef(settingsNotice || message);

  // 当 notice/message 从有值变为空时，播放离场动画
  useEffect(() => {
    const currentText = settingsNotice || message;
    if (!currentText && prevNoticeRef.current && !noticeClosing) {
      setNoticeClosing(true);
      noticeCloseTimerRef.current = window.setTimeout(() => {
        setNoticeClosing(false);
        prevNoticeRef.current = "";
        noticeCloseTimerRef.current = null;
      }, 180);
    }
    // 新文本到来时更新缓存；若正在关闭中则取消关闭动画
    if (currentText) {
      prevNoticeRef.current = currentText;
      if (noticeClosing) {
        setNoticeClosing(false);
        if (noticeCloseTimerRef.current !== null) {
          window.clearTimeout(noticeCloseTimerRef.current);
          noticeCloseTimerRef.current = null;
        }
      }
    }
  }, [settingsNotice, message, noticeClosing]);

  // 清理计时器
  useEffect(() => {
    return () => {
      if (noticeCloseTimerRef.current !== null) {
        window.clearTimeout(noticeCloseTimerRef.current);
      }
    };
  }, []);

  function updateCompatibility(
    patch: Partial<AdvancedCompatibilityPreferences>
  ) {
    onAdvancedCompatibilityChange(patch);
  }

  return (
    <div
      className={`settings-scrim${closing ? " closing" : ""}`}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className={`settings-panel${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <header className="settings-header">
          <div>
            <p className="settings-eyebrow">{PRODUCT_NAME}</p>
            <h2 id="settings-title">设置</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            title="关闭设置"
            aria-label="关闭设置"
            onClick={onClose}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </header>

        <section className="settings-section">
          <h3>账户</h3>
          <div className="settings-row">
            <div className="settings-row-copy">
              <span>登录状态</span>
              <strong>
                {sessionLoading
                  ? "读取中"
                  : authenticated
                    ? displayUser(session)
                    : "未登录"}
              </strong>
            </div>
            {authenticated ? (
              <button
                className="settings-action account-action"
                type="button"
                onClick={onLogout}
              >
                <LogOut size={15} aria-hidden="true" />
                退出
              </button>
            ) : (
              <button
                className="settings-action account-action primary"
                type="button"
                onClick={onLogin}
              >
                <LogIn size={15} aria-hidden="true" />
                登录
              </button>
            )}
          </div>
          <div className="settings-action-grid">
            <button
              className="settings-action"
              type="button"
              disabled={!authenticated || !ready}
              onClick={onDefaultSearch}
            >
              <Search size={15} aria-hidden="true" />
              默认搜索
            </button>
            <button
              className="settings-action danger"
              type="button"
              onClick={onClearProxyData}
            >
              <Trash2 size={15} aria-hidden="true" />
              清除代理数据
            </button>
          </div>
        </section>

        <section className="settings-section">
          <h3>数据</h3>
          <CompatibilityToggle
            checked={advancedCompatibility.saveHistory}
            label="保存历史记录"
            description="记录访问过的页面地址以便快速回访"
            onChange={(saveHistory) => updateCompatibility({ saveHistory })}
          />
          <label className="settings-select-row">
            <span>
              <strong>默认搜索引擎</strong>
              <small>地址栏输入关键词时使用的搜索引擎</small>
            </span>
            <select
              value={advancedCompatibility.searchEngine}
              onChange={(event) =>
                updateCompatibility({
                  searchEngine:
                    event.currentTarget.value as SearchEngineMode
                })
              }
            >
              <option value="google">Google</option>
              <option value="ddg-lite">DuckDuckGo Lite</option>
            </select>
          </label>
        </section>

        <section className="settings-section">
          <h3>外观</h3>
          <div className="settings-row stacked">
            <span>主题</span>
            <div className="segmented-control" role="group" aria-label="Theme">
              <button
                type="button"
                className={themeMode === "system" ? "selected" : ""}
                aria-pressed={themeMode === "system"}
                onClick={() => onThemeModeChange("system")}
              >
                <Monitor size={14} aria-hidden="true" />
                系统
              </button>
              <button
                type="button"
                className={themeMode === "light" ? "selected" : ""}
                aria-pressed={themeMode === "light"}
                onClick={() => onThemeModeChange("light")}
              >
                <Sun size={14} aria-hidden="true" />
                浅色
              </button>
              <button
                type="button"
                className={themeMode === "dark" ? "selected" : ""}
                aria-pressed={themeMode === "dark"}
                onClick={() => onThemeModeChange("dark")}
              >
                <Moon size={14} aria-hidden="true" />
                深色
              </button>
            </div>
          </div>
          <CompatibilityToggle
            checked={toolbarCollapsed}
            label="默认收起顶部栏"
            description="iframe 优先占满窗口"
            onChange={onDefaultCollapsedChange}
          />
          <CompatibilityToggle
            checked={advancedCompatibility.reducedMotion}
            label="减少动效"
            description="降低动画时长和位移，提升性能和可访问性"
            onChange={(reducedMotion) =>
              updateCompatibility({ reducedMotion })
            }
          />
          <button
            className="settings-action"
            type="button"
            onClick={onResetFloatingControl}
          >
            <RotateCw size={15} aria-hidden="true" />
            重置浮动按钮
          </button>
        </section>

        <section className="settings-section advanced-settings-section">
          <h3>高级兼容</h3>
          <p className="settings-section-note">
            默认按兼容性优先。多数开关会在刷新或重新打开当前代理页后生效。
          </p>

          <CompatibilityToggle
            checked={advancedCompatibility.blockWebRtc}
            label="屏蔽 WebRTC"
            description="可能提高隐私，但会影响音视频通话和实时协作"
            onChange={(blockWebRtc) => updateCompatibility({ blockWebRtc })}
          />
          <CompatibilityToggle
            checked={advancedCompatibility.fingerprintGuard}
            label="指纹防护"
            description="隐私选项，不用于验证码绕过，可能降低兼容性"
            onChange={(fingerprintGuard) =>
              updateCompatibility({ fingerprintGuard })
            }
          />
          <CompatibilityToggle
            checked={advancedCompatibility.sitePatches}
            label="站点兼容补丁"
            description="启用 YouTube、X、AO3、DuckDuckGo 等站点补丁"
            onChange={(sitePatches) => updateCompatibility({ sitePatches })}
          />
          <CompatibilityToggle
            checked={advancedCompatibility.dynamicContent}
            label="动态样式追踪"
            description="改善 SPA 和动态 CSS 页面资源加载"
            onChange={(dynamicContent) =>
              updateCompatibility({ dynamicContent })
            }
          />
          <CompatibilityToggle
            checked={advancedCompatibility.compatibilityHealth}
            label="兼容健康检测"
            description="检测空白页、验证码页和常见防护页"
            onChange={(compatibilityHealth) =>
              updateCompatibility({ compatibilityHealth })
            }
          />
          <CompatibilityToggle
            checked={advancedCompatibility.popupNavigationGuard}
            label="弹窗与跳转接管"
            description="把新窗口和顶层跳转留在代理壳层内"
            onChange={(popupNavigationGuard) =>
              updateCompatibility({ popupNavigationGuard })
            }
          />

          <label className="settings-select-row">
            <span>
              <strong>第三方 Service Worker</strong>
              <small>始终阻止真实注册接管代理源</small>
            </span>
            <select
              value={advancedCompatibility.serviceWorkerMode}
              onChange={(event) =>
                updateCompatibility({
                  serviceWorkerMode:
                    event.currentTarget.value as ServiceWorkerCompatibilityMode
                })
              }
            >
              <option value="compat-stub">兼容 stub</option>
              <option value="strict-hide">严格隐藏</option>
            </select>
          </label>

          <CompatibilityToggle
            checked={advancedCompatibility.originRefererRewrite}
            label="Origin/Referer 修正"
            description="把代理本源修正为目标站点来源"
            onChange={(originRefererRewrite) =>
              updateCompatibility({ originRefererRewrite })
            }
          />
          <label className="settings-select-row">
            <span>
              <strong>User-Agent</strong>
              <small>控制请求头和页面 navigator.userAgent</small>
            </span>
            <select
              value={advancedCompatibility.userAgentMode}
              onChange={(event) =>
                updateCompatibility({
                  userAgentMode:
                    event.currentTarget.value as UserAgentMode
                })
              }
            >
              <option value="browser">跟随浏览器</option>
              <option value="debian-firefox-132-esr">Debian Firefox 132 ESR</option>
            </select>
          </label>
          <CompatibilityToggle
            checked={advancedCompatibility.clientHints}
            label="Client Hints 补齐"
            description="按当前浏览器补齐 Sec-CH-UA 等普通请求头"
            onChange={(clientHints) => updateCompatibility({ clientHints })}
          />
          <CompatibilityToggle
            checked={advancedCompatibility.secFetchHeaders}
            label="Sec-Fetch 头补齐"
            description="补齐真实导航和子资源请求上下文"
            onChange={(secFetchHeaders) =>
              updateCompatibility({ secFetchHeaders })
            }
          />

          <label className="settings-select-row">
            <span>
              <strong>Accept-Language</strong>
              <small>控制代理请求语言偏好</small>
            </span>
            <select
              value={advancedCompatibility.acceptLanguage}
              onChange={(event) =>
                updateCompatibility({
                  acceptLanguage:
                    event.currentTarget.value as AcceptLanguageMode
                })
              }
            >
              <option value="browser">跟随浏览器</option>
              <option value="zh-CN">中文优先</option>
              <option value="en-US">英文优先</option>
              <option value="none">不补齐</option>
            </select>
          </label>

          <CompatibilityToggle
            checked={advancedCompatibility.mediaRangeHeaders}
            label="媒体分段兼容"
            description="保留音视频 seeking 和分段下载所需头"
            onChange={(mediaRangeHeaders) =>
              updateCompatibility({ mediaRangeHeaders })
            }
          />
          <CompatibilityToggle
            checked={advancedCompatibility.webSocketProxy}
            label="WebSocket 代理"
            description="允许聊天、实时通知和协作页面建立长连接"
            onChange={(webSocketProxy) =>
              updateCompatibility({ webSocketProxy })
            }
          />
          <CompatibilityToggle
            checked={advancedCompatibility.cloudflareRetry}
            label="Cloudflare 525 短重试"
            description="只处理上游握手波动，不处理验证码挑战"
            onChange={(cloudflareRetry) =>
              updateCompatibility({ cloudflareRetry })
            }
          />
          <CompatibilityToggle
            checked={advancedCompatibility.navigationPreflight}
            label="导航前诊断"
            description="排障时启用，识别访问验证后停止代理导航"
            onChange={(navigationPreflight) =>
              updateCompatibility({ navigationPreflight })
            }
          />

          <label className="settings-select-row">
            <span>
              <strong>请求超时</strong>
              <small>代理请求等待上游响应的最长时间</small>
            </span>
            <select
              value={advancedCompatibility.requestTimeout}
              onChange={(event) =>
                updateCompatibility({
                  requestTimeout:
                    event.currentTarget.value as RequestTimeoutMode
                })
              }
            >
              <option value="default">默认（15 秒）</option>
              <option value="30s">30 秒</option>
              <option value="60s">60 秒</option>
              <option value="120s">120 秒</option>
            </select>
          </label>
        </section>

        {(settingsNotice || message || noticeClosing) ? (
          <p className={`settings-notice${noticeClosing ? " closing" : ""}`}>
            {noticeClosing ? prevNoticeRef.current : (settingsNotice || message)}
          </p>
        ) : null}
      </aside>
    </div>
  );
}
