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

    function executeYouTubePatch(windowStub: Record<string, unknown>): void {
      const documentStub = {
        readyState: "complete",
        addEventListener: vi.fn()
      };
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
      // 4 patches with 1 rule each
      expect(allRules.length).toBe(4);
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
});
