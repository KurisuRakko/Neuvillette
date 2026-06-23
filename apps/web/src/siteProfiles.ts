/**
 * siteProfiles — 统一站点兼容配置层。
 *
 * 之前站点相关的 Scramjet 标志、受限主机列表、注入规则散落在多个文件中，
 * 难以维护。现在集中定义每个目标站点的 profile，各模块按需读取。
 *
 * 使用约定：
 *   - hostPattern 用于运行时主机名匹配（正则）
 *   - hosts 用于快速提取主机名列表（如 LIMITED_COMPAT_HOSTS）
 *   - scramjetFlags 覆盖默认 Scramjet 重写策略
 *   - runtimeHints 控制壳层运行时插件的站点级开关
 *   - resourceHints 帮助 transportHeaders 识别媒体/API 资源
 *   - diagnosticHints 帮助诊断端点做站点特化判断
 *   - 站点补丁 injectionRules 定义在 plugins/sitePatches.ts 中，不放在这里
 */
import type { ScramjetFlags } from "@mercuryworkshop/scramjet";

/** 站点分类 */
export type SiteCategory = "video" | "social" | "archive" | "cdn";

/** 单个站点的兼容配置 */
export interface SiteProfile {
	/** 唯一标识符，用于日志和诊断 */
	id: string;
	/** 主机名匹配正则（用于运行时 hostname 匹配） */
	hostPattern: RegExp;
	/** 该站点涉及的主机名列表（用于快速查找和列表生成） */
	hosts: string[];
	/** 站点分类 */
	category: SiteCategory;
	/** Scramjet 标志覆盖（合并到默认标志之上） */
	scramjetFlags?: Partial<ScramjetFlags>;
	/** 运行时插件提示：用于禁用会破坏特定旧站点脚本的通用补丁 */
	runtimeHints?: {
		/** 站点旧脚本依赖原生函数形态时，跳过 Canvas/Audio 指纹扰动 */
		disableFingerprintGuard?: boolean;
		/** 站点需要兼容旧版库对 Function.prototype.toString 的调用 */
		legacyFunctionToStringGuard?: boolean;
	};
	/** 资源类型提示：帮助 transportHeaders 识别特殊资源 */
	resourceHints?: {
		/** 额外的媒体文件扩展名（如 DASH/HLS 特有的 .mpd .m4s .ts） */
		mediaExtensions?: string[];
		/** API 路径前缀（对这些路径的请求保留更多原始头） */
		apiPathPrefixes?: string[];
	};
	/** 诊断提示：帮助兼容诊断模块做站点特化判断 */
	diagnosticHints?: {
		/** 媒体资源分发域名（如 googlevideo.com, video.twimg.com） */
		mediaDomains?: string[];
		/** 登录页路径特征（用于识别 login_required） */
		loginPaths?: string[];
		/** 空页面启发词（DOM 中只有这些文本时判为 empty_page） */
		emptyPageHeuristics?: string[];
		/** 可做低风险文档浅探测的公开路径前缀 */
		safeProbePaths?: string[];
		/** 需要用户显式触发诊断、不应进入自动 smoke/抓取的路径前缀 */
		manualOnlyPaths?: string[];
	};
}

// ============ YouTube 配置 ============

const youtubeHosts = [
	"youtube.com",
	"www.youtube.com",
	"m.youtube.com",
	"youtu.be",
	"googlevideo.com",
	"ytimg.com",
	"ggpht.com",
];

const youtubeHostPattern =
	/(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|ytimg\.com|ggpht\.com)$/;

export const YOUTUBE_PROFILE: SiteProfile = {
	id: "youtube",
	hostPattern: youtubeHostPattern,
	hosts: youtubeHosts,
	category: "video",
	resourceHints: {
		mediaExtensions: [
			"mpd",
			"m4s",
			"ts",
			"m3u8",
			"mp4",
			"webm",
		],
		apiPathPrefixes: ["/youtubei/v1/", "/api/stats/"],
	},
	diagnosticHints: {
		mediaDomains: ["googlevideo.com"],
		loginPaths: ["/signin", "/account", "/accounts/"],
		// YouTube 播放页即使加载失败，DOM 仍可能包含这些关键词
		emptyPageHeuristics: [
			"youtube",
			"video",
			"watch",
		],
	},
};

// ============ X / Twitter 配置 ============

const xHosts = [
	"twitter.com",
	"www.twitter.com",
	"x.com",
	"www.x.com",
	"twimg.com",
	"abs.twimg.com",
	"pbs.twimg.com",
	"video.twimg.com",
	"api.twitter.com",
	"api.x.com",
];

const xHostPattern =
	/(^|\.)(twitter\.com|x\.com|twimg\.com)$/;

export const X_PROFILE: SiteProfile = {
	id: "x",
	hostPattern: xHostPattern,
	hosts: xHosts,
	category: "social",
	resourceHints: {
		mediaExtensions: ["mp4", "m3u8", "ts", "m4s"],
		// X 的 GraphQL API 和 guest token 端点需要保留 Authorization/x-csrf-token
		apiPathPrefixes: [
			"/i/api/",
			"/1.1/guest/",
			"/1.1/onboarding/",
		],
	},
	diagnosticHints: {
		mediaDomains: ["video.twimg.com"],
		loginPaths: ["/login", "/signup", "/i/flow/login"],
		// X 登录墙的关键特征
		emptyPageHeuristics: [
			"twitter",
			"sign in",
			"log in",
			"x.com",
		],
	},
};

// ============ AO3 (Archive of Our Own) 配置 ============

const ao3Hosts = [
	"archiveofourown.org",
	"www.archiveofourown.org",
	"ao3.org",
	"www.ao3.org",
];

const ao3HostPattern = /(^|\.)(archiveofourown\.org|ao3\.org)$/;

export const AO3_PROFILE: SiteProfile = {
	id: "ao3",
	hostPattern: ao3HostPattern,
	hosts: ao3Hosts,
	category: "archive",
	runtimeHints: {
		disableFingerprintGuard: true,
		legacyFunctionToStringGuard: true,
	},
	// AO3 是老式服务端渲染站点，优先保持原生运行时形态。
	resourceHints: {
		// AO3 没有特殊的媒体资源
		apiPathPrefixes: [],
	},
	diagnosticHints: {
		loginPaths: ["/users/login", "/users/confirm"],
		safeProbePaths: ["/", "/users/login", "/users/confirm", "/works/"],
		manualOnlyPaths: [
			"/works/search",
			"/bookmarks/search",
			"/people/search",
			"/tags/search",
		],
		// AO3 无搜索结果页或空作品集可能只返回少量文本
		emptyPageHeuristics: [
			"archive of our own",
			"ao3",
			"works",
			"bookmarks",
		],
	},
};

// ============ Profile 注册表 ============

/** 所有已注册的站点 profile（按优先级排序：video > social > archive） */
export const SITE_PROFILES: SiteProfile[] = [
	YOUTUBE_PROFILE,
	X_PROFILE,
	AO3_PROFILE,
];

/** profile ID 到 profile 的快速索引 */
const PROFILE_BY_ID = new Map<string, SiteProfile>(
	SITE_PROFILES.map((p) => [p.id, p]),
);

/** 根据主机名匹配站点 profile（首次匹配即返回） */
export function matchSiteProfile(hostname: string): SiteProfile | null {
	const normalizedHost = hostname.toLowerCase();
	for (const profile of SITE_PROFILES) {
		if (profile.hostPattern.test(normalizedHost)) return profile;
	}
	return null;
}

/** 根据 profile ID 获取 profile */
export function getSiteProfileById(id: string): SiteProfile | null {
	return PROFILE_BY_ID.get(id) ?? null;
}

/** 获取所有 profile 涵盖的主机名去重列表（供 LIMITED_COMPAT_HOSTS 等使用） */
export function getAllProfileHosts(): string[] {
	const seen = new Set<string>();
	for (const profile of SITE_PROFILES) {
		for (const host of profile.hosts) {
			// 只保留基础域名（去掉子域变体如 www. m.）
			const baseHost = host.replace(/^(www\.|m\.)/, "");
			seen.add(baseHost);
		}
	}
	return Array.from(seen).sort();
}

/** 判断主机名是否匹配任意已知网站 profile */
export function isKnownProfileHost(hostname: string): boolean {
	return matchSiteProfile(hostname) !== null;
}
