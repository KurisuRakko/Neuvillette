/**
 * sitePatches 单元测试。
 *
 * 覆盖：AO3/YouTube/X 补丁规则的 hostPattern 匹配、
 * 脚本字符串非空、规则结构（position/timing）有效性、
 * 聚合规则数量。
 */
import { describe, expect, it, vi } from "vitest";
import {
  createAo3Patches,
  createDuckDuckGoPatches,
  createYouTubePatches,
  createXPatches,
  getAllSitePatches,
} from "../src/plugins/sitePatches";

describe("sitePatches", () => {
  function findWikipediaRule() {
    const rule = getAllSitePatches().find((candidate) =>
      candidate.hostPattern.test("en.wikipedia.org")
    );
    if (!rule) {
      throw new Error("Wikipedia patch rule was not registered");
    }
    return rule;
  }

  describe("createDuckDuckGoPatches", () => {
    const rules = createDuckDuckGoPatches();

    it("returns one rule", () => {
      expect(rules.length).toBe(1);
    });

    it("rule has valid hostPattern matching DuckDuckGo", () => {
      const rule = rules[0];
      expect(rule.hostPattern.test("duckduckgo.com")).toBe(true);
      expect(rule.hostPattern.test("lite.duckduckgo.com")).toBe(true);
    });

    it("rule hostPattern rejects non-DuckDuckGo hosts", () => {
      const rule = rules[0];
      expect(rule.hostPattern.test("example.com")).toBe(false);
      expect(rule.hostPattern.test("youtube.com")).toBe(false);
    });

    it("rule script patches DuckDuckGo visible branding", () => {
      expect(rules[0].script).toContain("DuckDuckGo");
      expect(rules[0].script).toContain("Neuvillette");
      expect(rules[0].script).toContain("patchDuckDuckGoBrand");
      expect(rules[0].script).toContain(".header");
    });

    it("rule script hides sponsored result blocks", () => {
      expect(rules[0].script).toContain("Sponsored");
      expect(rules[0].script).toContain("patchSponsoredResults");
      expect(rules[0].script).toContain("data-neuvillette-ad-hidden");
    });
  });

  describe("createAo3Patches", () => {
    const rules = createAo3Patches();

    it("returns one rule", () => {
      expect(rules.length).toBe(1);
    });

    it("rule has valid hostPattern matching AO3", () => {
      const rule = rules[0];
      expect(rule.hostPattern.test("archiveofourown.org")).toBe(true);
      expect(rule.hostPattern.test("www.archiveofourown.org")).toBe(true);
      expect(rule.hostPattern.test("ao3.org")).toBe(true);
    });

    it("rule hostPattern rejects non-AO3 hosts", () => {
      const rule = rules[0];
      expect(rule.hostPattern.test("youtube.com")).toBe(false);
      expect(rule.hostPattern.test("example.com")).toBe(false);
    });

    it("rule script is non-empty", () => {
      expect(rules[0].script.length).toBeGreaterThan(0);
    });

    it("rule script contains form action fix", () => {
      expect(rules[0].script).toContain("fixFormAction");
    });

    it("rule script contains AO3 legacy runtime guards", () => {
      expect(rules[0].script).toContain("installLegacyCaughtErrorNoiseFilter");
      expect(rules[0].script).toContain("installLegacyScramjetErrorFilter");
      expect(rules[0].script).toContain("installLegacyFunctionToStringGuard");
      expect(rules[0].script).toContain("installLegacySelectorProbeGuard");
      expect(rules[0].script).toContain("fallbackFunctionSource");
      expect(rules[0].script).toContain("ensureAo3JQueryAlias");
      expect(rules[0].script).toContain("Function.prototype.toString");
      expect(rules[0].script).toContain("window.$j");
    });

    it("legacy Function.prototype.toString guard tolerates non-function receivers", () => {
      const descriptor = Object.getOwnPropertyDescriptor(
        Function.prototype,
        "toString"
      );
      const jQuery = function jQuery() {};
      Object.assign(jQuery, {
        noConflict: () => jQuery
      });
      const windowStub = {
        location: { href: "https://archiveofourown.org/", origin: "https://archiveofourown.org" },
        jQuery,
        __neuvilletteReportIssue: vi.fn()
      };
      const documentStub = {
        readyState: "complete",
        addEventListener: vi.fn(),
        querySelectorAll: () => [],
        documentElement: {}
      };
      class TestMutationObserver {
        observe(): void {}
      }

      try {
        const execute = Function(
          "window",
          "document",
          "MutationObserver",
          "URL",
          "setTimeout",
          rules[0].script
        );
        execute(
          windowStub,
          documentStub,
          TestMutationObserver,
          URL,
          (callback: () => void) => {
            callback();
            return 0;
          }
        );

        expect(() => Function.prototype.toString.call(documentStub)).not.toThrow();
        const demoSource = Function.prototype.toString.call(function demo() {});
        const generatedFunction = Function("return 1;");
        const generatedSource = Function.prototype.toString.call(generatedFunction);

        expect(demoSource).toContain("function demo");
        expect(generatedSource).toContain("return 1;");
        expect(Function(`return ${generatedSource}`)()()).toBe(1);
        expect(windowStub.$j).toBe(jQuery);
        expect(windowStub.__neuvilletteReportIssue).not.toHaveBeenCalled();
      } finally {
        if (descriptor) {
          Object.defineProperty(Function.prototype, "toString", descriptor);
        }
      }
    });

    it("legacy console filter only suppresses known AO3 jQuery probe noise", () => {
      const descriptor = Object.getOwnPropertyDescriptor(
        Function.prototype,
        "toString",
      );
      const jQuery = function jQuery() {};
      Object.assign(jQuery, {
        noConflict: () => jQuery,
      });
      const warn = vi.fn();
      const error = vi.fn();
      const scramerr = vi.fn();
      const windowStub = {
        $scramerr: scramerr,
        console: { warn, error },
        location: {
          href: "https://archiveofourown.org/",
          origin: "https://archiveofourown.org",
        },
        jQuery,
        __neuvilletteReportIssue: vi.fn(),
      };
      const documentStub = {
        readyState: "complete",
        addEventListener: vi.fn(),
        querySelectorAll: () => [],
        documentElement: {},
      };
      class TestMutationObserver {
        observe(): void {}
      }

      try {
        const execute = Function(
          "window",
          "document",
          "MutationObserver",
          "URL",
          "setTimeout",
          rules[0].script,
        );
        execute(
          windowStub,
          documentStub,
          TestMutationObserver,
          URL,
          (callback: () => void) => {
            callback();
            return 0;
          },
        );

        const probeError = new Error(
          "Cannot read properties of undefined (reading 'childNodes')",
        );
        probeError.stack =
          "CAUGHT ERROR TypeError: Cannot read properties of undefined (reading 'childNodes')\n" +
          "    at https%3A%2F%2Fajax.googleapis.com%2Fajax%2Flibs%2Fjquery%2F1.9.0%2Fjquery.min.js:3:24872";
        windowStub.console.warn("CAUGHT ERROR", probeError);
        windowStub.console.error("CAUGHT ERROR", probeError);
        windowStub.console.warn("CAUGHT ERROR", new Error("real failure"));
        windowStub.$scramerr("CAUGHT ERROR", probeError);
        windowStub.$scramerr(probeError);
        windowStub.$scramerr("CAUGHT ERROR", new Error("real scram failure"));

        expect(warn).toHaveBeenCalledTimes(1);
        expect(error).not.toHaveBeenCalled();
        expect(scramerr).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(
          "CAUGHT ERROR",
          expect.objectContaining({ message: "real failure" }),
        );
        expect(scramerr).toHaveBeenCalledWith(
          "CAUGHT ERROR",
          expect.objectContaining({ message: "real scram failure" }),
        );
      } finally {
        if (descriptor) {
          Object.defineProperty(Function.prototype, "toString", descriptor);
        }
      }
    });

    it("legacy selector guard tolerates jQuery 1.9 invalid selector probes", () => {
      const originalElement = Object.getOwnPropertyDescriptor(
        globalThis,
        "Element",
      );
      const jQuery = function jQuery() {};
      Object.assign(jQuery, {
        noConflict: () => jQuery,
      });
      const windowStub = {
        location: {
          href: "https://archiveofourown.org/",
          origin: "https://archiveofourown.org",
        },
        jQuery,
        __neuvilletteReportIssue: vi.fn(),
      };
      const documentStub = {
        readyState: "complete",
        addEventListener: vi.fn(),
        querySelectorAll: () => [],
        documentElement: {},
      };
      class TestMutationObserver {
        observe(): void {}
      }
      class TestElement {
        querySelectorAll(selector: string): string[] {
          if (selector === "*,:x") {
            throw new SyntaxError("invalid selector probe");
          }
          return ["ok"];
        }

        webkitMatchesSelector(selector: string): boolean {
          if (selector === "[s!='']:x") {
            throw new SyntaxError("invalid selector probe");
          }
          return true;
        }
      }

      try {
        Object.defineProperty(globalThis, "Element", {
          configurable: true,
          value: TestElement,
        });

        const execute = Function(
          "window",
          "document",
          "MutationObserver",
          "URL",
          "setTimeout",
          rules[0].script,
        );
        execute(
          windowStub,
          documentStub,
          TestMutationObserver,
          URL,
          (callback: () => void) => {
            callback();
            return 0;
          },
        );

        const element = new TestElement();
        expect(element.querySelectorAll("*,:x")).toEqual([]);
        expect(element.webkitMatchesSelector("[s!='']:x")).toBe(false);
        expect(element.querySelectorAll("form")).toEqual(["ok"]);
      } finally {
        if (originalElement) {
          Object.defineProperty(globalThis, "Element", originalElement);
        } else {
          Reflect.deleteProperty(globalThis, "Element");
        }
      }
    });

    it("rule script contains pagination fix", () => {
      expect(rules[0].script).toContain("page");
    });

    it("rule position defaults to head", () => {
      expect(rules[0].position).toBe("head");
    });

    it("rule timing defaults to immediate", () => {
      expect(rules[0].timing).toBe("immediate");
    });
  });

  describe("createYouTubePatches", () => {
    const rules = createYouTubePatches();

    it("returns one rule", () => {
      expect(rules.length).toBe(1);
    });

    it("rule has valid hostPattern", () => {
      expect(rules[0].hostPattern.test("www.youtube.com")).toBe(true);
      expect(rules[0].hostPattern.test("youtu.be")).toBe(true);
      expect(rules[0].hostPattern.test("googlevideo.com")).toBe(true);
    });

    it("rule hostPattern rejects non-YouTube hosts", () => {
      expect(rules[0].hostPattern.test("twitter.com")).toBe(false);
    });

    it("rule script is non-empty", () => {
      expect(rules[0].script.length).toBeGreaterThan(0);
    });

    it("rule script contains video error monitoring", () => {
      expect(rules[0].script).toContain("MEDIA_ERR");
    });

    it("rule script contains __neuvilletteReportIssue", () => {
      expect(rules[0].script).toContain("__neuvilletteReportIssue");
    });

    it("rule script contains streamingData check", () => {
      expect(rules[0].script).toContain("streamingData");
    });

    it("rule script seeds non-personal default cookies", () => {
      expect(rules[0].script).toContain("CONSENT=YES+");
      expect(rules[0].script).toContain("SOCS=");
      expect(rules[0].script).toContain("PREF=hl=en&gl=US");
    });

    it("rule script only soft-fails Storage receiver Illegal invocation errors", () => {
      const script = rules[0].script;
      const guardStart = script.indexOf("function installStorageApiGuard()");
      const guardEnd = script.indexOf("function isFragileYouTubeVideoType");

      expect(guardStart).toBeGreaterThanOrEqual(0);
      expect(guardEnd).toBeGreaterThan(guardStart);

      const storageGuard = script.slice(guardStart, guardEnd);
      expect(storageGuard).toContain("/Illegal invocation/i.test");
      expect(storageGuard.match(/return null;/g)?.length).toBeGreaterThanOrEqual(2);
      expect(storageGuard.match(/throw error;/g)?.length).toBe(2);
    });

    function executeYouTubePatch(windowStub: Record<string, unknown>): void {
      let cookieJar = "";
      const documentStub = {
        readyState: "complete",
        addEventListener: vi.fn()
      };
      Object.defineProperty(documentStub, "cookie", {
        get: () => cookieJar,
        set: (value: string) => {
          cookieJar = cookieJar ? `${cookieJar}; ${value}` : value;
        },
        configurable: true,
      });
      const execute = Function(
        "window",
        "document",
        "setTimeout",
        rules[0].script
      );

      execute(
        windowStub,
        documentStub,
        (callback: () => void) => {
          callback();
          return 0;
        }
      );
    }

    it("writes the YouTube default cookies through document.cookie", () => {
      let cookieJar = "";
      const documentStub = {
        readyState: "complete",
        addEventListener: vi.fn()
      };
      Object.defineProperty(documentStub, "cookie", {
        get: () => cookieJar,
        set: (value: string) => {
          cookieJar = cookieJar ? `${cookieJar}; ${value}` : value;
        },
        configurable: true,
      });
      const execute = Function(
        "window",
        "document",
        "setTimeout",
        rules[0].script
      );

      execute(
        {
          performance: { mark: vi.fn() },
          console: { warn: vi.fn(), error: vi.fn() }
        },
        documentStub,
        (callback: () => void) => {
          callback();
          return 0;
        }
      );

      expect(cookieJar).toContain("CONSENT=YES+");
      expect(cookieJar).toContain("SOCS=");
      expect(cookieJar).toContain("PREF=hl=en&gl=US");
    });

    it("guards negative performance.mark startTime without changing normal marks", () => {
      const nativeMark = vi.fn();
      const performanceStub = { mark: nativeMark };
      const windowStub = {
        performance: performanceStub,
        console: { warn: vi.fn(), error: vi.fn() }
      };

      executeYouTubePatch(windowStub);

      const patchedMark = performanceStub.mark as (
        name: string,
        options?: { startTime?: number; detail?: unknown }
      ) => void;
      const negativeOptions = { startTime: -12, detail: { source: "youtube" } };
      const safeOptions = { startTime: 23, detail: "native" };

      expect(() => patchedMark("mark_cfg", negativeOptions)).not.toThrow();
      expect(nativeMark).toHaveBeenCalledWith("mark_cfg", {
        startTime: 0,
        detail: { source: "youtube" }
      });
      expect(negativeOptions.startTime).toBe(-12);

      patchedMark("mark_bs", safeOptions);
      patchedMark("mark_plain");

      expect(nativeMark).toHaveBeenCalledWith("mark_bs", safeOptions);
      expect(nativeMark).toHaveBeenCalledWith("mark_plain");
    });

    it("installs the YouTube performance guard idempotently", () => {
      const nativeMark = vi.fn();
      const performanceStub = { mark: nativeMark };
      const windowStub = {
        performance: performanceStub,
        console: { warn: vi.fn(), error: vi.fn() }
      };

      executeYouTubePatch(windowStub);
      const firstPatchedMark = performanceStub.mark;
      executeYouTubePatch(windowStub);

      expect(performanceStub.mark).toBe(firstPatchedMark);
    });

    it("disables fragile YouTube video codec probes while preserving H.264 and audio checks", () => {
      const nativeIsTypeSupported = vi.fn(() => true);
      const nativeCanPlayType = vi.fn(() => "probably");
      const mediaElementPrototype = { canPlayType: nativeCanPlayType };
      const windowStub = {
        performance: { mark: vi.fn() },
        console: { warn: vi.fn(), error: vi.fn() },
        MediaSource: { isTypeSupported: nativeIsTypeSupported },
        HTMLMediaElement: { prototype: mediaElementPrototype },
      };

      executeYouTubePatch(windowStub);

      const mediaSource = windowStub.MediaSource as {
        isTypeSupported: (type: string) => boolean;
      };
      const mediaElement = mediaElementPrototype as {
        canPlayType: (type: string) => string;
      };

      expect(
        mediaSource.isTypeSupported('video/webm; codecs="vp9"'),
      ).toBe(false);
      expect(
        mediaSource.isTypeSupported('video/mp4; codecs="vp09.00.10.08"'),
      ).toBe(false);
      expect(
        mediaElement.canPlayType('video/webm; codecs="vp09.00.51.08"'),
      ).toBe("");
      expect(
        mediaSource.isTypeSupported('video/mp4; codecs="av01.0.08M.08"'),
      ).toBe(false);
      expect(
        mediaElement.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"'),
      ).toBe("");
      expect(
        mediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"'),
      ).toBe(true);
      expect(
        mediaElement.canPlayType('audio/webm; codecs="opus"'),
      ).toBe("probably");
      expect(nativeIsTypeSupported).toHaveBeenCalledTimes(1);
      expect(nativeIsTypeSupported).toHaveBeenCalledWith(
        'video/mp4; codecs="avc1.42E01E"',
      );
      expect(nativeCanPlayType).toHaveBeenCalledTimes(1);
      expect(nativeCanPlayType).toHaveBeenCalledWith(
        'audio/webm; codecs="opus"',
      );
    });

    it("keeps YouTube mediaCapabilities aligned with the codec guard", async () => {
      const nativeDecodingInfo = vi.fn(() =>
        Promise.resolve({
          supported: true,
          smooth: true,
          powerEfficient: true,
          keySystemAccess: null,
        }),
      );
      const mediaCapabilities = { decodingInfo: nativeDecodingInfo };
      const windowStub = {
        performance: { mark: vi.fn() },
        console: { warn: vi.fn(), error: vi.fn() },
        navigator: { mediaCapabilities },
      };

      executeYouTubePatch(windowStub);

      const decodingInfo = mediaCapabilities.decodingInfo as (config: {
        type: string;
        video?: { contentType: string };
      }) => Promise<MediaCapabilitiesDecodingInfo>;
      await expect(decodingInfo({
        type: "media-source",
        video: { contentType: 'video/webm; codecs="vp09.00.10.08"' },
      })).resolves.toMatchObject({ supported: false, smooth: false });
      await expect(decodingInfo({
        type: "media-source",
        video: { contentType: 'video/mp4; codecs="av01.0.08M.08"' },
      })).resolves.toMatchObject({ supported: false, smooth: false });
      await expect(decodingInfo({
        type: "media-source",
        video: { contentType: 'video/mp4; codecs="avc1.42E01E"' },
      })).resolves.toMatchObject({ supported: true, smooth: true });

      expect(nativeDecodingInfo).toHaveBeenCalledTimes(1);
    });

    it("removes SABR streaming URLs from YouTube player responses", () => {
      const jsonApi = { parse: JSON.parse };
      const windowStub = {
        performance: { mark: vi.fn() },
        console: { warn: vi.fn(), error: vi.fn() },
        JSON: jsonApi,
      } as Record<string, unknown>;

      executeYouTubePatch(windowStub);
      windowStub.ytInitialPlayerResponse = {
        streamingData: {
          serverAbrStreamingUrl: "https://rr1.googlevideo.com/videoplayback?sabr=1",
          formats: [{ itag: 18 }],
        },
      };
      const parsed = jsonApi.parse(JSON.stringify({
        streamingData: {
          serverAbrStreamingUrl: "https://rr2.googlevideo.com/videoplayback?sabr=1",
          adaptiveFormats: [{ itag: 136 }],
        },
      })) as {
        streamingData: {
          serverAbrStreamingUrl?: string;
          formats?: Array<{ itag: number }>;
          adaptiveFormats?: Array<{ itag: number }>;
        };
      };

      const initial = windowStub.ytInitialPlayerResponse as {
        streamingData: {
          serverAbrStreamingUrl?: string;
          formats: Array<{ itag: number }>;
        };
      };
      expect(initial.streamingData.serverAbrStreamingUrl).toBeUndefined();
      expect(initial.streamingData.formats).toEqual([{ itag: 18 }]);
      expect(parsed.streamingData.serverAbrStreamingUrl).toBeUndefined();
      expect(parsed.streamingData.adaptiveFormats).toEqual([{ itag: 136 }]);
    });

    it("tolerates YouTube Function.prototype.toString probes with non-functions", () => {
      const descriptor = Object.getOwnPropertyDescriptor(
        Function.prototype,
        "toString",
      );
      const windowStub = {
        Function,
        performance: { mark: vi.fn() },
        console: { warn: vi.fn(), error: vi.fn() },
      };

      try {
        executeYouTubePatch(windowStub);

        expect(() => Function.prototype.toString.call({})).not.toThrow();
        expect(Function.prototype.toString.call({})).toBe("[object Object]");
        expect(Function.prototype.toString.call(function demo() {})).toContain(
          "function demo",
        );
      } finally {
        if (descriptor) {
          Object.defineProperty(Function.prototype, "toString", descriptor);
        }
      }
    });

    it("normalizes YouTube Storage API missing values to native null semantics", () => {
      class StorageStub {
        getItem(key: string): string | undefined {
          return key === "present" ? "value" : undefined;
        }

        key(index: number): string | undefined {
          return index === 0 ? "present" : undefined;
        }
      }
      const windowStub = {
        performance: { mark: vi.fn() },
        console: { warn: vi.fn(), error: vi.fn() },
        Storage: StorageStub,
      };
      const storage = new StorageStub();

      executeYouTubePatch(windowStub);

      expect(storage.getItem("present")).toBe("value");
      expect(storage.getItem("missing")).toBeNull();
      expect(storage.key(0)).toBe("present");
      expect(storage.key(1)).toBeNull();
    });

    it("filters only the known YouTube Polymer logo JSON noise", () => {
      const warn = vi.fn();
      const error = vi.fn();
      const scramerr = vi.fn();
      const windowStub = {
        performance: { mark: vi.fn() },
        console: { warn, error },
        $scramerr: scramerr
      };
      const logoNoise = new SyntaxError(
        'Unexpected token Y, "YOUTUBE_LOGO" is not valid JSON'
      );
      logoNoise.stack =
        'SyntaxError: Unexpected token Y, "YOUTUBE_LOGO" is not valid JSON\n' +
        "    at Q._deserializeValue (https%3A%2F%2Fwww.youtube.com%2Fs%2F_%2Fytmainappweb%2Fkevlar_base_module:11100:114)\n" +
        "    at q.attributeChangedCallback (https%3A%2F%2Fwww.youtube.com%2Fs%2F_%2Fytmainappweb%2Fkevlar_base_module:11075:100)";
      const realJsonError = new SyntaxError(
        'Unexpected token Y, "YOUTUBE_LOGO" is not valid JSON'
      );
      const realRuntimeError = new TypeError("real YouTube runtime failure");

      executeYouTubePatch(windowStub);

      (windowStub.console.warn as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        logoNoise
      );
      (windowStub.console.error as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        logoNoise
      );
      (windowStub.$scramerr as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        logoNoise
      );
      (windowStub.console.warn as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        realJsonError
      );
      (windowStub.console.error as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        realRuntimeError
      );
      (windowStub.$scramerr as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        realRuntimeError
      );

      expect(warn).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledTimes(1);
      expect(scramerr).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("CAUGHT ERROR", realJsonError);
      expect(error).toHaveBeenCalledWith("CAUGHT ERROR", realRuntimeError);
      expect(scramerr).toHaveBeenCalledWith(
        "CAUGHT ERROR",
        realRuntimeError
      );
    });

    it("filters only known YouTube remote storage caught-error noise", () => {
      const warn = vi.fn();
      const error = vi.fn();
      const scramerr = vi.fn();
      const windowStub = {
        performance: { mark: vi.fn() },
        console: { warn, error },
        $scramerr: scramerr
      };
      const remoteStorageNoise = new Error(
        "Storage: Invalid value was encountered"
      );
      remoteStorageNoise.stack =
        "CAUGHT ERROR Storage: Invalid value was encountered\n" +
        "    at mxa (https%3A%2F%2Fwww.youtube.com%2Fs%2Fplayer%2F1cf32b49%2Fplayer_es6.vflset%2Fen_US%2Fremote.js:8:12)\n" +
        "    at OmQ (https%3A%2F%2Fwww.youtube.com%2Fs%2Fplayer%2F1cf32b49%2Fplayer_es6.vflset%2Fen_US%2Fremote.js:9:22)";
      const remoteJsonNoise = new SyntaxError(
        'Unexpected token y, "youtube-desktop" is not valid JSON'
      );
      remoteJsonNoise.stack =
        'CAUGHT ERROR SyntaxError: Unexpected token y, "youtube-desktop" is not valid JSON\n' +
        "    at JSON.parse (<anonymous>)\n" +
        "    at Tgr (https%3A%2F%2Fwww.youtube.com%2Fs%2Fplayer%2F1cf32b49%2Fplayer_es6.vflset%2Fen_US%2Fremote.js:292:69)\n" +
        "    at g.M2.create (https%3A%2F%2Fwww.youtube.com%2Fs%2Fplayer%2F1cf32b49%2Fplayer_es6.vflset%2Fen_US%2Fremote.js:569:321)";
      const genericStorageError = new Error(
        "Storage: Invalid value was encountered"
      );

      executeYouTubePatch(windowStub);

      (windowStub.console.warn as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        remoteStorageNoise
      );
      (windowStub.console.error as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        remoteStorageNoise
      );
      (windowStub.$scramerr as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        remoteStorageNoise
      );
      (windowStub.console.warn as (...args: unknown[]) => void)([
        "CAUGHT ERROR",
        remoteJsonNoise,
        { handled: true }
      ]);
      (windowStub.console.warn as (...args: unknown[]) => void)(
        "CAUGHT ERROR Array(3)"
      );
      (windowStub.console.error as (...args: unknown[]) => void)(
        "CAUGHT ERROR Array(15)"
      );
      (windowStub.$scramerr as (...args: unknown[]) => void)(
        "CAUGHT ERROR Array(3)"
      );
      (windowStub.console.warn as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        genericStorageError
      );
      (windowStub.console.error as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        new TypeError("real player failure")
      );
      (windowStub.$scramerr as (...args: unknown[]) => void)(
        "CAUGHT ERROR",
        genericStorageError
      );

      expect(warn).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledTimes(1);
      expect(scramerr).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("CAUGHT ERROR", genericStorageError);
      expect(error).toHaveBeenCalledWith(
        "CAUGHT ERROR",
        expect.objectContaining({ message: "real player failure" }),
      );
      expect(scramerr).toHaveBeenCalledWith(
        "CAUGHT ERROR",
        genericStorageError
      );
    });
  });

  describe("createXPatches", () => {
    const rules = createXPatches();

    it("returns one rule", () => {
      expect(rules.length).toBe(1);
    });

    it("rule has valid hostPattern", () => {
      expect(rules[0].hostPattern.test("twitter.com")).toBe(true);
      expect(rules[0].hostPattern.test("x.com")).toBe(true);
      expect(rules[0].hostPattern.test("twimg.com")).toBe(true);
      expect(rules[0].hostPattern.test("pbs.twimg.com")).toBe(true);
    });

    it("rule hostPattern rejects non-X hosts", () => {
      expect(rules[0].hostPattern.test("youtube.com")).toBe(false);
    });

    it("rule script is non-empty", () => {
      expect(rules[0].script.length).toBeGreaterThan(0);
    });

    it("rule script contains login wall detection", () => {
      expect(rules[0].script).toContain("detectLoginWall");
    });

    it("rule script contains login selectors", () => {
      expect(rules[0].script).toContain("loginButton");
    });

    it("rule script reports login_required", () => {
      expect(rules[0].script).toContain("login_required");
    });
  });

  describe("getAllSitePatches", () => {
    it("returns combined rules from all patches", () => {
      const allRules = getAllSitePatches();
      // DuckDuckGo + AO3 + YouTube + X + Google Services + Microsoft 365 + LinkedIn + CAPTCHA Guard
      // + DataDome + PerimeterX + Turnstile + Arkose + Akamai + Kasada + GeeTest (anti-bot patches)
      expect(allRules.length).toBeGreaterThanOrEqual(8);
    });

    it("all rules have valid InjectionRule structure", () => {
      for (const rule of getAllSitePatches()) {
        expect(rule.hostPattern).toBeInstanceOf(RegExp);
        expect(typeof rule.script).toBe("string");
        expect(rule.script.length).toBeGreaterThan(0);
        if (rule.position) {
          expect(["head", "body"]).toContain(rule.position);
        }
        if (rule.timing) {
          expect(["immediate", "domReady"]).toContain(rule.timing);
        }
      }
    });

  });

  describe("Wikipedia extra patch", () => {
    it("generates a parseable patch script", () => {
      const rule = findWikipediaRule();

      expect(() => Function(rule.script)).not.toThrow();
    });

    it("normalizes double-proxied Wikimedia image URLs", () => {
      const rule = findWikipediaRule();
      const nestedUrl =
        "https%3A%2F%2Fen.wikipedia.org%2Fproxy%2Fhttps%3A%2F%2Fupload.wikimedia.org%2Fwikipedia%2Fcommons%2Fthumb%2F0%2F01%2FYuan_Dynasty_revised.png%2F120px-Yuan_Dynasty_revised.png%2F";
      const attrs = new Map<string, string>([
        ["src", nestedUrl],
        ["srcset", `${nestedUrl} 1x, ${nestedUrl} 2x`],
      ]);
      const img = {
        tagName: "IMG",
        nodeType: 1,
        getAttribute: (name: string) => attrs.get(name) || "",
        setAttribute: (name: string, value: string) => {
          attrs.set(name, value);
        },
        src: "",
        srcset: "",
      };
      const documentStub = {
        readyState: "complete",
        documentElement: {},
        addEventListener: vi.fn(),
        querySelectorAll: () => [img],
      };
      class TestMutationObserver {
        observe(): void {}
      }

      const execute = Function(
        "window",
        "document",
        "MutationObserver",
        "console",
        rule.script,
      );
      execute(
        { __neuvilletteWikipediaPatchInstalled: false },
        documentStub,
        TestMutationObserver,
        { info: vi.fn() },
      );

      expect(attrs.get("src")).toBe(
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Yuan_Dynasty_revised.png/120px-Yuan_Dynasty_revised.png/",
      );
      expect(attrs.get("srcset")).toBe(
        "https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Yuan_Dynasty_revised.png/120px-Yuan_Dynasty_revised.png/ 1x, https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Yuan_Dynasty_revised.png/120px-Yuan_Dynasty_revised.png/ 2x",
      );
    });
  });
});
