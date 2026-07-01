import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent
} from "react";
import {
  Check,
  ImageOff,
  Search,
  X
} from "lucide-react";
import { PRODUCT_NAME } from "./branding";
import {
  DEFAULT_PROXY_PLACEHOLDER,
  PUBLIC_X_LANDING_URL
} from "./proxyUi";

const WALLPAPER_STORAGE_KEY = "neuvillette_wallpaper";
const BLUR_STORAGE_KEY = "neuvillette_blur";
const DEFAULT_BLUR_INTENSITY = 16;
// 快捷入口使用站点自己的 favicon；点击仍只把 URL 交给现有代理导航。
const STARTER_SHORTCUTS: ReadonlyArray<{
  label: string;
  url: string;
  iconSrc: string;
}> = [
  {
    label: "YouTube",
    url: "https://www.youtube.com/",
    iconSrc: "https://www.youtube.com/favicon.ico"
  },
  {
    label: "X",
    url: PUBLIC_X_LANDING_URL,
    iconSrc: "https://x.com/favicon.ico"
  },
  {
    label: "ChatGPT",
    url: "https://chatgpt.com/",
    iconSrc: "https://chatgpt.com/favicon.ico"
  },
  {
    label: "AO3",
    url: "https://archiveofourown.org/",
    iconSrc: "https://archiveofourown.org/favicon.ico"
  },
  {
    label: "Google",
    url: "https://www.google.com/",
    iconSrc: "https://www.google.com/favicon.ico"
  },
  {
    label: "Google 学术",
    url: "https://scholar.google.com/",
    iconSrc: "https://scholar.google.com/favicon.ico"
  },
  {
    label: "Wikipedia",
    url: "https://www.wikipedia.org/",
    iconSrc: "https://www.wikipedia.org/favicon.ico"
  },
  {
    label: "rakko.cn",
    url: "https://rakko.cn/",
    iconSrc: "https://rakko.cn/favicon.ico"
  }
];

type IntroPhase = "greeting" | "welcome" | "main";

function currentGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "早上好";
  if (hour >= 12 && hour < 18) return "下午好";
  return "晚上好";
}

function safeLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readStoredWallpaper(): string {
  return safeLocalStorage()?.getItem(WALLPAPER_STORAGE_KEY)?.trim() || "";
}

function readStoredBlurIntensity(): number {
  const stored = Number(safeLocalStorage()?.getItem(BLUR_STORAGE_KEY));
  return Number.isFinite(stored) && stored >= 4 && stored <= 80
    ? stored
    : DEFAULT_BLUR_INTENSITY;
}

function writeStoredPreference(key: string, value: string): void {
  const storage = safeLocalStorage();
  if (!storage) return;

  // 浏览器隐私模式可能禁用 localStorage，失败时保留当前页面状态即可。
  try {
    if (value) {
      storage.setItem(key, value);
    } else {
      storage.removeItem(key);
    }
  } catch {
    // 忽略本地持久化失败，不影响代理搜索主流程。
  }
}

export function RakkoSearchHome({
  disabled,
  skipIntro = false,
  closing = false,
  onBeforeNavigate,
  onSearch
}: {
  disabled: boolean;
  skipIntro?: boolean;
  closing?: boolean;
  onBeforeNavigate?: () => void;
  onSearch: (query: string) => Promise<void> | void;
}) {
  const [query, setQuery] = useState("");
  const [introPhase, setIntroPhase] = useState<IntroPhase>("greeting");
  const [greeting] = useState(currentGreeting);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [stageClosing, setStageClosing] = useState(false);
  const [wallpaperUrl, setWallpaperUrl] = useState(readStoredWallpaper);
  const [pendingWallpaperUrl, setPendingWallpaperUrl] =
    useState(readStoredWallpaper);
  const [blurIntensity, setBlurIntensity] = useState(readStoredBlurIntensity);
  const [pendingBlurIntensity, setPendingBlurIntensity] = useState(
    readStoredBlurIntensity
  );
  const [exitClosing, setExitClosing] = useState(false);
  const exitCloseTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const stageCloseTimerRef = useRef<number | null>(null);

  const hasWallpaper = Boolean(wallpaperUrl);
  const activeBlurIntensity = settingsOpen
    ? pendingBlurIntensity
    : blurIntensity;
  const wallpaperStyle: CSSProperties | undefined = hasWallpaper
    ? { backgroundImage: `url(${JSON.stringify(wallpaperUrl)})` }
    : undefined;
  const glassStyle: CSSProperties = {
    backdropFilter: `blur(${activeBlurIntensity}px)`,
    WebkitBackdropFilter: `blur(${activeBlurIntensity}px)`
  };
  const phase: IntroPhase = skipIntro ? "main" : introPhase;

  useEffect(() => {
    if (skipIntro) return;

    const welcomeTimer = window.setTimeout(() => setIntroPhase("welcome"), 1200);
    const mainTimer = window.setTimeout(() => setIntroPhase("main"), 2400);

    return () => {
      window.clearTimeout(welcomeTimer);
      window.clearTimeout(mainTimer);
    };
  }, [skipIntro]);

  useEffect(() => {
    writeStoredPreference(WALLPAPER_STORAGE_KEY, wallpaperUrl);
  }, [wallpaperUrl]);

  useEffect(() => {
    writeStoredPreference(BLUR_STORAGE_KEY, String(blurIntensity));
  }, [blurIntensity]);

  // 清理 stage 切换计时器与退出计时器
  useEffect(() => {
    return () => {
      if (stageCloseTimerRef.current !== null) {
        window.clearTimeout(stageCloseTimerRef.current);
      }
      if (exitCloseTimerRef.current !== null) {
        window.clearTimeout(exitCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== "main" || settingsOpen) return;

    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, skipIntro ? 0 : 220);

    return () => window.clearTimeout(focusTimer);
  }, [phase, settingsOpen, skipIntro]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (disabled) return;
    onBeforeNavigate?.();
    // 先播放离场动画，再导航
    if (!exitClosing) {
      setExitClosing(true);
      await new Promise<void>((resolve) => {
        exitCloseTimerRef.current = window.setTimeout(() => {
          exitCloseTimerRef.current = null;
          resolve();
        }, 240);
      });
    }
    await onSearch(trimmed);
  }

  async function handleShortcutClick(url: string) {
    onBeforeNavigate?.();
    if (!exitClosing) {
      setExitClosing(true);
      await new Promise<void>((resolve) => {
        exitCloseTimerRef.current = window.setTimeout(() => {
          exitCloseTimerRef.current = null;
          resolve();
        }, 240);
      });
    }
    await onSearch(url);
  }

  function animateStageSwitch(next: () => void) {
    if (stageClosing) return;
    setStageClosing(true);
    stageCloseTimerRef.current = window.setTimeout(() => {
      next();
      setStageClosing(false);
      stageCloseTimerRef.current = null;
    }, 200);
  }

  function openSettings() {
    setPendingWallpaperUrl(wallpaperUrl);
    setPendingBlurIntensity(blurIntensity);
    setSettingsOpen(true);
  }

  function toggleSettings() {
    if (settingsOpen) {
      animateStageSwitch(() => setSettingsOpen(false));
      return;
    }

    animateStageSwitch(() => openSettings());
  }

  function handleClearTheme() {
    setWallpaperUrl("");
    setPendingWallpaperUrl("");
    setBlurIntensity(DEFAULT_BLUR_INTENSITY);
    setPendingBlurIntensity(DEFAULT_BLUR_INTENSITY);
  }

  function handleApplyTheme() {
    setWallpaperUrl(pendingWallpaperUrl.trim());
    setBlurIntensity(pendingBlurIntensity);
    animateStageSwitch(() => setSettingsOpen(false));
  }

  function handlePendingBlurChange(value: string) {
    const nextValue = Number(value);
    setPendingBlurIntensity(
      Number.isFinite(nextValue) ? nextValue : DEFAULT_BLUR_INTENSITY
    );
  }

  const introText = phase === "greeting" ? greeting : "欢迎回来";

  const effectiveClosing = closing || exitClosing;
  const homeClass = [
    "rakko-search-home",
    skipIntro ? "instant" : "",
    effectiveClosing ? "closing" : "",
  ].filter(Boolean).join(" ");

  return (
    <section
      className={homeClass}
      aria-labelledby={phase === "main" ? "rakko-starter-title" : undefined}
    >
      {hasWallpaper ? (
        <div className="rakko-search-wallpaper" style={wallpaperStyle} />
      ) : null}
      <div className="rakko-search-shade" />

      {phase !== "main" ? (
        <div
          // 切换问候语和欢迎语时重挂载卡片，复用同一套入场动画。
          key={phase}
          className="rakko-intro-card"
          aria-live="polite"
        >
          {hasWallpaper ? (
            <span className="rakko-glass-fill" style={glassStyle} />
          ) : null}
          <h1>{introText}</h1>
        </div>
      ) : (
        <section
          className={
            settingsOpen
              ? "rakko-starter-panel settings-open"
              : "rakko-starter-panel"
          }
          aria-label={`${PRODUCT_NAME} 起始页`}
        >
          <button
            className={
              hasWallpaper
                ? "rakko-title-button has-wallpaper"
                : "rakko-title-button"
            }
            type="button"
            id="rakko-starter-title"
            aria-expanded={settingsOpen}
            aria-controls="rakko-starter-stage"
            onClick={toggleSettings}
          >
            {hasWallpaper ? (
              <span className="rakko-glass-fill" style={glassStyle} />
            ) : null}
            <span>{PRODUCT_NAME}</span>
          </button>

          <div className="rakko-starter-stage" id="rakko-starter-stage">
            {!settingsOpen ? (
              <>
                <form
                  className={[
                    hasWallpaper ? "rakko-search-form has-wallpaper" : "rakko-search-form",
                    stageClosing && !settingsOpen ? "closing" : "",
                  ].filter(Boolean).join(" ")}
                  onSubmit={handleSubmit}
                  aria-label={PRODUCT_NAME}
                >
                  {hasWallpaper ? (
                    <span className="rakko-glass-fill" style={glassStyle} />
                  ) : null}
                  <label className="rakko-search-field">
                    <Search size={20} aria-hidden="true" />
                    <input
                      ref={searchInputRef}
                      value={query}
                      onChange={(event) => setQuery(event.currentTarget.value)}
                      placeholder={DEFAULT_PROXY_PLACEHOLDER}
                      spellCheck={false}
                      autoComplete="off"
                      aria-label={`${PRODUCT_NAME} search`}
                    />
                  </label>
                  <button
                    className="rakko-search-submit"
                    type="submit"
                    disabled={disabled}
                    aria-label="Search"
                  >
                    <Search size={20} aria-hidden="true" />
                  </button>
                </form>

                <nav className={`rakko-quick-links${stageClosing && !settingsOpen ? " closing" : ""}`} aria-label="Quick links">
                  {STARTER_SHORTCUTS.map((shortcut) => (
                    <button
                      className={
                        hasWallpaper
                          ? "rakko-quick-link has-wallpaper"
                          : "rakko-quick-link"
                      }
                      type="button"
                      key={shortcut.url}
                      disabled={disabled}
                      onClick={() => void handleShortcutClick(shortcut.url)}
                    >
                      {hasWallpaper ? (
                        <span
                          className="rakko-glass-fill"
                          style={glassStyle}
                        />
                      ) : null}
                      <img
                        className="rakko-quick-link-icon"
                        src={shortcut.iconSrc}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                      />
                      <span>{shortcut.label}</span>
                    </button>
                  ))}
                </nav>
              </>
            ) : (
              <section
                className={[
                  hasWallpaper ? "rakko-theme-panel has-wallpaper" : "rakko-theme-panel",
                  stageClosing && settingsOpen ? "closing" : "",
                ].filter(Boolean).join(" ")}
                id="rakko-starter-settings"
                aria-label="Starter page settings"
              >
                {hasWallpaper ? (
                  <span className="rakko-glass-fill" style={glassStyle} />
                ) : null}
                <header className="rakko-theme-header">
                  <div>
                    <h2>Settings</h2>
                  </div>
                  <button
                    className="rakko-theme-icon-button"
                    type="button"
                    aria-label="Close settings"
                    onClick={() => setSettingsOpen(false)}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </header>

                <label className="rakko-theme-control">
                  <span>Wallpaper URL</span>
                  <input
                    value={pendingWallpaperUrl}
                    onChange={(event) =>
                      setPendingWallpaperUrl(event.currentTarget.value)
                    }
                    placeholder="https://images.unsplash.com/..."
                    spellCheck={false}
                  />
                </label>

                <label className="rakko-theme-control">
                  <span>
                    Blur Intensity
                    <strong>{pendingBlurIntensity}px</strong>
                  </span>
                  <input
                    type="range"
                    min="4"
                    max="80"
                    step="1"
                    value={pendingBlurIntensity}
                    onChange={(event) =>
                      handlePendingBlurChange(event.currentTarget.value)
                    }
                  />
                </label>

                <div className="rakko-theme-actions">
                  <button
                    className="rakko-theme-button"
                    type="button"
                    onClick={handleClearTheme}
                  >
                    <ImageOff size={16} aria-hidden="true" />
                    Clear
                  </button>
                  <button
                    className="rakko-theme-button primary"
                    type="button"
                    onClick={handleApplyTheme}
                  >
                    <Check size={16} aria-hidden="true" />
                    Apply Theme
                  </button>
                </div>
              </section>
            )}
          </div>

        </section>
      )}
    </section>
  );
}
