/**
 * siteProfiles 单元测试。
 *
 * 覆盖：matchSiteProfile 主机名匹配、getAllProfileHosts 列表完整性、
 * profile 结构验证、已知/未知主机区分。
 */
import { describe, expect, it } from "vitest";
import {
  AO3_PROFILE,
  X_PROFILE,
  YOUTUBE_PROFILE,
  GOOGLE_PROFILE,
  BING_PROFILE,
  DUCKDUCKGO_PROFILE,
  TWITCH_PROFILE,
  VIMEO_PROFILE,
  TIKTOK_PROFILE,
  REDDIT_PROFILE,
  INSTAGRAM_PROFILE,
  FACEBOOK_PROFILE,
  GITHUB_PROFILE,
  STACKOVERFLOW_PROFILE,
  MDN_PROFILE,
  NPMCDN_PROFILE,
  WIKIPEDIA_PROFILE,
  OPENAI_PROFILE,
  CLAUDE_PROFILE,
  AMAZON_PROFILE,
  EBAY_PROFILE,
  SITE_PROFILES,
  getAllProfileHosts,
  getSiteProfileById,
  isKnownProfileHost,
  matchSiteProfile,
} from "../src/siteProfiles";

describe("siteProfiles", () => {
  describe("matchSiteProfile", () => {
    // -- YouTube (existing) --
    it("matches YouTube main domain", () => {
      expect(matchSiteProfile("www.youtube.com")?.id).toBe("youtube");
      expect(matchSiteProfile("youtube.com")?.id).toBe("youtube");
      expect(matchSiteProfile("m.youtube.com")?.id).toBe("youtube");
    });

    it("matches YouTube short domain", () => {
      expect(matchSiteProfile("youtu.be")?.id).toBe("youtube");
    });

    it("matches YouTube CDN domains", () => {
      expect(matchSiteProfile("googlevideo.com")?.id).toBe("youtube");
      expect(matchSiteProfile("r1---sn-4g5e6nz6.googlevideo.com")?.id).toBe("youtube");
      expect(matchSiteProfile("ytimg.com")?.id).toBe("youtube");
      expect(matchSiteProfile("i.ytimg.com")?.id).toBe("youtube");
    });

    // -- X/Twitter (existing) --
    it("matches X/Twitter domains", () => {
      expect(matchSiteProfile("twitter.com")?.id).toBe("x");
      expect(matchSiteProfile("www.twitter.com")?.id).toBe("x");
      expect(matchSiteProfile("x.com")?.id).toBe("x");
      expect(matchSiteProfile("twimg.com")?.id).toBe("x");
      expect(matchSiteProfile("pbs.twimg.com")?.id).toBe("x");
      expect(matchSiteProfile("video.twimg.com")?.id).toBe("x");
    });

    // -- AO3 (existing) --
    it("matches AO3 domains", () => {
      expect(matchSiteProfile("archiveofourown.org")?.id).toBe("ao3");
      expect(matchSiteProfile("www.archiveofourown.org")?.id).toBe("ao3");
    });

    // -- Google --
    it("matches Google main and sub domains", () => {
      expect(matchSiteProfile("google.com")?.id).toBe("google");
      expect(matchSiteProfile("www.google.com")?.id).toBe("google");
    });

    it("matches Google CDN domains", () => {
      expect(matchSiteProfile("gstatic.com")?.id).toBe("google");
      expect(matchSiteProfile("fonts.gstatic.com")?.id).toBe("google");
      expect(matchSiteProfile("googleapis.com")?.id).toBe("google");
      expect(matchSiteProfile("storage.googleapis.com")?.id).toBe("google");
      expect(matchSiteProfile("googleusercontent.com")?.id).toBe("google");
    });

    // -- Bing --
    it("matches Bing main and sub domains", () => {
      expect(matchSiteProfile("bing.com")?.id).toBe("bing");
      expect(matchSiteProfile("www.bing.com")?.id).toBe("bing");
    });

    it("matches Bing resource/CDN domains", () => {
      expect(matchSiteProfile("r.bing.com")?.id).toBe("bing");
      expect(matchSiteProfile("th.bing.com")?.id).toBe("bing");
    });

    // -- DuckDuckGo --
    it("matches DuckDuckGo main and sub domains", () => {
      expect(matchSiteProfile("duckduckgo.com")?.id).toBe("duckduckgo");
      expect(matchSiteProfile("www.duckduckgo.com")?.id).toBe("duckduckgo");
      expect(matchSiteProfile("start.duckduckgo.com")?.id).toBe("duckduckgo");
      expect(matchSiteProfile("duck.com")?.id).toBe("duckduckgo");
    });

    // -- Twitch --
    it("matches Twitch main and sub domains", () => {
      expect(matchSiteProfile("twitch.tv")?.id).toBe("twitch");
      expect(matchSiteProfile("www.twitch.tv")?.id).toBe("twitch");
      expect(matchSiteProfile("m.twitch.tv")?.id).toBe("twitch");
    });

    it("matches Twitch CDN domains", () => {
      expect(matchSiteProfile("ttvnw.net")?.id).toBe("twitch");
      expect(matchSiteProfile("video-edge-abc.ttvnw.net")?.id).toBe("twitch");
      expect(matchSiteProfile("jtvnw.net")?.id).toBe("twitch");
    });

    // -- Vimeo --
    it("matches Vimeo main and player domains", () => {
      expect(matchSiteProfile("vimeo.com")?.id).toBe("vimeo");
      expect(matchSiteProfile("player.vimeo.com")?.id).toBe("vimeo");
    });

    it("matches Vimeo CDN domains", () => {
      expect(matchSiteProfile("vimeocdn.com")?.id).toBe("vimeo");
      expect(matchSiteProfile("f.vimeocdn.com")?.id).toBe("vimeo");
    });

    // -- TikTok --
    it("matches TikTok main domain", () => {
      expect(matchSiteProfile("tiktok.com")?.id).toBe("tiktok");
      expect(matchSiteProfile("www.tiktok.com")?.id).toBe("tiktok");
    });

    it("matches TikTok CDN domains", () => {
      expect(matchSiteProfile("tiktokcdn.com")?.id).toBe("tiktok");
      expect(matchSiteProfile("v16m.tiktokcdn.com")?.id).toBe("tiktok");
      expect(matchSiteProfile("byteoversea.com")?.id).toBe("tiktok");
      expect(matchSiteProfile("ibytedtos.com")?.id).toBe("tiktok");
    });

    // -- Reddit --
    it("matches Reddit main and old domains", () => {
      expect(matchSiteProfile("reddit.com")?.id).toBe("reddit");
      expect(matchSiteProfile("www.reddit.com")?.id).toBe("reddit");
      expect(matchSiteProfile("old.reddit.com")?.id).toBe("reddit");
    });

    it("matches Reddit short and CDN domains", () => {
      expect(matchSiteProfile("redd.it")?.id).toBe("reddit");
      expect(matchSiteProfile("redditstatic.com")?.id).toBe("reddit");
      expect(matchSiteProfile("redditmedia.com")?.id).toBe("reddit");
      expect(matchSiteProfile("v.redd.it")?.id).toBe("reddit");
      expect(matchSiteProfile("preview.redd.it")?.id).toBe("reddit");
    });

    // -- Instagram --
    it("matches Instagram main domain", () => {
      expect(matchSiteProfile("instagram.com")?.id).toBe("instagram");
      expect(matchSiteProfile("www.instagram.com")?.id).toBe("instagram");
    });

    it("matches Instagram CDN domain", () => {
      expect(matchSiteProfile("cdninstagram.com")?.id).toBe("instagram");
      expect(matchSiteProfile("scontent.cdninstagram.com")?.id).toBe("instagram");
    });

    // -- Facebook --
    it("matches Facebook main domain", () => {
      expect(matchSiteProfile("facebook.com")?.id).toBe("facebook");
      expect(matchSiteProfile("www.facebook.com")?.id).toBe("facebook");
    });

    it("matches Facebook CDN domain", () => {
      expect(matchSiteProfile("fbcdn.net")?.id).toBe("facebook");
      expect(matchSiteProfile("scontent.fbcdn.net")?.id).toBe("facebook");
    });

    // -- GitHub --
    it("matches GitHub main domain", () => {
      expect(matchSiteProfile("github.com")?.id).toBe("github");
    });

    it("matches GitHub CDN and pages domains", () => {
      expect(matchSiteProfile("githubassets.com")?.id).toBe("github");
      expect(matchSiteProfile("githubusercontent.com")?.id).toBe("github");
      expect(matchSiteProfile("raw.githubusercontent.com")?.id).toBe("github");
      expect(matchSiteProfile("github.io")?.id).toBe("github");
      expect(matchSiteProfile("my-project.github.io")?.id).toBe("github");
    });

    // -- Stack Overflow --
    it("matches Stack Overflow main domain", () => {
      expect(matchSiteProfile("stackoverflow.com")?.id).toBe("stackoverflow");
      expect(matchSiteProfile("www.stackoverflow.com")?.id).toBe("stackoverflow");
    });

    it("matches Stack Exchange network domains", () => {
      expect(matchSiteProfile("stackexchange.com")?.id).toBe("stackoverflow");
      expect(matchSiteProfile("sstatic.net")?.id).toBe("stackoverflow");
      expect(matchSiteProfile("serverfault.com")?.id).toBe("stackoverflow");
      expect(matchSiteProfile("superuser.com")?.id).toBe("stackoverflow");
      expect(matchSiteProfile("askubuntu.com")?.id).toBe("stackoverflow");
    });

    // -- MDN --
    it("matches MDN main domain", () => {
      expect(matchSiteProfile("developer.mozilla.org")?.id).toBe("mdn");
    });

    it("matches Mozilla and MDN CDN domains", () => {
      expect(matchSiteProfile("mozilla.org")?.id).toBe("mdn");
      expect(matchSiteProfile("mdn.mozilla.net")?.id).toBe("mdn");
    });

    // -- npm/CDN --
    it("matches npm main domain", () => {
      expect(matchSiteProfile("npmjs.com")?.id).toBe("npmcdn");
      expect(matchSiteProfile("www.npmjs.com")?.id).toBe("npmcdn");
    });

    it("matches npm registry and CDN domains", () => {
      expect(matchSiteProfile("registry.npmjs.org")?.id).toBe("npmcdn");
      expect(matchSiteProfile("unpkg.com")?.id).toBe("npmcdn");
      expect(matchSiteProfile("jsdelivr.net")?.id).toBe("npmcdn");
      expect(matchSiteProfile("cdn.jsdelivr.net")?.id).toBe("npmcdn");
    });

    // -- Wikipedia --
    it("matches Wikipedia main domain", () => {
      expect(matchSiteProfile("wikipedia.org")?.id).toBe("wikipedia");
      expect(matchSiteProfile("www.wikipedia.org")?.id).toBe("wikipedia");
    });

    it("matches Wikipedia language subdomains", () => {
      expect(matchSiteProfile("en.wikipedia.org")?.id).toBe("wikipedia");
      expect(matchSiteProfile("ja.wikipedia.org")?.id).toBe("wikipedia");
    });

    it("matches Wikimedia domains", () => {
      expect(matchSiteProfile("wikimedia.org")?.id).toBe("wikipedia");
      expect(matchSiteProfile("upload.wikimedia.org")?.id).toBe("wikipedia");
    });

    // -- ChatGPT / OpenAI --
    it("matches OpenAI main domain", () => {
      expect(matchSiteProfile("chatgpt.com")?.id).toBe("openai");
      expect(matchSiteProfile("openai.com")?.id).toBe("openai");
    });

    it("matches OpenAI CDN domains", () => {
      expect(matchSiteProfile("oaistatic.com")?.id).toBe("openai");
      expect(matchSiteProfile("oaiusercontent.com")?.id).toBe("openai");
    });

    // -- Claude / Anthropic --
    it("matches Claude and Anthropic domains", () => {
      expect(matchSiteProfile("claude.ai")?.id).toBe("claude");
      expect(matchSiteProfile("anthropic.com")?.id).toBe("claude");
    });

    // -- Amazon --
    it("matches Amazon main domain", () => {
      expect(matchSiteProfile("amazon.com")?.id).toBe("amazon");
      expect(matchSiteProfile("www.amazon.com")?.id).toBe("amazon");
    });

    it("matches Amazon CDN domains", () => {
      expect(matchSiteProfile("media-amazon.com")?.id).toBe("amazon");
      expect(matchSiteProfile("ssl-images-amazon.com")?.id).toBe("amazon");
    });

    // -- eBay --
    it("matches eBay main domain", () => {
      expect(matchSiteProfile("ebay.com")?.id).toBe("ebay");
      expect(matchSiteProfile("www.ebay.com")?.id).toBe("ebay");
    });

    it("matches eBay CDN domain", () => {
      expect(matchSiteProfile("ebayimg.com")?.id).toBe("ebay");
      expect(matchSiteProfile("i.ebayimg.com")?.id).toBe("ebay");
    });

    // -- Edge cases --
    it("returns null for unknown hosts", () => {
      expect(matchSiteProfile("example.com")).toBeNull();
      expect(matchSiteProfile("unknown-site.org")).toBeNull();
      expect(matchSiteProfile("localhost")).toBeNull();
    });

    it("returns null for empty/malformed hostname", () => {
      expect(matchSiteProfile("")).toBeNull();
    });
  });

  describe("getSiteProfileById", () => {
    it("returns profile by ID for existing profiles", () => {
      expect(getSiteProfileById("youtube")).toBe(YOUTUBE_PROFILE);
      expect(getSiteProfileById("x")).toBe(X_PROFILE);
      expect(getSiteProfileById("ao3")).toBe(AO3_PROFILE);
    });

    it("returns profile by ID for new profiles", () => {
      expect(getSiteProfileById("google")).toBe(GOOGLE_PROFILE);
      expect(getSiteProfileById("bing")).toBe(BING_PROFILE);
      expect(getSiteProfileById("duckduckgo")).toBe(DUCKDUCKGO_PROFILE);
      expect(getSiteProfileById("twitch")).toBe(TWITCH_PROFILE);
      expect(getSiteProfileById("vimeo")).toBe(VIMEO_PROFILE);
      expect(getSiteProfileById("tiktok")).toBe(TIKTOK_PROFILE);
      expect(getSiteProfileById("reddit")).toBe(REDDIT_PROFILE);
      expect(getSiteProfileById("instagram")).toBe(INSTAGRAM_PROFILE);
      expect(getSiteProfileById("facebook")).toBe(FACEBOOK_PROFILE);
      expect(getSiteProfileById("github")).toBe(GITHUB_PROFILE);
      expect(getSiteProfileById("stackoverflow")).toBe(STACKOVERFLOW_PROFILE);
      expect(getSiteProfileById("mdn")).toBe(MDN_PROFILE);
      expect(getSiteProfileById("npmcdn")).toBe(NPMCDN_PROFILE);
      expect(getSiteProfileById("wikipedia")).toBe(WIKIPEDIA_PROFILE);
      expect(getSiteProfileById("openai")).toBe(OPENAI_PROFILE);
      expect(getSiteProfileById("claude")).toBe(CLAUDE_PROFILE);
      expect(getSiteProfileById("amazon")).toBe(AMAZON_PROFILE);
      expect(getSiteProfileById("ebay")).toBe(EBAY_PROFILE);
    });

    it("returns null for unknown ID", () => {
      expect(getSiteProfileById("unknown")).toBeNull();
    });
  });

  describe("getAllProfileHosts", () => {
    it("returns deduped, sorted host list with existing hosts", () => {
      const hosts = getAllProfileHosts();
      // YouTube base hosts
      expect(hosts).toContain("youtube.com");
      expect(hosts).toContain("youtu.be");
      expect(hosts).toContain("googlevideo.com");
      // X base hosts
      expect(hosts).toContain("twitter.com");
      expect(hosts).toContain("x.com");
      expect(hosts).toContain("twimg.com");
      // AO3 base hosts
      expect(hosts).toContain("archiveofourown.org");
    });

    it("returns deduped, sorted host list with new hosts", () => {
      const hosts = getAllProfileHosts();
      // Search
      expect(hosts).toContain("google.com");
      expect(hosts).toContain("bing.com");
      expect(hosts).toContain("duckduckgo.com");
      // Video
      expect(hosts).toContain("twitch.tv");
      expect(hosts).toContain("vimeo.com");
      expect(hosts).toContain("tiktok.com");
      // Social
      expect(hosts).toContain("reddit.com");
      expect(hosts).toContain("instagram.com");
      expect(hosts).toContain("facebook.com");
      // Developer
      expect(hosts).toContain("github.com");
      expect(hosts).toContain("stackoverflow.com");
      expect(hosts).toContain("developer.mozilla.org");
      expect(hosts).toContain("npmjs.com");
      // Knowledge
      expect(hosts).toContain("wikipedia.org");
      // AI
      expect(hosts).toContain("chatgpt.com");
      expect(hosts).toContain("claude.ai");
      // Commerce
      expect(hosts).toContain("amazon.com");
      expect(hosts).toContain("ebay.com");
    });

    it("removes www/m subdomain prefixes", () => {
      const hosts = getAllProfileHosts();
      expect(hosts).not.toContain("www.youtube.com");
      expect(hosts).not.toContain("m.youtube.com");
      expect(hosts).not.toContain("www.twitter.com");
      expect(hosts).not.toContain("www.google.com");
      expect(hosts).not.toContain("www.twitch.tv");
      expect(hosts).not.toContain("m.twitch.tv");
      expect(hosts).not.toContain("www.reddit.com");
    });

    it("returns sorted list", () => {
      const hosts = getAllProfileHosts();
      for (let i = 1; i < hosts.length; i++) {
        expect(hosts[i] >= hosts[i - 1]).toBe(true);
      }
    });

    it("contains no duplicate entries", () => {
      const hosts = getAllProfileHosts();
      expect(hosts.length).toBe(new Set(hosts).size);
    });
  });

  describe("isKnownProfileHost", () => {
    it("returns true for existing known hosts", () => {
      expect(isKnownProfileHost("youtube.com")).toBe(true);
      expect(isKnownProfileHost("x.com")).toBe(true);
      expect(isKnownProfileHost("archiveofourown.org")).toBe(true);
    });

    it("returns true for newly added known hosts", () => {
      expect(isKnownProfileHost("google.com")).toBe(true);
      expect(isKnownProfileHost("bing.com")).toBe(true);
      expect(isKnownProfileHost("duckduckgo.com")).toBe(true);
      expect(isKnownProfileHost("twitch.tv")).toBe(true);
      expect(isKnownProfileHost("vimeo.com")).toBe(true);
      expect(isKnownProfileHost("tiktok.com")).toBe(true);
      expect(isKnownProfileHost("reddit.com")).toBe(true);
      expect(isKnownProfileHost("instagram.com")).toBe(true);
      expect(isKnownProfileHost("facebook.com")).toBe(true);
      expect(isKnownProfileHost("github.com")).toBe(true);
      expect(isKnownProfileHost("stackoverflow.com")).toBe(true);
      expect(isKnownProfileHost("developer.mozilla.org")).toBe(true);
      expect(isKnownProfileHost("npmjs.com")).toBe(true);
      expect(isKnownProfileHost("wikipedia.org")).toBe(true);
      expect(isKnownProfileHost("chatgpt.com")).toBe(true);
      expect(isKnownProfileHost("claude.ai")).toBe(true);
      expect(isKnownProfileHost("amazon.com")).toBe(true);
      expect(isKnownProfileHost("ebay.com")).toBe(true);
    });

    it("returns false for unknown hosts", () => {
      expect(isKnownProfileHost("example.com")).toBe(false);
    });
  });

  describe("profile structure", () => {
    it("all profiles have required fields", () => {
      const validCategories = [
        "video", "social", "archive", "cdn",
        "search", "developer", "knowledge", "commerce", "ai", "forum",
        "email", "messaging", "music", "gaming", "finance", "maps",
        "news", "productivity", "storage", "design", "travel", "jobs", "publishing",
      ];
      for (const profile of SITE_PROFILES) {
        expect(profile.id).toBeTruthy();
        expect(profile.hostPattern).toBeInstanceOf(RegExp);
        expect(profile.hosts.length).toBeGreaterThan(0);
        expect(validCategories).toContain(profile.category);
      }
    });

    // -- Existing profile structure tests (must not be reduced) --

    it("YouTube profile has video category", () => {
      expect(YOUTUBE_PROFILE.category).toBe("video");
    });

    it("YouTube profile has resourceHints with mediaExtensions", () => {
      expect(YOUTUBE_PROFILE.resourceHints?.mediaExtensions).toBeDefined();
      expect(YOUTUBE_PROFILE.resourceHints!.mediaExtensions!.length).toBeGreaterThan(0);
    });

    it("YouTube profile has diagnosticHints with mediaDomains", () => {
      expect(YOUTUBE_PROFILE.diagnosticHints?.mediaDomains).toBeDefined();
      expect(YOUTUBE_PROFILE.diagnosticHints!.mediaDomains).toContain("googlevideo.com");
    });

    it("YouTube profile disables Scramjet caught-error capture noise", () => {
      expect(YOUTUBE_PROFILE.scramjetFlags?.captureErrors).toBe(false);
    });

    it("X profile has social category", () => {
      expect(X_PROFILE.category).toBe("social");
    });

    it("X profile has apiPathPrefixes", () => {
      expect(X_PROFILE.resourceHints?.apiPathPrefixes).toBeDefined();
      expect(X_PROFILE.resourceHints!.apiPathPrefixes!.length).toBeGreaterThan(0);
    });

    it("X profile has loginPaths in diagnosticHints", () => {
      expect(X_PROFILE.diagnosticHints?.loginPaths).toBeDefined();
      expect(X_PROFILE.diagnosticHints!.loginPaths!.length).toBeGreaterThan(0);
    });

    it("AO3 profile has archive category", () => {
      expect(AO3_PROFILE.category).toBe("archive");
    });

    it("AO3 profile has loginPaths in diagnosticHints", () => {
      expect(AO3_PROFILE.diagnosticHints?.loginPaths).toBeDefined();
      expect(AO3_PROFILE.diagnosticHints!.loginPaths).toContain("/users/login");
    });

    it("AO3 profile documents safe and manual-only diagnostic paths", () => {
      expect(AO3_PROFILE.diagnosticHints?.safeProbePaths).toEqual(
        expect.arrayContaining(["/", "/works/"])
      );
      expect(AO3_PROFILE.diagnosticHints?.manualOnlyPaths).toEqual(
        expect.arrayContaining(["/works/search", "/tags/search"])
      );
    });

    it("AO3 profile disables risky generic runtime patches", () => {
      expect(AO3_PROFILE.runtimeHints?.disableFingerprintGuard).toBe(true);
      expect(AO3_PROFILE.runtimeHints?.legacyFunctionToStringGuard).toBe(true);
    });

    // -- New profile structure tests --

    it("Google profile has search category", () => {
      expect(GOOGLE_PROFILE.category).toBe("search");
    });

    it("Google profile has apiPathPrefixes for search suggest", () => {
      expect(GOOGLE_PROFILE.resourceHints?.apiPathPrefixes).toBeDefined();
      expect(GOOGLE_PROFILE.resourceHints!.apiPathPrefixes!.length).toBeGreaterThan(0);
    });

    it("Bing profile has search category", () => {
      expect(BING_PROFILE.category).toBe("search");
    });

    it("DuckDuckGo profile has search category", () => {
      expect(DUCKDUCKGO_PROFILE.category).toBe("search");
    });

    it("DuckDuckGo profile covers duck.com short domain", () => {
      expect(DUCKDUCKGO_PROFILE.hosts).toContain("duck.com");
    });

    it("Twitch profile has video category", () => {
      expect(TWITCH_PROFILE.category).toBe("video");
    });

    it("Twitch profile has mediaDomains for CDN", () => {
      expect(TWITCH_PROFILE.diagnosticHints?.mediaDomains).toBeDefined();
      expect(TWITCH_PROFILE.diagnosticHints!.mediaDomains!.length).toBeGreaterThan(0);
    });

    it("Twitch profile has mediaExtensions", () => {
      expect(TWITCH_PROFILE.resourceHints?.mediaExtensions).toBeDefined();
      expect(TWITCH_PROFILE.resourceHints!.mediaExtensions!.length).toBeGreaterThan(0);
    });

    it("Vimeo profile has video category", () => {
      expect(VIMEO_PROFILE.category).toBe("video");
    });

    it("Vimeo profile has vimeocdn.com as media domain", () => {
      expect(VIMEO_PROFILE.diagnosticHints?.mediaDomains).toContain("vimeocdn.com");
    });

    it("TikTok profile has video category", () => {
      expect(TIKTOK_PROFILE.category).toBe("video");
    });

    it("TikTok profile covers byteoversea.com and ibytedtos.com CDNs", () => {
      expect(TIKTOK_PROFILE.hosts).toContain("byteoversea.com");
      expect(TIKTOK_PROFILE.hosts).toContain("ibytedtos.com");
    });

    it("Reddit profile has social category", () => {
      expect(REDDIT_PROFILE.category).toBe("social");
    });

    it("Reddit profile has apiPathPrefixes", () => {
      expect(REDDIT_PROFILE.resourceHints?.apiPathPrefixes).toBeDefined();
      expect(REDDIT_PROFILE.resourceHints!.apiPathPrefixes!.length).toBeGreaterThan(0);
    });

    it("Reddit profile has mediaDomains for video CDN", () => {
      expect(REDDIT_PROFILE.diagnosticHints?.mediaDomains).toContain("v.redd.it");
    });

    it("Instagram profile has social category", () => {
      expect(INSTAGRAM_PROFILE.category).toBe("social");
    });

    it("Instagram profile has manualOnlyPaths for auth pages", () => {
      expect(INSTAGRAM_PROFILE.diagnosticHints?.manualOnlyPaths).toBeDefined();
      expect(INSTAGRAM_PROFILE.diagnosticHints!.manualOnlyPaths!.length).toBeGreaterThan(0);
    });

    it("Facebook profile has social category", () => {
      expect(FACEBOOK_PROFILE.category).toBe("social");
    });

    it("Facebook profile has manualOnlyPaths for auth pages", () => {
      expect(FACEBOOK_PROFILE.diagnosticHints?.manualOnlyPaths).toBeDefined();
      expect(FACEBOOK_PROFILE.diagnosticHints!.manualOnlyPaths!.length).toBeGreaterThan(0);
    });

    it("GitHub profile has developer category", () => {
      expect(GITHUB_PROFILE.category).toBe("developer");
    });

    it("GitHub profile has apiPathPrefixes for REST API", () => {
      expect(GITHUB_PROFILE.resourceHints?.apiPathPrefixes).toContain("/api/");
    });

    it("GitHub profile covers raw.githubusercontent.com and github.io", () => {
      expect(GITHUB_PROFILE.hosts).toContain("raw.githubusercontent.com");
      expect(GITHUB_PROFILE.hosts).toContain("github.io");
    });

    it("Stack Overflow profile has developer category", () => {
      expect(STACKOVERFLOW_PROFILE.category).toBe("developer");
    });

    it("Stack Overflow profile covers Stack Exchange network hosts", () => {
      expect(STACKOVERFLOW_PROFILE.hosts).toContain("stackexchange.com");
      expect(STACKOVERFLOW_PROFILE.hosts).toContain("sstatic.net");
      expect(STACKOVERFLOW_PROFILE.hosts).toContain("serverfault.com");
    });

    it("MDN profile has developer category", () => {
      expect(MDN_PROFILE.category).toBe("developer");
    });

    it("npm/CDN profile has developer category", () => {
      expect(NPMCDN_PROFILE.category).toBe("developer");
    });

    it("npm/CDN profile covers unpkg.com and jsdelivr.net CDNs", () => {
      expect(NPMCDN_PROFILE.hosts).toContain("unpkg.com");
      expect(NPMCDN_PROFILE.hosts).toContain("jsdelivr.net");
    });

    it("Wikipedia profile has knowledge category", () => {
      expect(WIKIPEDIA_PROFILE.category).toBe("knowledge");
    });

    it("Wikipedia profile covers wikimedia.org upload host", () => {
      expect(WIKIPEDIA_PROFILE.hosts).toContain("upload.wikimedia.org");
    });

    it("OpenAI profile has ai category", () => {
      expect(OPENAI_PROFILE.category).toBe("ai");
    });

    it("OpenAI profile has manualOnlyPaths for auth pages", () => {
      expect(OPENAI_PROFILE.diagnosticHints?.manualOnlyPaths).toBeDefined();
      expect(OPENAI_PROFILE.diagnosticHints!.manualOnlyPaths!.length).toBeGreaterThan(0);
    });

    it("Claude profile has ai category", () => {
      expect(CLAUDE_PROFILE.category).toBe("ai");
    });

    it("Amazon profile has commerce category", () => {
      expect(AMAZON_PROFILE.category).toBe("commerce");
    });

    it("Amazon profile has login and manualOnly paths for auth pages", () => {
      expect(AMAZON_PROFILE.diagnosticHints?.loginPaths).toBeDefined();
      expect(AMAZON_PROFILE.diagnosticHints!.loginPaths!.length).toBeGreaterThan(0);
      expect(AMAZON_PROFILE.diagnosticHints?.manualOnlyPaths).toBeDefined();
    });

    it("eBay profile has commerce category", () => {
      expect(EBAY_PROFILE.category).toBe("commerce");
    });

    it("eBay profile covers ebayimg.com CDN", () => {
      expect(EBAY_PROFILE.hosts).toContain("ebayimg.com");
    });
  });
});
