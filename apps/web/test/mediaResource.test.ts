/**
 * mediaResource 单元测试。
 *
 * 覆盖：isMediaResourceUrl 对各类媒体/非媒体 URL 的判断、
 * isApiResourceUrl 对 API 路径前缀的匹配、
 * MEDIA_PRESERVE_RESPONSE_HEADERS 包含必要头。
 */
import { describe, expect, it } from "vitest";
import {
  isMediaResourceUrl,
  isApiResourceUrl,
  MEDIA_PRESERVE_RESPONSE_HEADERS,
  MEDIA_PRESERVE_REQUEST_HEADERS,
  isMediaPreservedResponseHeader,
} from "../src/mediaResource";
import { YOUTUBE_PROFILE, X_PROFILE } from "../src/siteProfiles";

describe("mediaResource", () => {
  describe("isMediaResourceUrl", () => {
    it("identifies DASH manifest URLs", () => {
      expect(isMediaResourceUrl("https://example.com/video.mpd")).toBe(true);
      expect(isMediaResourceUrl("https://example.com/manifest.mpd")).toBe(true);
    });

    it("identifies HLS playlist URLs", () => {
      expect(isMediaResourceUrl("https://example.com/stream.m3u8")).toBe(true);
      expect(isMediaResourceUrl("https://example.com/playlist.m3u8")).toBe(true);
    });

    it("identifies segment files", () => {
      expect(isMediaResourceUrl("https://example.com/segment-1.m4s")).toBe(true);
      expect(isMediaResourceUrl("https://example.com/video.ts")).toBe(true);
    });

    it("identifies common video formats", () => {
      expect(isMediaResourceUrl("https://example.com/video.mp4")).toBe(true);
      expect(isMediaResourceUrl("https://example.com/video.webm")).toBe(true);
    });

    it("identifies common audio formats", () => {
      expect(isMediaResourceUrl("https://example.com/audio.mp3")).toBe(true);
      expect(isMediaResourceUrl("https://example.com/sound.ogg")).toBe(true);
    });

    it("identifies YouTube videoplayback URLs", () => {
      expect(
        isMediaResourceUrl(
          "https://r1.googlevideo.com/videoplayback?expire=123&key=abc"
        )
      ).toBe(true);
    });

    it("identifies range request URLs", () => {
      expect(
        isMediaResourceUrl("https://example.com/video.mp4?range=0-1048575")
      ).toBe(true);
    });

    it("identifies media through profile mediaDomains", () => {
      expect(
        isMediaResourceUrl(
          "https://r1---sn-abc.googlevideo.com/something",
          YOUTUBE_PROFILE
        )
      ).toBe(true);
      expect(
        isMediaResourceUrl(
          "https://video.twimg.com/something",
          X_PROFILE
        )
      ).toBe(true);
    });

    it("identifies DASH/HLS keywords in path", () => {
      expect(isMediaResourceUrl("https://example.com/dash/stream")).toBe(true);
      expect(isMediaResourceUrl("https://example.com/hls/stream")).toBe(true);
      expect(isMediaResourceUrl("https://example.com/api/videoplayback")).toBe(true);
    });

    it("rejects regular HTML pages", () => {
      expect(isMediaResourceUrl("https://www.youtube.com/watch?v=abc")).toBe(false);
      expect(isMediaResourceUrl("https://twitter.com/user/status/123")).toBe(false);
      expect(isMediaResourceUrl("https://archiveofourown.org/works/123")).toBe(false);
    });

    it("rejects JS/CSS assets", () => {
      expect(isMediaResourceUrl("https://example.com/app.js")).toBe(false);
      expect(isMediaResourceUrl("https://example.com/style.css")).toBe(false);
    });

    it("rejects image assets", () => {
      expect(isMediaResourceUrl("https://example.com/image.png")).toBe(false);
      expect(isMediaResourceUrl("https://example.com/photo.jpg")).toBe(false);
    });

    it("rejects empty/invalid URLs", () => {
      expect(isMediaResourceUrl("")).toBe(false);
      expect(isMediaResourceUrl("not-a-url")).toBe(false);
    });

    it("identifies init segment files", () => {
      expect(isMediaResourceUrl("https://example.com/init-0.m4s")).toBe(true);
    });
  });

  describe("isApiResourceUrl", () => {
    it("matches X API paths", () => {
      expect(
        isApiResourceUrl("https://x.com/i/api/graphql/query", X_PROFILE)
      ).toBe(true);
      expect(
        isApiResourceUrl("https://api.twitter.com/1.1/guest/activate", X_PROFILE)
      ).toBe(true);
    });

    it("matches YouTube API paths", () => {
      expect(
        isApiResourceUrl("https://www.youtube.com/youtubei/v1/player", YOUTUBE_PROFILE)
      ).toBe(true);
    });

    it("rejects non-API paths", () => {
      expect(
        isApiResourceUrl("https://x.com/home", X_PROFILE)
      ).toBe(false);
      expect(
        isApiResourceUrl("https://www.youtube.com/watch?v=abc", YOUTUBE_PROFILE)
      ).toBe(false);
    });

    it("returns false when no profile provided", () => {
      expect(isApiResourceUrl("https://x.com/i/api/graphql")).toBe(false);
    });
  });

  describe("MEDIA_PRESERVE_RESPONSE_HEADERS", () => {
    it("includes Content-Length for media seeking", () => {
      expect(MEDIA_PRESERVE_RESPONSE_HEADERS.has("content-length")).toBe(true);
    });

    it("includes Content-Range for partial content", () => {
      expect(MEDIA_PRESERVE_RESPONSE_HEADERS.has("content-range")).toBe(true);
    });

    it("includes Accept-Ranges for byte-range support", () => {
      expect(MEDIA_PRESERVE_RESPONSE_HEADERS.has("accept-ranges")).toBe(true);
    });

    it("includes ETag for cache validation", () => {
      expect(MEDIA_PRESERVE_RESPONSE_HEADERS.has("etag")).toBe(true);
    });

    it("includes Cache-Control and Last-Modified", () => {
      expect(MEDIA_PRESERVE_RESPONSE_HEADERS.has("cache-control")).toBe(true);
      expect(MEDIA_PRESERVE_RESPONSE_HEADERS.has("last-modified")).toBe(true);
    });
  });

  describe("MEDIA_PRESERVE_REQUEST_HEADERS", () => {
    it("includes Range for seeking", () => {
      expect(MEDIA_PRESERVE_REQUEST_HEADERS.has("range")).toBe(true);
    });

    it("includes If-Range for conditional range requests", () => {
      expect(MEDIA_PRESERVE_REQUEST_HEADERS.has("if-range")).toBe(true);
    });
  });

  describe("isMediaPreservedResponseHeader", () => {
    it("returns true for media-preserved headers case-insensitively", () => {
      expect(isMediaPreservedResponseHeader("content-length")).toBe(true);
      expect(isMediaPreservedResponseHeader("Content-Length")).toBe(true);
      expect(isMediaPreservedResponseHeader("ETag")).toBe(true);
    });

    it("returns false for non-media headers", () => {
      expect(isMediaPreservedResponseHeader("x-frame-options")).toBe(false);
      expect(isMediaPreservedResponseHeader("content-security-policy")).toBe(false);
    });
  });

});
