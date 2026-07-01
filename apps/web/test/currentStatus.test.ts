import { describe, expect, it } from "vitest";
import { bytesForResourceEntry, formatNetworkStatus } from "../src/CurrentStatus";

describe("CurrentStatus", () => {
  it("formats offline state", () => {
    expect(formatNetworkStatus({
      online: false,
      bytesPerSecond: 0,
      totalBytes: 0,
      resourceCount: 0
    })).toEqual({
      label: "离线",
      detail: "网络断开",
    });
  });

  it("formats observed transfer rate and session total", () => {
    expect(
      formatNetworkStatus({
        online: true,
        bytesPerSecond: 1536,
        totalBytes: 1024 * 1024 * 2.25,
        resourceCount: 8,
      })
    ).toEqual({
      label: "收发中",
      detail: "1.5 KB/s · 2.3 MB",
    });
  });

  it("shows connected state when no bytes were observed but network is up", () => {
    expect(formatNetworkStatus({
      online: true,
      bytesPerSecond: 0,
      totalBytes: 0,
      resourceCount: 0
    })).toEqual({
      label: "在线",
      detail: "已连接",
    });
  });

  it("shows accumulated traffic instead of idle when network is up", () => {
    expect(formatNetworkStatus({
      online: true,
      bytesPerSecond: 0,
      totalBytes: 512,
      resourceCount: 2,
      saveData: true
    })).toEqual({
      label: "在线",
      detail: "累计 512 B",
    });
  });

  it("prefers transferSize and falls back to body sizes", () => {
    expect(bytesForResourceEntry({
      name: "https://example.com/app.js",
      startTime: 1,
      transferSize: 4096,
      encodedBodySize: 2048,
      decodedBodySize: 8192
    })).toBe(4096);
    expect(bytesForResourceEntry({
      name: "https://example.com/app.css",
      startTime: 2,
      transferSize: 0,
      encodedBodySize: 2048,
      decodedBodySize: 8192
    })).toBe(2048);
  });
});
