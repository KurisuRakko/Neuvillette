import { describe, expect, it } from "vitest";
import {
  ADVANCED_COMPATIBILITY_STORAGE_KEY,
  DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
  FLOATING_CONTROL_POSITION_STORAGE_KEY,
  SEARCH_ENGINE_DEFAULT_VERSION_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
  TOOLBAR_COLLAPSED_STORAGE_KEY,
  USER_AGENT_DEFAULT_VERSION_STORAGE_KEY,
  clampFloatingControlPosition,
  defaultFloatingControlPosition,
  parseAdvancedCompatibilityPreferences,
  parseFloatingControlPosition,
  readAdvancedCompatibilityPreference,
  readFloatingControlPositionPreference,
  readThemeModePreference,
  readToolbarCollapsedPreference,
  themeAttributeForMode,
  writeAdvancedCompatibilityPreference,
  writeFloatingControlPositionPreference,
  writeThemeModePreference,
  writeToolbarCollapsedPreference
} from "../src/uiPreferences";

class MemoryStorage {
  private values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe("ui preferences", () => {
  it("persists toolbar collapsed preference", () => {
    const storage = new MemoryStorage();

    expect(readToolbarCollapsedPreference(storage)).toBe(false);
    writeToolbarCollapsedPreference(true, storage);

    expect(storage.getItem(TOOLBAR_COLLAPSED_STORAGE_KEY)).toBe("1");
    expect(readToolbarCollapsedPreference(storage)).toBe(true);
  });

  it("normalizes theme mode preference", () => {
    const storage = new MemoryStorage();

    expect(readThemeModePreference(storage)).toBe("system");
    storage.setItem(THEME_MODE_STORAGE_KEY, "solarized");
    expect(readThemeModePreference(storage)).toBe("system");

    writeThemeModePreference("dark", storage);
    expect(readThemeModePreference(storage)).toBe("dark");
    expect(themeAttributeForMode("system")).toBeNull();
    expect(themeAttributeForMode("light")).toBe("light");
  });

  it("defaults advanced compatibility preferences to compatibility first", () => {
    const storage = new MemoryStorage();

    expect(readAdvancedCompatibilityPreference(storage)).toEqual(
      DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES
    );
    expect(readAdvancedCompatibilityPreference(storage)).toMatchObject({
      blockWebRtc: false,
      fingerprintGuard: false,
      sitePatches: true,
      webSocketProxy: true,
      navigationPreflight: false,
      userAgentMode: "debian-firefox-132-esr",
      searchEngine: "google"
    });
  });

  it("migrates the old browser UA default to Debian Firefox ESR once", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      ADVANCED_COMPATIBILITY_STORAGE_KEY,
      JSON.stringify({
        ...DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
        userAgentMode: "browser",
      })
    );

    expect(readAdvancedCompatibilityPreference(storage)).toMatchObject({
      userAgentMode: "debian-firefox-132-esr",
    });

    storage.setItem(USER_AGENT_DEFAULT_VERSION_STORAGE_KEY, "1");
    expect(readAdvancedCompatibilityPreference(storage)).toMatchObject({
      userAgentMode: "browser",
    });
  });

  it("parses and stores advanced compatibility preferences safely", () => {
    const storage = new MemoryStorage();

    expect(parseAdvancedCompatibilityPreferences("not-json")).toEqual(
      DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES
    );
    storage.setItem(
      ADVANCED_COMPATIBILITY_STORAGE_KEY,
      JSON.stringify({
        blockWebRtc: true,
        fingerprintGuard: true,
        acceptLanguage: "zh-CN",
        userAgentMode: "debian-firefox-132-esr",
        serviceWorkerMode: "strict-hide",
        sitePatches: "bad"
      })
    );

    expect(readAdvancedCompatibilityPreference(storage)).toMatchObject({
      blockWebRtc: true,
      fingerprintGuard: true,
      acceptLanguage: "zh-CN",
      userAgentMode: "debian-firefox-132-esr",
      serviceWorkerMode: "strict-hide",
      sitePatches: true
    });

    writeAdvancedCompatibilityPreference(
      {
        ...DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
        webSocketProxy: false,
        navigationPreflight: true
      },
      storage
    );
    expect(
      JSON.parse(storage.getItem(ADVANCED_COMPATIBILITY_STORAGE_KEY) || "{}")
    ).toMatchObject({
      webSocketProxy: false,
      navigationPreflight: true
    });
  });

  it("migrates the old DuckDuckGo default to Google once", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      ADVANCED_COMPATIBILITY_STORAGE_KEY,
      JSON.stringify({
        ...DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
        searchEngine: "ddg-lite"
      })
    );

    expect(readAdvancedCompatibilityPreference(storage).searchEngine).toBe(
      "google"
    );

    writeAdvancedCompatibilityPreference(
      {
        ...DEFAULT_ADVANCED_COMPATIBILITY_PREFERENCES,
        searchEngine: "ddg-lite"
      },
      storage
    );

    expect(storage.getItem(SEARCH_ENGINE_DEFAULT_VERSION_STORAGE_KEY)).toBe("2");
    expect(readAdvancedCompatibilityPreference(storage).searchEngine).toBe(
      "ddg-lite"
    );
  });

  it("parses and stores floating control position", () => {
    const storage = new MemoryStorage();

    expect(parseFloatingControlPosition("not-json")).toBeNull();
    expect(parseFloatingControlPosition('{"x":10,"y":"bad"}')).toBeNull();

    writeFloatingControlPositionPreference({ x: 120, y: 80 }, storage);
    expect(storage.getItem(FLOATING_CONTROL_POSITION_STORAGE_KEY)).toBe(
      '{"x":120,"y":80}'
    );
    expect(readFloatingControlPositionPreference(storage)).toEqual({
      x: 120,
      y: 80
    });
  });

  it("clamps floating control position into the viewport", () => {
    // defaults: width 148, height 44, margin 12
    expect(
      clampFloatingControlPosition(
        { x: -100, y: 999 },
        { width: 320, height: 220 }
      )
    ).toEqual({ x: 12, y: 164 });

    expect(defaultFloatingControlPosition({ width: 320, height: 220 })).toEqual({
      x: 160,
      y: 64
    });
  });

  it("accepts a legacy number controlSize", () => {
    expect(
      clampFloatingControlPosition(
        { x: -100, y: 999 },
        { width: 320, height: 220 },
        48
      )
    ).toEqual({ x: 12, y: 160 });
  });

  it("accepts an explicit FloatingControlSize", () => {
    expect(
      clampFloatingControlPosition(
        { x: 50, y: 50 },
        { width: 320, height: 220 },
        { width: 100, height: 40 }
      )
    ).toEqual({ x: 50, y: 50 });
  });
});
