export const TOOLBAR_COLLAPSED_STORAGE_KEY =
  "neuvillette:toolbar-collapsed";
export const FLOATING_CONTROL_POSITION_STORAGE_KEY =
  "neuvillette:floating-control-position";
export const THEME_MODE_STORAGE_KEY = "neuvillette:theme-mode";
export const ADVANCED_COMPATIBILITY_STORAGE_KEY =
  "neuvillette:advanced-compatibility";
export const SEARCH_ENGINE_DEFAULT_VERSION_STORAGE_KEY =
  "neuvillette:search-engine-default-version";
export const USER_AGENT_DEFAULT_VERSION_STORAGE_KEY =
  "neuvillette:user-agent-default-version";
const CURRENT_SEARCH_ENGINE_DEFAULT_VERSION = "2";
const CURRENT_USER_AGENT_DEFAULT_VERSION = "1";

export const UI_PREFERENCE_STORAGE_KEYS = [
  TOOLBAR_COLLAPSED_STORAGE_KEY,
  FLOATING_CONTROL_POSITION_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
  ADVANCED_COMPATIBILITY_STORAGE_KEY,
  SEARCH_ENGINE_DEFAULT_VERSION_STORAGE_KEY,
  USER_AGENT_DEFAULT_VERSION_STORAGE_KEY
] as const;

export type ThemeMode = "system" | "light" | "dark";
export type AcceptLanguageMode = "browser" | "zh-CN" | "en-US" | "none";
export type ServiceWorkerCompatibilityMode = "compat-stub" | "strict-hide";
export type RequestTimeoutMode = "default" | "15s" | "30s" | "60s" | "120s";
export type SearchEngineMode = "ddg-lite" | "google";
export type UserAgentMode = "browser" | "debian-firefox-132-esr";

export const DEBIAN_FIREFOX_ESR_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0";

export function customUserAgentForMode(mode: UserAgentMode): string | null {
  switch (mode) {
    case "debian-firefox-132-esr":
      return DEBIAN_FIREFOX_ESR_USER_AGENT;
    case "browser":
      return null;
  }
}

export type AdvancedCompatibilityPreferences = {
  /** 兼容优先默认允许 WebRTC；需要隐私时再手动屏蔽。 */
  blockWebRtc: boolean;
  /** 指纹扰动默认关闭，避免被站点识别为被改写的浏览器环境。 */
  fingerprintGuard: boolean;
  sitePatches: boolean;
  dynamicContent: boolean;
  compatibilityHealth: boolean;
  popupNavigationGuard: boolean;
  serviceWorkerMode: ServiceWorkerCompatibilityMode;
  originRefererRewrite: boolean;
  /** 代理请求和页面 navigator 使用的 User-Agent 配置。 */
  userAgentMode: UserAgentMode;
  clientHints: boolean;
  secFetchHeaders: boolean;
  acceptLanguage: AcceptLanguageMode;
  mediaRangeHeaders: boolean;
  webSocketProxy: boolean;
  cloudflareRetry: boolean;
  navigationPreflight: boolean;
  /** 减少 UI 动画，提升性能和可访问性 */
  reducedMotion: boolean;
  /** 代理请求超时时间 */
  requestTimeout: RequestTimeoutMode;
  /** 保存导航历史记录，关闭后不记录访问过的页面 */
  saveHistory: boolean;
  /** 地址栏默认搜索引擎 */
  searchEngine: SearchEngineMode;
};

export type FloatingControlPosition = {
  x: number;
  y: number;
};

export type FloatingControlSize = {
  width: number;
  height: number;
};

export type ViewportSize = {
  width: number;
  height: number;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const floatingControlDimensions: FloatingControlSize = {
  width: 148,
  height: 44
};
const floatingControlMargin = 12;

function normalizeControlSize(
  controlSize: number | FloatingControlSize
): FloatingControlSize {
  if (typeof controlSize === "number") {
    return { width: controlSize, height: controlSize };
  }
  return controlSize;
}

export const DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES:
  AdvancedCompatibilityPreferences = {
    blockWebRtc: false,
    fingerprintGuard: false,
    sitePatches: true,
    dynamicContent: true,
    compatibilityHealth: true,
    popupNavigationGuard: true,
    serviceWorkerMode: "compat-stub",
    originRefererRewrite: true,
    userAgentMode: "debian-firefox-132-esr",
    clientHints: true,
    secFetchHeaders: true,
    acceptLanguage: "browser",
    mediaRangeHeaders: true,
    webSocketProxy: true,
    cloudflareRetry: true,
    navigationPreflight: false,
    reducedMotion: false,
    requestTimeout: "default",
    saveHistory: true,
    searchEngine: "google",
  };

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeAcceptLanguageMode(value: unknown): AcceptLanguageMode {
  return value === "browser" ||
    value === "zh-CN" ||
    value === "en-US" ||
    value === "none"
    ? value
    : DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.acceptLanguage;
}

function normalizeServiceWorkerMode(
  value: unknown
): ServiceWorkerCompatibilityMode {
  return value === "compat-stub" || value === "strict-hide"
    ? value
    : DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.serviceWorkerMode;
}

function normalizeRequestTimeoutMode(value: unknown): RequestTimeoutMode {
  return value === "default" ||
    value === "15s" ||
    value === "30s" ||
    value === "60s" ||
    value === "120s"
    ? value
    : DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.requestTimeout;
}

function normalizeSearchEngineMode(value: unknown): SearchEngineMode {
  return value === "ddg-lite" || value === "google"
    ? value
    : DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.searchEngine;
}

function normalizeUserAgentMode(value: unknown): UserAgentMode {
  return value === "browser" || value === "debian-firefox-132-esr"
    ? value
    : DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES.userAgentMode;
}

export function normalizeAdvancedCompatibilityPreferences(
  value: unknown
): AdvancedCompatibilityPreferences {
  const defaults = DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES;
  if (!isRecord(value)) return { ...defaults };

  return {
    blockWebRtc: normalizeBoolean(value.blockWebRtc, defaults.blockWebRtc),
    fingerprintGuard: normalizeBoolean(
      value.fingerprintGuard,
      defaults.fingerprintGuard
    ),
    sitePatches: normalizeBoolean(value.sitePatches, defaults.sitePatches),
    dynamicContent: normalizeBoolean(value.dynamicContent, defaults.dynamicContent),
    compatibilityHealth: normalizeBoolean(
      value.compatibilityHealth,
      defaults.compatibilityHealth
    ),
    popupNavigationGuard: normalizeBoolean(
      value.popupNavigationGuard,
      defaults.popupNavigationGuard
    ),
    serviceWorkerMode: normalizeServiceWorkerMode(value.serviceWorkerMode),
    originRefererRewrite: normalizeBoolean(
      value.originRefererRewrite,
      defaults.originRefererRewrite
    ),
    userAgentMode: normalizeUserAgentMode(value.userAgentMode),
    clientHints: normalizeBoolean(value.clientHints, defaults.clientHints),
    secFetchHeaders: normalizeBoolean(
      value.secFetchHeaders,
      defaults.secFetchHeaders
    ),
    acceptLanguage: normalizeAcceptLanguageMode(value.acceptLanguage),
    mediaRangeHeaders: normalizeBoolean(
      value.mediaRangeHeaders,
      defaults.mediaRangeHeaders
    ),
    webSocketProxy: normalizeBoolean(value.webSocketProxy, defaults.webSocketProxy),
    cloudflareRetry: normalizeBoolean(
      value.cloudflareRetry,
      defaults.cloudflareRetry
    ),
    navigationPreflight: normalizeBoolean(
      value.navigationPreflight,
      defaults.navigationPreflight
    ),
    reducedMotion: normalizeBoolean(
      value.reducedMotion,
      defaults.reducedMotion
    ),
    requestTimeout: normalizeRequestTimeoutMode(value.requestTimeout),
    saveHistory: normalizeBoolean(value.saveHistory, defaults.saveHistory),
    searchEngine: normalizeSearchEngineMode(value.searchEngine),
  };
}

export function parseAdvancedCompatibilityPreferences(
  rawValue: string | null
): AdvancedCompatibilityPreferences {
  if (!rawValue) return { ...DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES };

  try {
    return normalizeAdvancedCompatibilityPreferences(JSON.parse(rawValue));
  } catch {
    return { ...DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES };
  }
}

export function readAdvancedCompatibilityPreference(
  storage: StorageLike | null = safeLocalStorage()
): AdvancedCompatibilityPreferences {
  const preferences = parseAdvancedCompatibilityPreferences(
    storage?.getItem(ADVANCED_COMPATIBILITY_STORAGE_KEY) || null
  );
  const searchDefaultVersion = storage?.getItem(
    SEARCH_ENGINE_DEFAULT_VERSION_STORAGE_KEY
  );
  const userAgentDefaultVersion = storage?.getItem(
    USER_AGENT_DEFAULT_VERSION_STORAGE_KEY
  );

  // 旧版本会在首次启动时把 ddg-lite 默认值写进 localStorage。
  // 没有迁移标记时把旧默认升级为 Google；用户之后手动切回 DuckDuckGo 会被保留。
  if (
    preferences.searchEngine === "ddg-lite" &&
    searchDefaultVersion !== CURRENT_SEARCH_ENGINE_DEFAULT_VERSION
  ) {
    preferences.searchEngine = "google";
  }

  // 旧版本默认跟随当前浏览器 UA；迁移到 Debian Firefox ESR，减少线上代理
  // 因本机浏览器或 Headless 特征暴露导致的兼容问题。
  if (
    preferences.userAgentMode === "browser" &&
    userAgentDefaultVersion !== CURRENT_USER_AGENT_DEFAULT_VERSION
  ) {
    preferences.userAgentMode = "debian-firefox-132-esr";
  }

  return { ...preferences };
}

export function writeAdvancedCompatibilityPreference(
  preferences: AdvancedCompatibilityPreferences,
  storage: StorageLike | null = safeLocalStorage()
): void {
  storage?.setItem(
    ADVANCED_COMPATIBILITY_STORAGE_KEY,
    JSON.stringify(normalizeAdvancedCompatibilityPreferences(preferences))
  );
  storage?.setItem(
    SEARCH_ENGINE_DEFAULT_VERSION_STORAGE_KEY,
    CURRENT_SEARCH_ENGINE_DEFAULT_VERSION
  );
  storage?.setItem(
    USER_AGENT_DEFAULT_VERSION_STORAGE_KEY,
    CURRENT_USER_AGENT_DEFAULT_VERSION
  );
}

export function readToolbarCollapsedPreference(
  storage: StorageLike | null = safeLocalStorage()
): boolean {
  return storage?.getItem(TOOLBAR_COLLAPSED_STORAGE_KEY) === "1";
}

export function writeToolbarCollapsedPreference(
  collapsed: boolean,
  storage: StorageLike | null = safeLocalStorage()
): void {
  storage?.setItem(TOOLBAR_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
}

export function readThemeModePreference(
  storage: StorageLike | null = safeLocalStorage()
): ThemeMode {
  const stored = storage?.getItem(THEME_MODE_STORAGE_KEY);
  return stored === "light" || stored === "dark" || stored === "system"
    ? stored
    : "system";
}

export function writeThemeModePreference(
  mode: ThemeMode,
  storage: StorageLike | null = safeLocalStorage()
): void {
  storage?.setItem(THEME_MODE_STORAGE_KEY, mode);
}

export function themeAttributeForMode(mode: ThemeMode): "light" | "dark" | null {
  return mode === "system" ? null : mode;
}

export function parseFloatingControlPosition(
  rawValue: string | null
): FloatingControlPosition | null {
  if (!rawValue) return null;

  try {
    const parsed = JSON.parse(rawValue) as Partial<FloatingControlPosition>;
    if (!isFiniteNumber(parsed.x) || !isFiniteNumber(parsed.y)) return null;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
}

export function readFloatingControlPositionPreference(
  storage: StorageLike | null = safeLocalStorage()
): FloatingControlPosition | null {
  return parseFloatingControlPosition(
    storage?.getItem(FLOATING_CONTROL_POSITION_STORAGE_KEY) || null
  );
}

export function writeFloatingControlPositionPreference(
  position: FloatingControlPosition,
  storage: StorageLike | null = safeLocalStorage()
): void {
  storage?.setItem(FLOATING_CONTROL_POSITION_STORAGE_KEY, JSON.stringify(position));
}

export function defaultFloatingControlPosition(
  viewport: ViewportSize,
  controlSize: number | FloatingControlSize = floatingControlDimensions,
  margin = floatingControlMargin
): FloatingControlPosition {
  const { width } = normalizeControlSize(controlSize);
  return clampFloatingControlPosition(
    {
      x: viewport.width - width - margin,
      // 默认停在右上但向下偏移，避免覆盖常见站点顶栏登录/注册按钮。
      y: 64
    },
    viewport,
    controlSize,
    margin
  );
}

export function clampFloatingControlPosition(
  position: FloatingControlPosition,
  viewport: ViewportSize,
  controlSize: number | FloatingControlSize = floatingControlDimensions,
  margin = floatingControlMargin
): FloatingControlPosition {
  const { width, height } = normalizeControlSize(controlSize);
  const maxX = Math.max(margin, viewport.width - width - margin);
  const maxY = Math.max(margin, viewport.height - height - margin);

  return {
    x: clamp(position.x, margin, maxX),
    y: clamp(position.y, margin, maxY)
  };
}
