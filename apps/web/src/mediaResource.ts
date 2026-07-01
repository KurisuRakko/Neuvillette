/**
 * mediaResource — 媒体资源识别与传输头保留策略。
 *
 * 代理默认会剥离 Content-Length、Range、ETag 等响应头，因为它们属于
 * "传输层头"或"全源策略头"。但音视频播放（DASH/HLS/MP4）需要这些头
 * 来支持 seeking、分段下载和缓存验证。
 *
 * 此模块提供：
 *   - 媒体 URL 模式识别（DASH manifest、HLS playlist、分段文件）
 *   - YouTube/X/AO3 特化的媒体域名匹配
 */
import type { SiteProfile } from "./siteProfiles";

// ============ 媒体资源 URL 识别 ============

/** 通用媒体文件扩展名 */
const GENERIC_MEDIA_EXTENSIONS = [
	"mp4", "webm", "ogv", "mov", "m4v",
	"3g2", "3gp", "f4a", "f4v", "flv", "mka", "mkv",
	"mp3", "aac", "flac", "oga", "ogg", "opus", "wav", "weba",
	"m3u8", "mpd", "m4s", "ts", "vtt",
	// 补充流媒体格式
	"isml", "ism", "ismv", "isma", // IIS Smooth Streaming
	"key", // HLS 加密密钥
	"m3u", // HLS 旧格式
	"m4a", "m4b", "m4p", "m4r", // MPEG-4 音频变体
	"aac", "ac3", "eac3", // 音频编码
	"ssdn", // Smooth Streaming
	"dash", // DASH 目录路径
	"chk", // 分段校验
	"media", // 通用媒体分段
	"pcm", "wma", "wmv", // Windows Media
	"ape", // Monkey's Audio
	"dts", // DTS 音频
	"ra", "ram", // RealAudio
	"rm", "rmvb", // RealMedia
	"divx", "xvid", // 旧视频格式
	"asf", // Advanced Systems Format
	"swf", "flv", // Flash 视频（遗留）
	"weba", "webm", // Web Media
];

/** 路径关键词（匹配 DASH/HLS/视频分段等模式） */
const MEDIA_PATH_KEYWORDS = [
	"videoplayback",
	"dash",
	"hls",
	"segment",
	"fragment",
	"init-",
	"range/",
	"media-", // 通用媒体流
	".m3u8", // HLS 播放列表（路径关键词）
	".mpd", // DASH manifest
	"chunk", // 分段流
	"seq-", // 序列化分段
	"stream", // 流媒体路径
	"live", // 直播流
	"bytestream", // 字节流
	"transcoded", // 转码输出
	".ts", // MPEG-TS 分段（路径匹配）
	"cmaf", // Common Media Application Format
	"playready", // DRM
	"widevine", // DRM
	"clearkey", // DRM
];

/** manifest 只有出现在流媒体上下文时才按媒体处理，避免误伤 PWA/site manifest。 */
const MEDIA_MANIFEST_PATTERNS = [
	/(^|\/)(?:dash|hls|video|audio|stream|playlist)[^/]*manifest(?:\/|$|\.)/,
	/(^|\/)manifest(?:\/|$|\.).*(?:dash|hls|video|audio|stream|playlist)/,
];

/**
 * 判断给定 URL 是否为音视频资源。
 * 综合扩展名、路径关键词、站点 profile 的 mediaDomains 和 mediaExtensions 判断。
 */
export function isMediaResourceUrl(
	url: URL | string,
	profile?: SiteProfile | null,
): boolean {
	let parsed: URL;
	try {
		parsed = typeof url === "string" ? new URL(url) : url;
	} catch {
		return false;
	}

	const pathname = parsed.pathname.toLowerCase();
	const search = parsed.search.toLowerCase();

	// 通过已知媒体路径关键词判断（YouTube videoplayback、DASH manifest 等）
	for (const keyword of MEDIA_PATH_KEYWORDS) {
		if (pathname.includes(keyword) || search.includes(keyword)) return true;
	}

	if (
		MEDIA_MANIFEST_PATTERNS.some((pattern) => pattern.test(pathname)) ||
		MEDIA_MANIFEST_PATTERNS.some((pattern) => pattern.test(search))
	) {
		return true;
	}

	// 通过扩展名判断
	const segment = pathname.split("/").pop() || "";
	const extension = segment.includes(".") ? segment.split(".").pop() || "" : "";

	// 通用媒体扩展名
	if (GENERIC_MEDIA_EXTENSIONS.includes(extension)) return true;

	// Profile 特设的媒体扩展名（如 .mpd、.m4s 等 DASH 特有扩展名已在通用名单中，
	// 但 profile 可以额外添加自定义扩展名）
	const profileMediaExtensions = profile?.resourceHints?.mediaExtensions;
	if (profileMediaExtensions && extension) {
		if (profileMediaExtensions.includes(extension)) return true;
	}

	// Profile 特设的媒体域名（如 googlevideo.com、video.twimg.com）
	const hostname = parsed.hostname.toLowerCase();
	const profileMediaDomains = profile?.diagnosticHints?.mediaDomains;
	if (profileMediaDomains) {
		for (const domain of profileMediaDomains) {
			if (hostname === domain || hostname.endsWith(`.${domain}`)) return true;
		}
	}

	return false;
}

/**
 * 判断给定 URL 是否为已知站点的 API 请求（需要保留 Authorization 等认证头）。
 */
export function isApiResourceUrl(
	url: URL | string,
	profile?: SiteProfile | null,
): boolean {
	let parsed: URL;
	try {
		parsed = typeof url === "string" ? new URL(url) : url;
	} catch {
		return false;
	}

	const profileApiPrefixes = profile?.resourceHints?.apiPathPrefixes;
	if (!profileApiPrefixes || profileApiPrefixes.length === 0) return false;

	const pathname = parsed.pathname.toLowerCase();
	return profileApiPrefixes.some((prefix) => pathname.startsWith(prefix));
}

// ============ 媒体响应头保留策略 ============

/**
 * 媒体资源响应中必须保留的头（音视频分段下载/seeking 必需）。
 * 这些头在普通 HTML/文本响应中会被剥离（因为代理源共享时多站点值会互相污染），
 * 但媒体资源的 Content-Length/Range 等值是 URL 级别的，不存在跨站污染问题。
 */
export const MEDIA_PRESERVE_RESPONSE_HEADERS = new Set([
	"content-length",
	"content-range",
	"accept-ranges",
	"etag",
	"cache-control",
	"last-modified",
	"content-type",
	"content-disposition",
	"date",
	"expires",
]);

/**
 * 媒体资源请求中需要保留的头（Range seeking 必需）。
 * 普通请求中这些头会被 proxyOwnedRequestHeaders 剥离。
 */
export const MEDIA_PRESERVE_REQUEST_HEADERS = new Set([
	"range",
	"if-range",
]);

/** 判断某个响应头在媒体资源场景下是否应该保留 */
export function isMediaPreservedResponseHeader(headerName: string): boolean {
	return MEDIA_PRESERVE_RESPONSE_HEADERS.has(headerName.toLowerCase());
}
