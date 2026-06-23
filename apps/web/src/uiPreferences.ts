export const TOOLBAR_COLLAPSED_STORAGE_KEY =
  "neuvillette:toolbar-collapsed";
export const FLOATING_CONTROL_POSITION_STORAGE_KEY =
  "neuvillette:floating-control-position";
export const THEME_MODE_STORAGE_KEY = "neuvillette:theme-mode";
export const ADVANCED_COMPATIBILITY_STORAGE_KEY =
  "neuvillette:advanced-compatibility";

export const UI_PREFERENCE_STORAGE_KEYS = [
  TOOLBAR_COLLAPSED_STORAGE_KEY,
  FLOATING_CONTROL_POSITION_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
  ADVANCED_COMPATIBILITY_STORAGE_KEY
] as const;

export type ThemeMode = "system" | "light" | "dark";
export type AcceptLanguageMode = "browser" | "zh-CN" | "en-US" | "none";
export type ServiceWorkerCompatibilityMode = "compat-stub" | "strict-hide";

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
  clientHints: boolean;
  secFetchHeaders: boolean;
  acceptLanguage: AcceptLanguageMode;
  mediaRangeHeaders: boolean;
  webSocketProxy: boolean;
  cloudflareRetry: boolean;
  navigationPreflight: boolean;
};

export type FloatingControlPosition = {
  x: number;
  y: number;
};

export type ViewportSize = {
  width: number;
  height: number;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const floatingControlSize = 48;
const floatingControlMargin = 12;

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
    clientHints: true,
    secFetchHeaders: true,
    acceptLanguage: "browser",
    mediaRangeHeaders: true,
    webSocketProxy: true,
    cloudflareRetry: true,
    navigationPreflight: false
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
    )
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
  return parseAdvancedCompatibilityPreferences(
    storage?.getItem(ADVANCED_COMPATIBILITY_STORAGE_KEY) || null
  );
}

export function writeAdvancedCompatibilityPreference(
  preferences: AdvancedCompatibilityPreferences,
  storage: StorageLike | null = safeLocalStorage()
): void {
  storage?.setItem(
    ADVANCED_COMPATIBILITY_STORAGE_KEY,
    JSON.stringify(normalizeAdvancedCompatibilityPreferences(preferences))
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
  controlSize = floatingControlSize,
  margin = floatingControlMargin
): FloatingControlPosition {
  return clampFloatingControlPosition(
    {
      x: viewport.width - controlSize - margin,
      // 默认停在右上角，避免收起后还要到窗口底部找展开入口。
      y: margin
    },
    viewport,
    controlSize,
    margin
  );
}

export function clampFloatingControlPosition(
  position: FloatingControlPosition,
  viewport: ViewportSize,
  controlSize = floatingControlSize,
  margin = floatingControlMargin
): FloatingControlPosition {
  const maxX = Math.max(margin, viewport.width - controlSize - margin);
  const maxY = Math.max(margin, viewport.height - controlSize - margin);

  return {
    x: clamp(position.x, margin, maxX),
    y: clamp(position.y, margin, maxY)
  };
}
