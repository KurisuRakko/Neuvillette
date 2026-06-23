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
  SITE_PROFILES,
  getAllProfileHosts,
  getSiteProfileById,
  isKnownProfileHost,
  matchSiteProfile,
} from "../src/siteProfiles";

describe("siteProfiles", () => {
  describe("matchSiteProfile", () => {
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

    it("matches X/Twitter domains", () => {
      expect(matchSiteProfile("twitter.com")?.id).toBe("x");
      expect(matchSiteProfile("www.twitter.com")?.id).toBe("x");
      expect(matchSiteProfile("x.com")?.id).toBe("x");
      expect(matchSiteProfile("twimg.com")?.id).toBe("x");
      expect(matchSiteProfile("pbs.twimg.com")?.id).toBe("x");
      expect(matchSiteProfile("video.twimg.com")?.id).toBe("x");
    });

    it("matches AO3 domains", () => {
      expect(matchSiteProfile("archiveofourown.org")?.id).toBe("ao3");
      expect(matchSiteProfile("www.archiveofourown.org")?.id).toBe("ao3");
    });

    it("returns null for unknown hosts", () => {
      expect(matchSiteProfile("example.com")).toBeNull();
      expect(matchSiteProfile("github.com")).toBeNull();
      expect(matchSiteProfile("localhost")).toBeNull();
    });

    it("returns null for empty/malformed hostname", () => {
      expect(matchSiteProfile("")).toBeNull();
    });
  });

  describe("getSiteProfileById", () => {
    it("returns profile by ID", () => {
      expect(getSiteProfileById("youtube")).toBe(YOUTUBE_PROFILE);
      expect(getSiteProfileById("x")).toBe(X_PROFILE);
      expect(getSiteProfileById("ao3")).toBe(AO3_PROFILE);
    });

    it("returns null for unknown ID", () => {
      expect(getSiteProfileById("unknown")).toBeNull();
    });
  });

  describe("getAllProfileHosts", () => {
    it("returns deduped, sorted host list", () => {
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

    it("removes www/m subdomain prefixes", () => {
      const hosts = getAllProfileHosts();
      expect(hosts).not.toContain("www.youtube.com");
      expect(hosts).not.toContain("m.youtube.com");
      expect(hosts).not.toContain("www.twitter.com");
    });

    it("returns sorted list", () => {
      const hosts = getAllProfileHosts();
      for (let i = 1; i < hosts.length; i++) {
        expect(hosts[i] >= hosts[i - 1]).toBe(true);
      }
    });
  });

  describe("isKnownProfileHost", () => {
    it("returns true for known hosts", () => {
      expect(isKnownProfileHost("youtube.com")).toBe(true);
      expect(isKnownProfileHost("x.com")).toBe(true);
      expect(isKnownProfileHost("archiveofourown.org")).toBe(true);
    });

    it("returns false for unknown hosts", () => {
      expect(isKnownProfileHost("example.com")).toBe(false);
    });
  });

  describe("profile structure", () => {
    it("all profiles have required fields", () => {
      for (const profile of SITE_PROFILES) {
        expect(profile.id).toBeTruthy();
        expect(profile.hostPattern).toBeInstanceOf(RegExp);
        expect(profile.hosts.length).toBeGreaterThan(0);
        expect(["video", "social", "archive", "cdn"]).toContain(profile.category);
      }
    });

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
  });
});
