/**
 * transportHeadersResource 单元测试。
 *
 * 覆盖现代 Web 资源的通用请求头推断，避免兼容逻辑只服务少数站点。
 */
import { describe, expect, it } from "vitest";
import { withBrowserCompatibilityHeaders } from "../src/transportHeaders";

const browserSource = {
  userAgent: "Test Browser",
  languages: ["en-US"],
};

describe("transportHeaders resource inference", () => {
  it("treats service workers as worker-like browser requests", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://app.example.com/service-worker.js"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "serviceworker"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "same-origin"]);
    expect(headers).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    expect(headers).toContainEqual(["Referer", "https://app.example.com/"]);
  });

  it("treats dedicated worker scripts as worker subresources", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/assets/render.worker.mjs"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "worker"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "same-origin"]);
    expect(headers).toContainEqual(["Referer", "https://cdn.example.com/"]);
  });

  it("keeps JSON, wasm, and streaming fetches in empty/cors mode", () => {
    const jsonHeaders = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://api.example.com/manifest.json"),
    });
    const wasmHeaders = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://app.example.com/pkg/app.wasm"),
    });
    const sseHeaders = withBrowserCompatibilityHeaders(
      [["Accept", "text/event-stream"]],
      browserSource,
      { remote: new URL("https://api.example.com/events") }
    );

    for (const headers of [jsonHeaders, wasmHeaders, sseHeaders]) {
      expect(headers).toContainEqual(["Sec-Fetch-Dest", "empty"]);
      expect(headers).toContainEqual(["Sec-Fetch-Mode", "cors"]);
      expect(headers).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    }
  });

  it("does not classify PWA manifests as video requests", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://app.example.com/site.webmanifest"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "manifest"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "cors"]);
    expect(headers).toContainEqual([
      "Accept",
      "application/manifest+json,*/*;q=0.1",
    ]);
  });

  // -- Video resources --

  it("infers video destination from media URL extension", () => {
    const mp4Headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/video.mp4"),
    });
    const webmHeaders = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/clip.webm"),
    });

    for (const headers of [mp4Headers, webmHeaders]) {
      expect(headers).toContainEqual(["Sec-Fetch-Dest", "video"]);
      expect(headers).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
      expect(headers).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    }
  });

  it("infers video destination from Accept header", () => {
    const headers = withBrowserCompatibilityHeaders(
      [["Accept", "video/mp4,video/webm,*/*;q=0.8"]],
      browserSource,
      { remote: new URL("https://cdn.example.com/stream") }
    );

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "video"]);
  });

  it("assigns low priority to video subresources", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/video.mp4"),
    });

    expect(headers).toContainEqual(["Priority", "u=4, i"]);
  });

  // -- Font resources --

  it("infers font destination from URL extension", () => {
    const woffHeaders = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/fonts/roboto.woff2"),
    });
    const ttfHeaders = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/fonts/custom.ttf"),
    });

    for (const headers of [woffHeaders, ttfHeaders]) {
      expect(headers).toContainEqual(["Sec-Fetch-Dest", "font"]);
      expect(headers).toContainEqual(["Sec-Fetch-Mode", "cors"]);
      expect(headers).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    }
  });

  it("infers font destination from Accept header with font/ MIME type", () => {
    const headers = withBrowserCompatibilityHeaders(
      [["Accept", "font/woff2,font/woff,*/*;q=0.1"]],
      browserSource,
      { remote: new URL("https://cdn.example.com/fonts/icon") }
    );

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "font"]);
  });

  it("includes font Accept header for woff2 resources", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/fonts/roboto.woff2"),
    });

    expect(headers).toContainEqual([
      "Accept",
      "application/font-woff2,application/font-woff,*/*;q=0.1",
    ]);
  });

  // -- Script resources --

  it("infers script destination from URL extension", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/bundle.js"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "script"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
    expect(headers).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    expect(headers).toContainEqual(["Referer", "https://cdn.example.com/"]);
  });

  // -- Style resources --

  it("infers style destination from URL extension", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/style.css"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "style"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
    expect(headers).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    expect(headers).toContainEqual([
      "Accept",
      "text/css,*/*;q=0.1",
    ]);
  });

  // -- Image resources --

  it("infers image destination from URL extension", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/photo.png"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "image"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
    expect(headers).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
  });

  // -- Audio resources --

  it("infers audio destination from URL extension", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/podcast.mp3"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "audio"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
  });

  // -- Track resources --

  it("infers track destination from VTT extension", () => {
    const headers = withBrowserCompatibilityHeaders([], browserSource, {
      remote: new URL("https://cdn.example.com/subtitles.vtt"),
    });

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "track"]);
    expect(headers).toContainEqual(["Accept", "text/vtt,*/*;q=0.1"]);
  });
});
