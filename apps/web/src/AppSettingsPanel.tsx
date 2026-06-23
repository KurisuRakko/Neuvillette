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
  ServiceWorkerCompatibilityMode,
  ThemeMode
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
  function updateCompatibility(
    patch: Partial<AdvancedCompatibilityPreferences>
  ) {
    onAdvancedCompatibilityChange(patch);
  }

  return (
    <div
      className="settings-scrim"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="settings-panel"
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
            description="可能提高隐私，但可能降低站点兼容性"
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
          <CompatibilityToggle
            checked={advancedCompatibility.clientHints}
            label="Client Hints 伪装"
            description="补齐 Sec-CH-UA 等现代浏览器请求头"
            onChange={(clientHints) => updateCompatibility({ clientHints })}
          />
          <CompatibilityToggle
            checked={advancedCompatibility.secFetchHeaders}
            label="Sec-Fetch 头模拟"
            description="补齐文档和子资源请求上下文"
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
            description="文档级安全请求遇到 525 时短重试一次"
            onChange={(cloudflareRetry) =>
              updateCompatibility({ cloudflareRetry })
            }
          />
          <CompatibilityToggle
            checked={advancedCompatibility.navigationPreflight}
            label="导航前诊断"
            description="排障时启用，平时关闭以减少风控触发"
            onChange={(navigationPreflight) =>
              updateCompatibility({ navigationPreflight })
            }
          />
        </section>

        {settingsNotice || message ? (
          <p className="settings-notice">{settingsNotice || message}</p>
        ) : null}
      </aside>
    </div>
  );
}
