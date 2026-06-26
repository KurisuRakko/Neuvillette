/**
 * multiFrameController 纯函数级测试。
 *
 * 测试 controllerConfig、getSharedController 的同步/异步行为、
 * 以及 scramjetConfig 的站点标志生成。
 */
import { describe, expect, it } from "vitest";
import { controllerConfig, scramjetConfig } from "../src/multiFrameController";
import type { ScramjetRuntime } from "../src/multiFrameController";

// 创建一个最小的假 Scramjet runtime 用于测试 scramjetConfig
function fakeScramjetRuntime(
  overrides: Partial<ScramjetRuntime["defaultConfig"]["flags"]> = {}
): ScramjetRuntime {
  return {
    defaultConfig: {
      flags: {
        syncxhr: false,
        captureErrors: false,
        cleanErrors: true,
        sourcemaps: false,
        allowInvalidJs: false,
        allowFailedIntercepts: false,
        encapsulateWorkers: false,
        destructureRewrites: false,
        rewriterLogs: false,
        ...overrides,
      },
    },
    versionInfo: {
      version: "0.0.0-test",
      build: "test",
    },
  };
}

describe("controllerConfig", () => {
  it("returns consistent proxy prefix and resource paths", () => {
    const config = controllerConfig();
    expect(config.prefix).toBe("/proxy/");
    expect(config.scramjetPath).toBe("/scram/scramjet.js");
    expect(config.injectPath).toBe("/controller/controller.inject.js");
    expect(config.wasmPath).toBe("/scram/scramjet.wasm");
  });

  it("provides codec encode/decode that roundtrip", () => {
    const config = controllerConfig();
    const original = "https://example.com/page?a=1&b=2";
    const encoded = config.codec!.encode(original);
    const decoded = config.codec!.decode(encoded);
    expect(decoded).toBe(original);
  });
});

describe("scramjetConfig", () => {
  const siteGroups = {
    google: "google\\.com",
    microsoft: "microsoft\\.com",
    meta: "meta\\.com",
    socialLarge: "social\\.com",
    cdnStatic: "cdn\\.com",
  };

  it("builds site flags with all five default groups", () => {
    const runtime = fakeScramjetRuntime();
    const config = scramjetConfig(runtime, siteGroups, {});

    expect(Object.keys(config.siteFlags!)).toHaveLength(5);
    expect(config.siteFlags!["google\\.com"]).toBeDefined();
    expect(config.siteFlags!["cdn\\.com"]).toBeDefined();
  });

  it("applies CDN-specific flags that reduce worker encapsulation", () => {
    const runtime = fakeScramjetRuntime();
    const config = scramjetConfig(runtime, siteGroups, {});

    const cdnFlags = config.siteFlags!["cdn\\.com"] as Record<string, unknown>;
    expect(cdnFlags.encapsulateWorkers).toBe(false);
    expect(cdnFlags.destructureRewrites).toBe(false);
  });

  it("merges profile site flags on top of default groups", () => {
    const runtime = fakeScramjetRuntime();
    const profileFlags = {
      "custom\\.site": { syncxhr: false, sourcemaps: true },
    };
    const config = scramjetConfig(runtime, siteGroups, profileFlags);

    // profile flags 追加到 siteFlags
    const customFlags = config.siteFlags!["custom\\.site"] as Record<
      string,
      unknown
    >;
    expect(customFlags).toBeDefined();
    expect(customFlags.syncxhr).toBe(false);
    expect(customFlags.sourcemaps).toBe(true);
  });

  it("preserves default flags with overrides applied", () => {
    const runtime = fakeScramjetRuntime();
    const config = scramjetConfig(runtime, siteGroups, {});

    const defaultFlags = config.flags as Record<string, unknown>;
    // Overrides from scramjetConfig should be set
    expect(defaultFlags.syncxhr).toBe(true);
    expect(defaultFlags.encapsulateWorkers).toBe(true);
    // CDN defaults from fakeRuntime should be overridden
    expect(defaultFlags.captureErrors).toBe(true);
  });
});

describe("getSharedController error state", () => {
  it("exports as a callable function", async () => {
    // 动态导入以获取实际模块（getSharedController 在未初始化时抛出）
    const { getSharedController } = await import(
      "../src/multiFrameController"
    );
    expect(typeof getSharedController).toBe("function");

    // 未初始化时调用应抛出
    expect(() => getSharedController()).toThrow(
      "Controller not yet initialized"
    );
  });
});
