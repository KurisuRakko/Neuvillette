import { describe, expect, it } from "vitest";
import {
  BareSessionTransport,
  createTransportErrorResponse,
  sanitizeProxyResponseHeaders,
  withBrowserCompatibilityHeaders,
  withYouTubeDefaultCookies,
  type TransportCompatibilityPreferences
} from "../src/scramjetTransport";
import type { CompatibilityIssue } from "../src/compatibility";
import { DEBIAN_FIREFOX_ESR_USER_AGENT } from "../src/uiPreferences";

const compatibilityFirstTransport: TransportCompatibilityPreferences = {
  originRefererRewrite: true,
  userAgentMode: "browser",
  clientHints: true,
  secFetchHeaders: true,
  acceptLanguage: "browser",
  mediaRangeHeaders: true,
  webSocketProxy: true,
  cloudflareRetry: true
};

describe("Scramjet transport compatibility helpers", () => {
  it("adds non-personal YouTube default cookies without overwriting existing cookies", () => {
    const headers = withYouTubeDefaultCookies(
      [["Cookie", "VISITOR_INFO1_LIVE=user; PREF=existing"]],
      new URL("https://www.youtube.com/")
    );

    expect(headers).toContainEqual([
      "Cookie",
      expect.stringContaining("VISITOR_INFO1_LIVE=user")
    ]);
    const cookieHeader = headers.find(([key]) => key === "Cookie")?.[1] || "";
    expect(cookieHeader).toContain("CONSENT=YES+");
    expect(cookieHeader).toContain("SOCS=");
    expect(cookieHeader).toContain("PREF=existing");
    expect(cookieHeader).not.toContain("PREF=hl=en&gl=US");
  });

  it("does not add YouTube cookies to unrelated hosts", () => {
    const headers = withYouTubeDefaultCookies(
      [["Accept", "text/html"]],
      new URL("https://example.com/")
    );

    expect(headers).toEqual([["Accept", "text/html"]]);
  });

  it("adds browser-like request headers without overwriting existing values", () => {
    const headers = withBrowserCompatibilityHeaders(
      [
        ["Accept", "application/json"],
        ["Accept-Language", "zh-CN"],
        ["Priority", "u=7"],
        ["Sec-CH-UA", "\"Existing\";v=\"1\""],
        ["Sec-Fetch-Dest", "document"],
        ["Sec-Fetch-Mode", "same-origin"],
        ["Sec-Fetch-User", "?0"]
      ],
      {
        userAgent: "Test Browser",
        languages: ["zh-CN", "en-US"]
      }
    );

    expect(headers).toContainEqual(["User-Agent", "Test Browser"]);
    expect(headers).toContainEqual(["Accept", "application/json"]);
    expect(headers).toContainEqual(["Accept-Language", "zh-CN"]);
    expect(headers).toContainEqual(["Priority", "u=7"]);
    expect(headers).toContainEqual(["Sec-CH-UA", "\"Existing\";v=\"1\""]);
    expect(headers).toContainEqual(["Sec-CH-UA-Mobile", "?0"]);
    expect(headers).toContainEqual(["Sec-CH-UA-Platform", "\"Unknown\""]);
    expect(headers).toContainEqual([
      "Sec-CH-Prefers-Reduced-Motion",
      "\"reduce\""
    ]);
    expect(headers).toContainEqual(["Sec-Fetch-Dest", "document"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "same-origin"]);
    expect(headers).toContainEqual(["Sec-Fetch-Site", "cross-site"]);
    expect(headers).toContainEqual(["Sec-Fetch-User", "?0"]);
    expect(headers).toContainEqual(["Upgrade-Insecure-Requests", "1"]);
    expect(headers.filter(([key]) => key.toLowerCase() === "accept-language"))
      .toHaveLength(1);
    expect(headers.filter(([key]) => key.toLowerCase() === "accept"))
      .toHaveLength(1);
    expect(headers.filter(([key]) => key.toLowerCase() === "priority"))
      .toHaveLength(1);
    expect(headers.filter(([key]) => key.toLowerCase() === "sec-fetch-mode"))
      .toHaveLength(1);
    expect(headers.filter(([key]) => key.toLowerCase() === "sec-fetch-user"))
      .toHaveLength(1);
    expect(headers.filter(([key]) => key.toLowerCase() === "sec-ch-ua"))
      .toHaveLength(1);
  });

  it("formats Accept-Language from browser language preferences", () => {
    const headers = withBrowserCompatibilityHeaders([], {
      userAgent: "Test Browser",
      languages: ["zh-CN", "en-US", "en"]
    });

    expect(headers).toContainEqual([
      "Accept-Language",
      "zh-CN,en-US;q=0.9,en;q=0.8"
    ]);
  });

  it("supports compatibility settings for Accept-Language modes", () => {
    const zhHeaders = withBrowserCompatibilityHeaders(
      [],
      { userAgent: "Test Browser", languages: ["en-AU"] },
      { acceptLanguage: "zh-CN" }
    );
    const noneHeaders = withBrowserCompatibilityHeaders(
      [],
      { userAgent: "Test Browser", languages: ["en-AU"] },
      { acceptLanguage: "none" }
    );

    expect(zhHeaders).toContainEqual([
      "Accept-Language",
      "zh-CN,zh;q=0.9,en;q=0.8"
    ]);
    expect(
      noneHeaders.some(([key]) => key.toLowerCase() === "accept-language")
    ).toBe(false);
  });

  it("adds document and subresource Accept defaults when missing", () => {
    const documentHeaders = withBrowserCompatibilityHeaders(
      [["Sec-Fetch-Dest", "document"]],
      { userAgent: "Test Browser", languages: ["en-US"] }
    );
    const imageHeaders = withBrowserCompatibilityHeaders(
      [["Sec-Fetch-Dest", "image"]],
      { userAgent: "Test Browser", languages: ["en-US"] }
    );

    expect(documentHeaders).toContainEqual([
      "Accept",
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7"
    ]);
    expect(documentHeaders).toContainEqual(["Sec-Fetch-Mode", "navigate"]);
    expect(documentHeaders).toContainEqual(["Sec-Fetch-Site", "cross-site"]);
    expect(documentHeaders).toContainEqual(["Sec-Fetch-User", "?1"]);
    expect(documentHeaders).toContainEqual(["Priority", "u=0, i"]);
    expect(imageHeaders).toContainEqual([
      "Accept",
      "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"
    ]);
    expect(imageHeaders).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
    expect(imageHeaders).toContainEqual(["Priority", "u=2, i"]);
  });

  it("infers resource destinations from target URLs when headers are generic", () => {
    const fontHeaders = withBrowserCompatibilityHeaders(
      [],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://cdn.example.com/fonts/site.woff2") }
    );
    const videoHeaders = withBrowserCompatibilityHeaders(
      [],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://media.example.com/clip.mp4") }
    );
    const manifestHeaders = withBrowserCompatibilityHeaders(
      [],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://app.example.com/site.webmanifest") }
    );
    const jsonApiHeaders = withBrowserCompatibilityHeaders(
      [["Accept", "application/json"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://api.example.com/image.png") }
    );

    expect(fontHeaders).toContainEqual([
      "Accept",
      "application/font-woff2,application/font-woff,*/*;q=0.1"
    ]);
    expect(fontHeaders).toContainEqual(["Sec-Fetch-Dest", "font"]);
    expect(fontHeaders).toContainEqual(["Sec-Fetch-Mode", "cors"]);
    expect(fontHeaders).toContainEqual([
      "Referer",
      "https://cdn.example.com/"
    ]);
    expect(videoHeaders).toContainEqual([
      "Accept",
      "*/*"
    ]);
    expect(videoHeaders).toContainEqual(["Sec-Fetch-Dest", "video"]);
    expect(videoHeaders).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
    expect(manifestHeaders).toContainEqual([
      "Accept",
      "application/manifest+json,*/*;q=0.1"
    ]);
    expect(manifestHeaders).toContainEqual(["Sec-Fetch-Dest", "manifest"]);
    expect(manifestHeaders).toContainEqual(["Sec-Fetch-Mode", "cors"]);
    expect(jsonApiHeaders).toContainEqual(["Sec-Fetch-Dest", "empty"]);
    expect(jsonApiHeaders).toContainEqual(["Sec-Fetch-Mode", "cors"]);
  });

  it("infers DASH/HLS and profiled media URLs as video requests", () => {
    const mediaUrls = [
      "https://media.example.com/manifest.mpd",
      "https://media.example.com/segment-1.m4s",
      "https://media.example.com/chunk.ts",
      "https://r1.googlevideo.com/videoplayback?expire=123&key=abc",
      "https://video.twimg.com/ext_tw_video/123/pu/pl/playlist.m3u8"
    ];

    for (const mediaUrl of mediaUrls) {
      const headers = withBrowserCompatibilityHeaders(
        [],
        { userAgent: "Test Browser", languages: ["en-US"] },
        { remote: new URL(mediaUrl) }
      );

      expect(headers).toContainEqual(["Accept", "*/*"]);
      expect(headers).toContainEqual(["Sec-Fetch-Dest", "video"]);
      expect(headers).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
      expect(headers).toContainEqual(["Priority", "u=4, i"]);
    }
  });

  it("treats YouTube SABR POST streams as CORS fetches instead of video elements", () => {
    const headers = withBrowserCompatibilityHeaders(
      [["Accept", "*/*"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://rr1---sn-test.googlevideo.com/videoplayback?sabr=1&rqh=1"),
        method: "POST",
      },
    );

    expect(headers).toContainEqual(["Sec-Fetch-Dest", "empty"]);
    expect(headers).toContainEqual(["Sec-Fetch-Mode", "cors"]);
    expect(headers).toContainEqual(["Origin", "https://www.youtube.com"]);
    expect(headers).toContainEqual(["Referer", "https://www.youtube.com/"]);
  });

  it("adds origin-level Referer only for subresources when missing", () => {
    const scriptHeaders = withBrowserCompatibilityHeaders(
      [["Sec-Fetch-Dest", "script"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://cdn.example.com/assets/app.js") }
    );
    const inferredScriptHeaders = withBrowserCompatibilityHeaders(
      [["Accept", "application/javascript"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://static.example.com/app.js") }
    );
    const existingRefererHeaders = withBrowserCompatibilityHeaders(
      [
        ["Sec-Fetch-Dest", "image"],
        ["Referer", "https://site.example/page"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://images.example.com/logo.png") }
    );
    const documentHeaders = withBrowserCompatibilityHeaders(
      [["Sec-Fetch-Dest", "document"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://example.com/") }
    );

    expect(scriptHeaders).toContainEqual([
      "Referer",
      "https://cdn.example.com/"
    ]);
    expect(inferredScriptHeaders).toContainEqual([
      "Referer",
      "https://static.example.com/"
    ]);
    expect(existingRefererHeaders).toContainEqual([
      "Referer",
      "https://site.example/page"
    ]);
    expect(
      existingRefererHeaders.filter(([key]) => key.toLowerCase() === "referer")
    ).toHaveLength(1);
    expect(documentHeaders.some(([key]) => key === "Referer")).toBe(false);
  });

  it("can disable Origin and Referer compatibility rewrites", () => {
    const headers = withBrowserCompatibilityHeaders(
      [
        ["Sec-Fetch-Dest", "script"],
        ["Origin", "http://127.0.0.1:5173"],
        ["Referer", "http://127.0.0.1:5173/"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://cdn.example.com/app.js"),
        appOrigin: "http://127.0.0.1:5173",
        originRefererRewrite: false
      }
    );

    expect(headers).toContainEqual(["Origin", "http://127.0.0.1:5173"]);
    expect(headers).toContainEqual(["Referer", "http://127.0.0.1:5173/"]);
    expect(headers).not.toContainEqual(["Referer", "https://cdn.example.com/"]);
  });

  it("adds fetch metadata for subresources and API requests without overwriting", () => {
    const imageHeaders = withBrowserCompatibilityHeaders(
      [["Accept", "image/avif,image/webp,*/*"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://cdn.example.com/logo.png") }
    );
    const apiHeaders = withBrowserCompatibilityHeaders(
      [["Accept", "application/json"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://api.example.com/data") }
    );
    const existingHeaders = withBrowserCompatibilityHeaders(
      [
        ["Accept", "application/json"],
        ["Sec-Fetch-Dest", "empty"],
        ["Sec-Fetch-Mode", "same-origin"],
        ["Sec-Fetch-Site", "same-origin"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      { remote: new URL("https://api.example.com/data") }
    );

    expect(imageHeaders).toContainEqual(["Sec-Fetch-Dest", "image"]);
    expect(imageHeaders).toContainEqual(["Sec-Fetch-Mode", "no-cors"]);
    expect(imageHeaders).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    expect(apiHeaders).toContainEqual(["Sec-Fetch-Dest", "empty"]);
    expect(apiHeaders).toContainEqual(["Sec-Fetch-Mode", "cors"]);
    expect(apiHeaders).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    expect(apiHeaders).toContainEqual(["Priority", "u=1, i"]);
    expect(existingHeaders).toContainEqual(["Sec-Fetch-Dest", "empty"]);
    expect(existingHeaders).toContainEqual(["Sec-Fetch-Mode", "same-origin"]);
    expect(existingHeaders).toContainEqual(["Sec-Fetch-Site", "same-origin"]);
    expect(
      existingHeaders.filter(([key]) => key.toLowerCase() === "sec-fetch-mode")
    ).toHaveLength(1);
  });

  it("can disable Client Hints and Sec-Fetch header simulation", () => {
    const headers = withBrowserCompatibilityHeaders(
      [],
      {
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0.0.0",
        languages: ["en-US"]
      },
      {
        remote: new URL("https://example.com/"),
        clientHints: false,
        secFetchHeaders: false
      }
    );
    const lowerKeys = headers.map(([key]) => key.toLowerCase());

    expect(lowerKeys).not.toContain("sec-ch-ua");
    expect(lowerKeys).not.toContain("sec-fetch-dest");
    expect(lowerKeys).not.toContain("sec-fetch-mode");
    expect(lowerKeys).not.toContain("sec-fetch-site");
  });

  it("preserves conditional cache validators for all requests", () => {
    const getHeaders = withBrowserCompatibilityHeaders(
      [
        ["If-None-Match", "\"old\""],
        ["If-Modified-Since", "Sat, 20 Jun 2026 12:00:00 GMT"],
        ["If-Range", "\"range-old\""],
        ["Accept", "text/css"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://cdn.example.com/app.css"),
        method: "GET"
      }
    );
    const postHeaders = withBrowserCompatibilityHeaders(
      [
        ["If-None-Match", "\"create-if-missing\""],
        ["If-Match", "\"current\""],
        ["If-Unmodified-Since", "Sat, 20 Jun 2026 12:00:00 GMT"],
        ["Accept", "application/json"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://api.example.com/items"),
        method: "POST"
      }
    );

    // 条件缓存头现在透传给目标站点，让 HTTP 缓存正常运作
    expect(getHeaders).toContainEqual(["If-None-Match", "\"old\""]);
    expect(getHeaders).toContainEqual([
      "If-Modified-Since",
      "Sat, 20 Jun 2026 12:00:00 GMT"
    ]);
    // if-range 在无 Range 头时仍被剥离（保护媒体 seeking 功能）
    expect(getHeaders.some(([key]) => key.toLowerCase() === "if-range")).toBe(
      false
    );
    expect(getHeaders).toContainEqual(["Sec-Fetch-Dest", "style"]);
    expect(postHeaders).toContainEqual([
      "If-None-Match",
      "\"create-if-missing\""
    ]);
    expect(postHeaders).toContainEqual(["If-Match", "\"current\""]);
    expect(postHeaders).toContainEqual([
      "If-Unmodified-Since",
      "Sat, 20 Jun 2026 12:00:00 GMT"
    ]);
  });

  it("removes proxy-owned request headers while keeping site headers", () => {
    const headers = withBrowserCompatibilityHeaders(
      [
        ["Accept-Encoding", "br, gzip"],
        ["Host", "127.0.0.1:8792"],
        ["Connection", "keep-alive"],
        ["Content-Length", "99"],
        ["Transfer-Encoding", "chunked"],
        ["Proxy-Authorization", "Basic secret"],
        ["Proxy-Connection", "keep-alive"],
        ["Sec-WebSocket-Key", "client-key"],
        ["Sec-WebSocket-Version", "13"],
        ["X-Forwarded-For", "10.0.0.1"],
        ["Authorization", "Bearer site-token"],
        ["Cookie", "sid=site"],
        ["Range", "bytes=0-99"],
        ["Content-Type", "application/json"],
        ["Accept", "application/json"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://api.example.com/data"),
        method: "POST"
      }
    );
    const lowerKeys = headers.map(([key]) => key.toLowerCase());

    expect(lowerKeys).not.toContain("accept-encoding");
    expect(lowerKeys).not.toContain("host");
    expect(lowerKeys).not.toContain("connection");
    expect(lowerKeys).not.toContain("content-length");
    expect(lowerKeys).not.toContain("transfer-encoding");
    expect(lowerKeys).not.toContain("proxy-authorization");
    expect(lowerKeys).not.toContain("proxy-connection");
    expect(lowerKeys).not.toContain("sec-websocket-key");
    expect(lowerKeys).not.toContain("sec-websocket-version");
    expect(lowerKeys).not.toContain("x-forwarded-for");
    expect(headers).toContainEqual(["Authorization", "Bearer site-token"]);
    expect(headers).toContainEqual(["Cookie", "sid=site"]);
    expect(headers).toContainEqual(["Range", "bytes=0-99"]);
    expect(headers).toContainEqual(["Content-Type", "application/json"]);
  });

  it("can strip media Range headers when media compatibility is disabled", () => {
    const headers = withBrowserCompatibilityHeaders(
      [
        ["Range", "bytes=0-99"],
        ["If-Range", "\"range-old\""],
        ["Accept", "*/*"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://media.example.com/video.mp4"),
        mediaRangeHeaders: false
      }
    );
    const lowerKeys = headers.map(([key]) => key.toLowerCase());

    expect(lowerKeys).not.toContain("range");
    expect(lowerKeys).not.toContain("if-range");
  });

  it("adds target Origin only for unsafe methods when missing", () => {
    const postHeaders = withBrowserCompatibilityHeaders(
      [["Accept", "application/json"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://api.example.com/users"),
        method: "POST"
      }
    );
    const getHeaders = withBrowserCompatibilityHeaders(
      [["Accept", "application/json"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://api.example.com/users"),
        method: "GET"
      }
    );
    const existingOriginHeaders = withBrowserCompatibilityHeaders(
      [["Origin", "https://app.example"]],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://api.example.com/users"),
        method: "POST"
      }
    );

    expect(postHeaders).toContainEqual([
      "Origin",
      "https://api.example.com"
    ]);
    expect(getHeaders.some(([key]) => key === "Origin")).toBe(false);
    expect(existingOriginHeaders).toContainEqual([
      "Origin",
      "https://app.example"
    ]);
    expect(
      existingOriginHeaders.filter(([key]) => key.toLowerCase() === "origin")
    ).toHaveLength(1);
  });

  it("rewrites only app-local Origin and Referer headers to the target origin", () => {
    const localHeaders = withBrowserCompatibilityHeaders(
      [
        ["Origin", "http://127.0.0.1:8792"],
        ["origin", "http://127.0.0.1:8792"],
        ["Referer", "http://127.0.0.1:8792/proxy/session"],
        ["Accept", "application/json"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://api.example.com/data"),
        method: "POST",
        appOrigin: "http://127.0.0.1:8792"
      }
    );
    const siteHeaders = withBrowserCompatibilityHeaders(
      [
        ["Origin", "https://app.example"],
        ["Referer", "https://app.example/page"],
        ["Accept", "application/json"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("https://api.example.com/data"),
        method: "POST",
        appOrigin: "http://127.0.0.1:8792"
      }
    );

    expect(localHeaders).toContainEqual([
      "Origin",
      "https://api.example.com"
    ]);
    expect(localHeaders).toContainEqual([
      "Referer",
      "https://api.example.com/"
    ]);
    expect(
      localHeaders.filter(([key]) => key.toLowerCase() === "origin")
    ).toHaveLength(1);
    expect(siteHeaders).toContainEqual(["Origin", "https://app.example"]);
    expect(siteHeaders).toContainEqual([
      "Referer",
      "https://app.example/page"
    ]);
  });

  it("adds browser-like WebSocket handshake context without overwriting", () => {
    const secureSocketHeaders = withBrowserCompatibilityHeaders(
      [],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("wss://socket.example.com/live"),
        webSocket: true
      }
    );
    const plainSocketHeaders = withBrowserCompatibilityHeaders(
      [],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("ws://socket.example.com/live"),
        webSocket: true
      }
    );
    const existingHeaders = withBrowserCompatibilityHeaders(
      [
        ["Origin", "https://app.example"],
        ["Sec-Fetch-Dest", "empty"],
        ["Sec-Fetch-Mode", "cors"],
        ["Sec-Fetch-Site", "same-origin"]
      ],
      { userAgent: "Test Browser", languages: ["en-US"] },
      {
        remote: new URL("wss://socket.example.com/live"),
        webSocket: true
      }
    );

    expect(secureSocketHeaders).toContainEqual([
      "Origin",
      "https://socket.example.com"
    ]);
    expect(secureSocketHeaders).toContainEqual([
      "Sec-Fetch-Dest",
      "websocket"
    ]);
    expect(secureSocketHeaders).toContainEqual([
      "Sec-Fetch-Mode",
      "websocket"
    ]);
    expect(secureSocketHeaders).toContainEqual([
      "Sec-Fetch-Site",
      "same-origin"
    ]);
    expect(secureSocketHeaders.some(([key]) => key === "Priority")).toBe(false);
    expect(plainSocketHeaders).toContainEqual([
      "Origin",
      "http://socket.example.com"
    ]);
    expect(existingHeaders).toContainEqual([
      "Origin",
      "https://app.example"
    ]);
    expect(existingHeaders).toContainEqual(["Sec-Fetch-Dest", "empty"]);
    expect(existingHeaders).toContainEqual(["Sec-Fetch-Mode", "cors"]);
    expect(existingHeaders).toContainEqual([
      "Sec-Fetch-Site",
      "same-origin"
    ]);
    expect(
      existingHeaders.filter(([key]) => key.toLowerCase() === "origin")
    ).toHaveLength(1);
  });

  it("can disable WebSocket proxy connections", async () => {
    class WebSocketBareClient {
      connect(): never {
        throw new Error("connect should not be called");
      }
    }

    const errors: string[] = [];
    const closes: string[] = [];
    const transport = new BareSessionTransport(
      WebSocketBareClient as never,
      new URL("https://bare.test/"),
      undefined,
      {
        ...compatibilityFirstTransport,
        webSocketProxy: false
      }
    );

    const [send, close] = transport.connect(
      new URL("wss://socket.example.com/live"),
      [],
      [],
      () => undefined,
      () => undefined,
      (_code, reason) => closes.push(reason),
      (error) => errors.push(error)
    );

    send("ignored");
    close(1000, "ignored");
    await Promise.resolve();

    expect(errors).toEqual(["WebSocket 代理已在高级兼容设置中关闭"]);
    expect(closes).toEqual(["WebSocket proxy disabled"]);
  });

  it("adds Chromium Client Hints when they are available or inferable", () => {
    const dataHeaders = withBrowserCompatibilityHeaders([], {
      userAgent: "Mozilla/5.0 Chrome/126.0.0.0",
      userAgentData: {
        brands: [
          { brand: "Chromium", version: "126" },
          { brand: "Not A(Brand", version: "99" }
        ],
        mobile: true,
        platform: "Android"
      },
      languages: ["en-US"]
    });
    const fallbackHeaders = withBrowserCompatibilityHeaders([], {
      userAgent: "Mozilla/5.0 Chrome/127.0.0.0 Safari/537.36",
      languages: ["en-US"]
    });
    const firefoxHeaders = withBrowserCompatibilityHeaders([], {
      userAgent: "Mozilla/5.0 Firefox/127.0",
      languages: ["en-US"]
    });

    expect(dataHeaders).toContainEqual([
      "Sec-CH-UA",
      "\"Chromium\";v=\"126\", \"Not A(Brand\";v=\"99\""
    ]);
    expect(dataHeaders).toContainEqual(["Sec-CH-UA-Mobile", "?1"]);
    expect(dataHeaders).toContainEqual(["Sec-CH-UA-Platform", "\"Android\""]);
    expect(fallbackHeaders).toContainEqual([
      "Sec-CH-UA",
      "\"Chromium\";v=\"127\", \"Google Chrome\";v=\"127\", \"Not-A.Brand\";v=\"99\""
    ]);
    expect(firefoxHeaders.some(([key]) => key.startsWith("Sec-CH-UA"))).toBe(
      false
    );
  });

  it("uses the Debian Firefox ESR UA preset without Chromium Client Hints", () => {
    const headers = withBrowserCompatibilityHeaders(
      [],
      {
        userAgent: "Mozilla/5.0 Chrome/132.0.0.0 Safari/537.36",
        userAgentData: {
          brands: [
            { brand: "Chromium", version: "132" },
            { brand: "Google Chrome", version: "132" }
          ],
          mobile: false,
          platform: "macOS"
        },
        languages: ["en-US"]
      },
      { userAgentMode: "debian-firefox-132-esr" }
    );

    expect(headers).toContainEqual([
      "User-Agent",
      DEBIAN_FIREFOX_ESR_USER_AGENT
    ]);
    expect(headers.some(([key]) => key.startsWith("Sec-CH-UA"))).toBe(false);
  });

  it("removes response policy headers that break proxy rewriting", () => {
    const headers = sanitizeProxyResponseHeaders([
      ["content-type", "text/html"],
      ["content-encoding", "br"],
      ["content-digest", "sha-256=:abc:"],
      ["content-length", "123"],
      ["content-md5", "deadbeef"],
      ["content-security-policy", "script-src 'self'"],
      ["Content-Security-Policy-Report-Only", "default-src 'none'"],
      ["digest", "sha-256=abc"],
      ["etag", "\"abc\""],
      ["last-modified", "Sat, 20 Jun 2026 12:00:00 GMT"],
      ["x-frame-options", "DENY"],
      ["cross-origin-opener-policy", "same-origin"],
      ["cross-origin-embedder-policy", "require-corp"],
      ["cross-origin-resource-policy", "same-origin"],
      ["clear-site-data", "\"storage\""],
      ["strict-transport-security", "max-age=31536000"],
      ["origin-agent-cluster", "?1"],
      ["permissions-policy", "geolocation=()"],
      ["report-to", "{}"],
      ["connection", "keep-alive"],
      ["keep-alive", "timeout=5"],
      ["transfer-encoding", "chunked"],
      ["te", "trailers"],
      ["trailer", "expires"],
      ["upgrade", "websocket"],
      ["content-range", "bytes 0-99/200"],
      ["location", "https://example.com/next"],
      ["set-cookie", "sid=abc; Path=/"]
    ]);

    expect(headers).toEqual([
      ["content-type", "text/html"],
      ["content-digest", "sha-256=:abc:"],
      ["content-md5", "deadbeef"],
      ["digest", "sha-256=abc"],
      ["etag", "\"abc\""],
      ["last-modified", "Sat, 20 Jun 2026 12:00:00 GMT"],
      ["content-range", "bytes 0-99/200"],
      ["location", "https://example.com/next"],
      ["set-cookie", "sid=abc; Path=/"]
    ]);
  });

  it("can disable media response header preservation", () => {
    const preservedHeaders = sanitizeProxyResponseHeaders(
      [
        ["content-type", "video/mp4"],
        ["content-length", "1234"],
        ["content-range", "bytes 0-99/1234"]
      ],
      { isMedia: true }
    );
    const strippedHeaders = sanitizeProxyResponseHeaders(
      [
        ["content-type", "video/mp4"],
        ["content-length", "1234"],
        ["content-range", "bytes 0-99/1234"]
      ],
      { isMedia: true, mediaRangeHeaders: false }
    );

    expect(preservedHeaders).toContainEqual(["content-length", "1234"]);
    expect(strippedHeaders).not.toContainEqual(["content-length", "1234"]);
    expect(strippedHeaders).not.toContainEqual([
      "content-range",
      "bytes 0-99/1234"
    ]);
  });

  it("diagnoses empty HTML from raw headers while returning sanitized headers", async () => {
    class EmptyHtmlBareClient {
      request() {
        return Promise.resolve({
          status: 200,
          statusText: "OK",
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-length": "0",
            "content-security-policy": "default-src 'self'"
          },
          body: ""
        });
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const issues: CompatibilityIssue[] = [];
    const transport = new BareSessionTransport(
      EmptyHtmlBareClient as never,
      new URL("https://bare.test/"),
      (issue) => issues.push(issue)
    );

    const response = await transport.request(
      new URL("https://example.com/empty"),
      "GET",
      null,
      [["Accept", "text/html"]],
      undefined
    );
    const lowerResponseHeaders = response.headers.map(([key]) =>
      key.toLowerCase()
    );

    expect(issues).toContainEqual(
      expect.objectContaining({ kind: "empty_page" })
    );
    expect(lowerResponseHeaders).not.toContain("content-length");
    expect(lowerResponseHeaders).not.toContain("content-security-policy");
  });

  it("stubs Cloudflare challenge platform scripts before JS rewriting", async () => {
    let calls = 0;

    class ChallengePlatformBareClient {
      request() {
        calls += 1;
        throw new Error("challenge platform script should not hit Bare");
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      ChallengePlatformBareClient as never,
      new URL("https://bare.test/")
    );

    const response = await transport.request(
      new URL(
        "https://chatgpt.com/cdn-cgi/challenge-platform/scripts/jsd/main.js?$io=null"
      ),
      "GET",
      null,
      [["Sec-Fetch-Dest", "script"]],
      undefined
    );

    expect(calls).toBe(0);
    expect(response).toMatchObject({
      status: 200,
      statusText: "OK",
    });
    expect(response.headers).toContainEqual([
      "x-content-flag-compat",
      "cloudflare-challenge-platform-stub"
    ]);
  });

  it("calls back onload when stubbing Cloudflare challenge platform script", async () => {
    let calls = 0;

    class ChallengePlatformBareClient {
      request() {
        calls += 1;
        throw new Error("challenge platform script should not hit Bare");
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      ChallengePlatformBareClient as never,
      new URL("https://bare.test/")
    );

    const response = await transport.request(
      new URL(
        "https://x.com/cdn-cgi/challenge-platform/scripts/jsd/api.js?onload=jsdOnload"
      ),
      "GET",
      null,
      [["Sec-Fetch-Dest", "script"]],
      undefined
    );

    expect(calls).toBe(0);
    expect(response).toMatchObject({
      status: 200,
      statusText: "OK",
      body: expect.stringContaining("jsdOnload")
    });
    expect(response.headers).toContainEqual([
      "x-content-flag-compat",
      "cloudflare-challenge-platform-stub"
    ]);
  });

  it("retries a document navigation once after a Cloudflare 525", async () => {
    let calls = 0;

    class FlakyCloudflareBareClient {
      request() {
        calls += 1;
        if (calls === 1) {
          return Promise.resolve({
            status: 525,
            statusText: "SSL Handshake Failed",
            headers: {
              "content-type": "text/html; charset=utf-8",
              server: "cloudflare"
            },
            body: "SSL handshake failed"
          });
        }

        return Promise.resolve({
          status: 200,
          statusText: "OK",
          headers: { "content-type": "text/html; charset=utf-8" },
          body: "<main>AO3 recovered</main>"
        });
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const issues: CompatibilityIssue[] = [];
    const transport = new BareSessionTransport(
      FlakyCloudflareBareClient as never,
      new URL("https://bare.test/"),
      (issue) => issues.push(issue)
    );

    const response = await transport.request(
      new URL("https://archiveofourown.org/"),
      "GET",
      null,
      [["Accept", "text/html,application/xhtml+xml"]],
      undefined
    );

    expect(calls).toBe(2);
    expect(response.status).toBe(200);
    expect(response.body).toContain("AO3 recovered");
    expect(issues).toEqual([]);
  });

  it("can disable Cloudflare 525 short retry", async () => {
    let calls = 0;

    class CloudflareBareClient {
      request() {
        calls += 1;
        return Promise.resolve({
          status: 525,
          statusText: "SSL Handshake Failed",
          headers: {
            "content-type": "text/html; charset=utf-8",
            server: "cloudflare"
          },
          body: "SSL handshake failed"
        });
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      CloudflareBareClient as never,
      new URL("https://bare.test/"),
      undefined,
      {
        ...compatibilityFirstTransport,
        cloudflareRetry: false
      }
    );

    const response = await transport.request(
      new URL("https://archiveofourown.org/"),
      "GET",
      null,
      [["Accept", "text/html,application/xhtml+xml"]],
      undefined
    );

    expect(calls).toBe(1);
    expect(response.status).toBe(525);
  });

  it("turns persistent Cloudflare 525 document responses into friendly pages", async () => {
    let calls = 0;

    class PersistentCloudflareBareClient {
      request() {
        calls += 1;
        return Promise.resolve({
          status: 525,
          statusText: "SSL Handshake Failed",
          headers: {
            "content-type": "text/html; charset=utf-8",
            server: "cloudflare"
          },
          body: "SSL handshake failed Error code 525"
        });
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const issues: CompatibilityIssue[] = [];
    const transport = new BareSessionTransport(
      PersistentCloudflareBareClient as never,
      new URL("https://bare.test/"),
      (issue) => issues.push(issue)
    );

    const response = await transport.request(
      new URL("https://archiveofourown.org/"),
      "GET",
      null,
      [["Accept", "text/html,application/xhtml+xml"]],
      undefined
    );

    expect(calls).toBe(2);
    expect(response.status).toBe(525);
    expect(response.statusText).toBe("SSL Handshake Failed");
    expect(response.body).toContain("目标站点上游 SSL 握手失败");
    expect(response.body).toContain("请稍后重试");
    expect(response.body).not.toContain("SSL handshake failed Error code 525");
    expect(issues).toContainEqual(
      expect.objectContaining({
        kind: "server_error",
        message: expect.stringContaining("SSL 握手失败")
      })
    );
  });

  it("keeps persistent Cloudflare 525 subresource responses out of the visible page body", async () => {
    let calls = 0;

    class SubresourceCloudflareBareClient {
      request() {
        calls += 1;
        return Promise.resolve({
          status: 525,
          statusText: "SSL Handshake Failed",
          headers: {
            "content-type": "text/html; charset=utf-8",
            server: "cloudflare"
          },
          body: "SSL handshake failed Error code 525"
        });
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      SubresourceCloudflareBareClient as never,
      new URL("https://bare.test/")
    );

    const response = await transport.request(
      new URL("https://archiveofourown.org/images/logo.png"),
      "GET",
      null,
      [["Accept", "image/avif,image/webp,*/*"]],
      undefined
    );

    expect(calls).toBe(4);
    expect(response).toMatchObject({
      status: 525,
      statusText: "SSL Handshake Failed",
      body: ""
    });
  });

  it("stabilizes small streaming request bodies before sending them to Bare", async () => {
    let capturedBody: BodyInit | null | undefined;

    class CapturingBareClient {
      request(_remote: URL, _method: string, body: BodyInit | null) {
        capturedBody = body;
        return Promise.resolve({
          status: 200,
          statusText: "OK",
          headers: { "content-type": "application/octet-stream" },
          body: ""
        });
      }

      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      CapturingBareClient as never,
      new URL("https://bare.test/")
    );
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("sabr-config"));
        controller.close();
      }
    });

    await transport.request(
      new URL("https://rr1---sn.test.googlevideo.com/videoplayback?sabr=1"),
      "POST",
      body,
      [["Accept", "*/*"]],
      undefined
    );

    expect(capturedBody).toBeInstanceOf(Blob);
    expect(await (capturedBody as Blob).text()).toBe("sabr-config");
  });

  it("turns document transport failures into friendly HTTP pages", () => {
    const response = createTransportErrorResponse(
      {
        status: 429,
        body: { message: "Rate limit exceeded, retry in 44 seconds" }
      },
      [["accept", "text/html,application/xhtml+xml"]]
    );

    expect(response).toMatchObject({
      status: 429,
      statusText: "Too Many Requests"
    });
    expect(response.headers).toContainEqual([
      "content-type",
      "text/html; charset=utf-8"
    ]);
    expect(response.body).toContain("目标站点正在限流");
    expect(response.body).toContain("Rate limit exceeded");
    expect(response.body).not.toContain("Neuvillette proxy transport error");
  });

  it("uses a specific document page for Cloudflare 525 transport failures", () => {
    const response = createTransportErrorResponse(
      {
        status: 525,
        body: {
          message: "Cloudflare 与目标源站 SSL 握手失败，目标站点上游可能暂时不可用，请稍后重试。"
        }
      },
      [["accept", "text/html,application/xhtml+xml"]]
    );

    expect(response).toMatchObject({
      status: 525,
      statusText: "SSL Handshake Failed"
    });
    expect(response.body).toContain("目标站点上游 SSL 握手失败");
    expect(response.body).toContain("请稍后重试");
  });

  it("keeps subresource transport failures out of the visible page body", () => {
    const response = createTransportErrorResponse(
      {
        status: 502,
        message: "socket hang up"
      },
      [["accept", "image/avif,image/webp,*/*"]]
    );

    expect(response).toMatchObject({
      status: 502,
      body: ""
    });
  });

  it("turns non-JSON Bare 502 pages into friendly document failures", () => {
    const response = createTransportErrorResponse(
      new SyntaxError(
        "Unexpected token '<', \"<html><head><title>502 Bad Gateway\" is not valid JSON"
      ),
      [["accept", "text/html,application/xhtml+xml"]]
    );

    expect(response).toMatchObject({
      status: 502,
      statusText: "Bad Gateway"
    });
    expect(response.body).toContain("代理服务返回了 HTML 错误页");
    expect(response.body).toContain("bare_non_json_error");
    expect(response.body).toContain("\"status\":502");
    expect(response.body).not.toContain("Unexpected token");
  });

  it("treats aborted transport requests as empty responses", () => {
    const response = createTransportErrorResponse(
      new DOMException("The operation was aborted", "AbortError"),
      [["accept", "text/html"]]
    );

    expect(response).toMatchObject({
      status: 204,
      body: ""
    });
  });
});

// ============ 弱网重试 + 请求对冲测试 ============

describe("network retry and request hedging", () => {
  /** 构建一个标准文档请求头，触发对冲逻辑 */
  const documentHeaders = () => [
    ["Accept", "text/html,application/xhtml+xml"],
    ["Sec-Fetch-Dest", "document"],
  ] as Array<[string, string]>;

  /** 构建一个子资源请求头（不应触发对冲） */
  const subresourceHeaders = () => [
    ["Accept", "image/avif,image/webp,*/*"],
    ["Sec-Fetch-Dest", "image"],
  ] as Array<[string, string]>;

  it("hedges document requests by sending two concurrent connections", async () => {
    let callCount = 0;
    let firstCallResolve!: (value: {
      status: number; statusText: string; headers: Record<string, string>; body: string;
    }) => void;

    class HedgingClient {
      request() {
        callCount += 1;
        // 返回一个永远不 resolve 的 promise，让对冲请求有机会发出
        return new Promise((resolve) => {
          if (callCount === 1) {
            firstCallResolve = resolve;
          } else {
            // 第二个请求（对冲）立即返回
            resolve({
              status: 200,
              statusText: "OK",
              headers: { "content-type": "text/html; charset=utf-8" },
              body: "<main>hedged</main>",
            });
          }
        });
      }
      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      HedgingClient as never,
      new URL("https://bare.test/"),
    );

    const responsePromise = transport.request(
      new URL("https://example.com/"),
      "GET",
      null,
      documentHeaders(),
      undefined,
    );

    // 等待对冲请求发出并完成（400ms hedge delay + 微任务）
    await new Promise((r) => setTimeout(r, 450));

    const response = await responsePromise;

    expect(callCount).toBe(2);
    expect(response.status).toBe(200);
    expect(response.body).toContain("hedged");
  });

  it("does not fire hedge when primary responds quickly", async () => {
    let callCount = 0;
    let primarySignal: AbortSignal | undefined;

    class FastClient {
      request(_remote: unknown, _method: unknown, _body: unknown, _headers: unknown, signal: AbortSignal | undefined) {
        callCount += 1;
        primarySignal = signal;
        return Promise.resolve({
          status: 200,
          statusText: "OK",
          headers: { "content-type": "text/html; charset=utf-8" },
          body: "<main>fast</main>",
        });
      }
      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      FastClient as never,
      new URL("https://bare.test/"),
    );

    const response = await transport.request(
      new URL("https://example.com/"),
      "GET",
      null,
      documentHeaders(),
      undefined,
    );
    await new Promise((r) => setTimeout(r, 650));

    // 首请求同步完成 → 对冲请求不会发出，也不能 abort 赢下来的 body signal。
    expect(callCount).toBe(1);
    expect(primarySignal?.aborted).toBe(false);
    expect(response.status).toBe(200);
    expect(response.body).toContain("fast");
  });

  it("falls back to hedge when primary fails with network error", async () => {
    let callCount = 0;

    class PrimaryFlakyClient {
      request() {
        callCount += 1;
        if (callCount === 1) {
          return Promise.reject(new TypeError("Failed to fetch"));
        }
        return Promise.resolve({
          status: 200,
          statusText: "OK",
          headers: { "content-type": "text/html; charset=utf-8" },
          body: "<main>recovered via hedge</main>",
        });
      }
      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      PrimaryFlakyClient as never,
      new URL("https://bare.test/"),
    );

    const response = await transport.request(
      new URL("https://example.com/"),
      "GET",
      null,
      documentHeaders(),
      undefined,
    );

    // 主请求失败 → 对冲请求成功
    expect(callCount).toBeGreaterThanOrEqual(2);
    expect(response.status).toBe(200);
    expect(response.body).toContain("recovered via hedge");
  });

  it("does not hedge subresource requests", async () => {
    let callCount = 0;

    class CountingClient {
      request() {
        callCount += 1;
        return Promise.resolve({
          status: 200,
          statusText: "OK",
          headers: { "content-type": "image/png" },
          body: "",
        });
      }
      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      CountingClient as never,
      new URL("https://bare.test/"),
    );

    // 等待足够长时间确保对冲不会触发
    const responsePromise = transport.request(
      new URL("https://cdn.example.com/logo.png"),
      "GET",
      null,
      subresourceHeaders(),
      undefined,
    );

    await new Promise((r) => setTimeout(r, 450));
    const response = await responsePromise;

    // 子资源请求：不应对冲，只发 1 个请求
    expect(callCount).toBe(1);
    expect(response.status).toBe(200);
  });

  it("retries with single requests after both hedge and primary fail", async () => {
    let callCount = 0;

    class AllFlakyClient {
      request() {
        callCount += 1;
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      AllFlakyClient as never,
      new URL("https://bare.test/"),
    );

    const response = await transport.request(
      new URL("https://example.com/"),
      "GET",
      null,
      documentHeaders(),
      undefined,
    );

    // 首轮对冲（2 次调用都失败）+ 3 次重试（各 1 次调用）= 5 次
    // 实际行为：首轮 2 次（primary + hedge），后续每轮重试 1 次
    // 所有都失败 → 返回错误响应
    expect(callCount).toBeGreaterThanOrEqual(2);
    // 最终返回的是错误页面
    expect(response.status).toBe(502);
  });

  it("does not retry non-idempotent methods like POST", async () => {
    let callCount = 0;

    class PostClient {
      request() {
        callCount += 1;
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      PostClient as never,
      new URL("https://bare.test/"),
    );

    const response = await transport.request(
      new URL("https://api.example.com/submit"),
      "POST",
      "data",
      [["Accept", "application/json"]],
      undefined,
    );

    // POST 不重试也不对冲，直接返回错误
    expect(callCount).toBe(1);
    expect(response.status).toBe(502);
  });

  it("stops retrying when signal is already aborted", async () => {
    let callCount = 0;

    class AbortAwareFlakyClient {
      request(_remote: unknown, _method: unknown, _body: unknown, _headers: unknown, signal: AbortSignal | undefined) {
        callCount += 1;
        // 模拟 signal 已取消时抛出的 AbortError
        if (signal?.aborted) {
          return Promise.reject(new DOMException("The operation was aborted", "AbortError"));
        }
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      connect(): never {
        throw new Error("unused");
      }
    }

    const transport = new BareSessionTransport(
      AbortAwareFlakyClient as never,
      new URL("https://bare.test/"),
    );

    const controller = new AbortController();
    controller.abort();

    const response = await transport.request(
      new URL("https://example.com/"),
      "GET",
      null,
      documentHeaders(),
      controller.signal,
    );

    // signal 已取消 → 首轮失败后不重试，返回 204 no content
    expect(response.status).toBe(204);
    // 对冲仍在首轮内发出（2 次调用），但不影响结果
    expect(callCount).toBeLessThanOrEqual(2);
  });
});
