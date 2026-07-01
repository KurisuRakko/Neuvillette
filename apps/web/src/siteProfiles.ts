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
import type { SiteCategory, SiteProfile } from "./siteProfileTypes";
import { EXTENDED_SITE_PROFILES } from "./siteProfilesData";
import { BULK_SITE_PROFILES } from "./siteProfilesBulk";
import { TOP400_SITE_PROFILES } from "./siteProfilesTop400";

// Re-export types for backward compatibility
export type { SiteCategory, SiteProfile } from "./siteProfileTypes";

// SiteCategory 和 SiteProfile 类型定义已提取至 siteProfileTypes.ts，
// 以避免 siteProfiles.ts ↔ siteProfilesData.ts 循环导入。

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
  headerProfile: {
    // YouTube uses Google's anti-bot infrastructure; needs consistent Chrome headers
    acceptLanguage: "en-US",
    // googlevideo CDN 校验 Referer 是否为 youtube.com，否则返回 403
    refererOverride: "https://www.youtube.com/",
  },
  scramjetFlags: {
    // YouTube 播放器会大量 throw/catch 存储、Cast 和 codec 探测异常。
    // 这些已捕获异常被 Scramjet 逐条上报时会拖慢播放页；真实媒体错误仍由站点补丁上报。
    captureErrors: false,
  },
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
  scramjetFlags: {
    // X/Twitter 大量使用 GraphQL API 返回预期错误（404 已删除内容、403 受限等），
    // Scramjet 逐条捕获这些错误会拖慢频繁刷新/滚动页面的交互响应。
    captureErrors: false,
    // X.com 高度混淆的 JS（模板字面量、动态代码生成）经 Scramjet 解构重写后
    // 可能产生无效输出，导致 DOM 注入阶段抛出 SyntaxError。
    // 关闭解构重写让 Scramjet 回退到更安全的正则/字符串替换方案。
    destructureRewrites: false,
    // X.com 使用 Web Worker 处理后端任务，Scramjet 的 Worker 封装
    // 可能干扰 Worker 内对 self.location 等 API 的访问，关闭以兼容。
    encapsulateWorkers: false,
    // 当 Scramjet 的 JS 重写器产生无法安全注入的无效输出时，
    // 直接跳过该脚本而非将损坏内容注入 DOM 导致 SyntaxError。
    allowInvalidJs: false,
    // 拦截失败时跳过脚本注入，避免将未正确重写的脚本内容传入页面。
    allowFailedIntercepts: false,
  },
  headerProfile: {
    // X/Twitter 使用 Arkose Labs 验证；禁用 Client Hints 减少浏览器指纹暴露面
    acceptLanguage: "en-US",
    disableClientHints: true,
  },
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

// ============ 搜索 ============

// --- Google ---

const googleHosts = [
  "google.com",
  "www.google.com",
  "gstatic.com",
  "googleapis.com",
  "googleusercontent.com",
];

const googleHostPattern =
  /(^|\.)(google\.com|gstatic\.com|googleapis\.com|googleusercontent\.com)$/;

export const GOOGLE_PROFILE: SiteProfile = {
  id: "google",
  hostPattern: googleHostPattern,
  hosts: googleHosts,
  category: "search",
  headerProfile: {
    // Google 要求完整的 Sec-CH-UA 版本列表用于 reCAPTCHA 风险评分
    // 同时需要与 Chrome 一致的 Accept-Language
    acceptLanguage: "en-US",
  },
  resourceHints: {
    apiPathPrefixes: ["/complete/search"],
  },
  diagnosticHints: {
    loginPaths: ["/accounts/", "/signin"],
    emptyPageHeuristics: ["google", "search", "gstatic"],
    safeProbePaths: ["/"],
  },
};

// --- Bing ---

const bingHosts = [
  "bing.com",
  "www.bing.com",
  "r.bing.com",
  "th.bing.com",
];

const bingHostPattern =
  /(^|\.)(bing\.com)$/;

export const BING_PROFILE: SiteProfile = {
  id: "bing",
  hostPattern: bingHostPattern,
  hosts: bingHosts,
  category: "search",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/AS/Suggestions"],
  },
  diagnosticHints: {
    loginPaths: ["/account"],
    emptyPageHeuristics: ["bing", "search", "microsoft"],
    safeProbePaths: ["/"],
  },
};

// --- DuckDuckGo ---

const duckduckgoHosts = [
  "duckduckgo.com",
  "www.duckduckgo.com",
  "start.duckduckgo.com",
  "duck.com",
];

const duckduckgoHostPattern =
  /(^|\.)(duckduckgo\.com|duck\.com)$/;

export const DUCKDUCKGO_PROFILE: SiteProfile = {
  id: "duckduckgo",
  hostPattern: duckduckgoHostPattern,
  hosts: duckduckgoHosts,
  category: "search",
  diagnosticHints: {
    emptyPageHeuristics: ["duckduckgo", "search", "privacy"],
    safeProbePaths: ["/"],
  },
};

// ============ 视频 / 流媒体 ============

// --- Twitch ---

const twitchHosts = [
  "twitch.tv",
  "www.twitch.tv",
  "m.twitch.tv",
  "ttvnw.net",
  "jtvnw.net",
];

const twitchHostPattern =
  /(^|\.)(twitch\.tv|ttvnw\.net|jtvnw\.net)$/;

export const TWITCH_PROFILE: SiteProfile = {
  id: "twitch",
  hostPattern: twitchHostPattern,
  hosts: twitchHosts,
  category: "video",
  resourceHints: {
    mediaExtensions: ["m3u8", "ts", "m4s", "mp4"],
    apiPathPrefixes: ["/api/", "/gql/"],
  },
  diagnosticHints: {
    mediaDomains: ["ttvnw.net", "jtvnw.net"],
    loginPaths: ["/login"],
    emptyPageHeuristics: ["twitch", "stream", "channel"],
  },
};

// --- Vimeo ---

const vimeoHosts = [
  "vimeo.com",
  "player.vimeo.com",
  "vimeocdn.com",
];

const vimeoHostPattern =
  /(^|\.)(vimeo\.com|vimeocdn\.com)$/;

export const VIMEO_PROFILE: SiteProfile = {
  id: "vimeo",
  hostPattern: vimeoHostPattern,
  hosts: vimeoHosts,
  category: "video",
  resourceHints: {
    mediaExtensions: ["mpd", "m4s", "mp4", "webm", "m3u8"],
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    mediaDomains: ["vimeocdn.com"],
    loginPaths: ["/log_in"],
    emptyPageHeuristics: ["vimeo", "player", "video"],
  },
};

// --- TikTok ---

const tiktokHosts = [
  "tiktok.com",
  "www.tiktok.com",
  "tiktokcdn.com",
  "byteoversea.com",
  "ibytedtos.com",
];

const tiktokHostPattern =
  /(^|\.)(tiktok\.com|tiktokcdn\.com|byteoversea\.com|ibytedtos\.com)$/;

export const TIKTOK_PROFILE: SiteProfile = {
  id: "tiktok",
  hostPattern: tiktokHostPattern,
  hosts: tiktokHosts,
  category: "video",
  resourceHints: {
    mediaExtensions: ["mp4", "webm", "m3u8"],
    apiPathPrefixes: ["/api/", "/node/"],
  },
  diagnosticHints: {
    mediaDomains: ["tiktokcdn.com", "byteoversea.com", "ibytedtos.com"],
    loginPaths: ["/login"],
    emptyPageHeuristics: ["tiktok", "video", "following"],
  },
};

// ============ 社交 / 论坛 ============

// --- Reddit ---

const redditHosts = [
  "reddit.com",
  "www.reddit.com",
  "old.reddit.com",
  "redd.it",
  "redditstatic.com",
  "redditmedia.com",
  "v.redd.it",
  "preview.redd.it",
];

const redditHostPattern =
  /(^|\.)(reddit\.com|redd\.it|redditstatic\.com|redditmedia\.com)$/;

export const REDDIT_PROFILE: SiteProfile = {
  id: "reddit",
  hostPattern: redditHostPattern,
  hosts: redditHosts,
  category: "social",
  resourceHints: {
    mediaExtensions: ["mp4", "webm", "m3u8"],
    apiPathPrefixes: ["/api/", "/svc/"],
  },
  diagnosticHints: {
    mediaDomains: ["v.redd.it"],
    loginPaths: ["/login", "/register"],
    emptyPageHeuristics: ["reddit", "comment", "post", "community"],
  },
};

// --- Instagram ---

const instagramHosts = [
  "instagram.com",
  "www.instagram.com",
  "cdninstagram.com",
];

const instagramHostPattern =
  /(^|\.)(instagram\.com|cdninstagram\.com)$/;

export const INSTAGRAM_PROFILE: SiteProfile = {
  id: "instagram",
  hostPattern: instagramHostPattern,
  hosts: instagramHosts,
  category: "social",
  scramjetFlags: {
    captureErrors: false, // Instagram 动态加载中大量预期错误（未加载资源等）
  },
  resourceHints: {
    mediaExtensions: ["mp4", "webm"],
    apiPathPrefixes: ["/api/", "/graphql/"],
  },
  diagnosticHints: {
    loginPaths: ["/accounts/login", "/accounts/emailsignup"],
    emptyPageHeuristics: ["instagram", "log in", "sign up"],
    manualOnlyPaths: ["/accounts/"],
  },
};

// --- Facebook ---

const facebookHosts = [
  "facebook.com",
  "www.facebook.com",
  "fbcdn.net",
];

const facebookHostPattern =
  /(^|\.)(facebook\.com|fbcdn\.net)$/;

export const FACEBOOK_PROFILE: SiteProfile = {
  id: "facebook",
  hostPattern: facebookHostPattern,
  hosts: facebookHosts,
  category: "social",
  scramjetFlags: {
    captureErrors: false, // Facebook 动态时间线加载中有大量预期错误
  },
  resourceHints: {
    mediaExtensions: ["mp4", "webm"],
    apiPathPrefixes: ["/api/", "/ajax/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/recover", "/reg/"],
    emptyPageHeuristics: ["facebook", "log in", "sign up"],
    manualOnlyPaths: ["/login", "/recover", "/reg/"],
  },
};

// ============ 开发者 / 文档 ============

// --- GitHub ---

const githubHosts = [
  "github.com",
  "githubassets.com",
  "githubusercontent.com",
  "raw.githubusercontent.com",
  "github.io",
];

const githubHostPattern =
  /(^|\.)(github\.com|githubassets\.com|githubusercontent\.com|github\.io)$/;

export const GITHUB_PROFILE: SiteProfile = {
  id: "github",
  hostPattern: githubHostPattern,
  hosts: githubHosts,
  category: "developer",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/session"],
    emptyPageHeuristics: ["github", "repository", "code", "pull"],
    safeProbePaths: ["/"],
  },
};

// --- Stack Overflow / Stack Exchange ---

const stackoverflowHosts = [
  "stackoverflow.com",
  "www.stackoverflow.com",
  "stackexchange.com",
  "sstatic.net",
  "serverfault.com",
  "superuser.com",
  "askubuntu.com",
];

const stackoverflowHostPattern =
  /(^|\.)(stackoverflow\.com|stackexchange\.com|sstatic\.net|serverfault\.com|superuser\.com|askubuntu\.com)$/;

export const STACKOVERFLOW_PROFILE: SiteProfile = {
  id: "stackoverflow",
  hostPattern: stackoverflowHostPattern,
  hosts: stackoverflowHosts,
  category: "developer",
  diagnosticHints: {
    loginPaths: ["/users/login"],
    emptyPageHeuristics: ["stack", "overflow", "question", "answer"],
    safeProbePaths: ["/"],
  },
};

// --- MDN ---

const mdnHosts = [
  "developer.mozilla.org",
  "mozilla.org",
  "mdn.mozilla.net",
];

const mdnHostPattern =
  /(^|\.)(developer\.mozilla\.org|mozilla\.org|mdn\.mozilla\.net)$/;

export const MDN_PROFILE: SiteProfile = {
  id: "mdn",
  hostPattern: mdnHostPattern,
  hosts: mdnHosts,
  category: "developer",
  diagnosticHints: {
    emptyPageHeuristics: ["mdn", "mozilla", "developer", "documentation"],
    safeProbePaths: ["/"],
  },
};

// --- npm / CDN ---

const npmCdnHosts = [
  "npmjs.com",
  "www.npmjs.com",
  "registry.npmjs.org",
  "unpkg.com",
  "jsdelivr.net",
  "cdn.jsdelivr.net",
];

const npmCdnHostPattern =
  /(^|\.)(npmjs\.com|registry\.npmjs\.org|unpkg\.com|jsdelivr\.net)$/;

export const NPMCDN_PROFILE: SiteProfile = {
  id: "npmcdn",
  hostPattern: npmCdnHostPattern,
  hosts: npmCdnHosts,
  category: "developer",
  resourceHints: {
    apiPathPrefixes: ["/-/v1/"],
  },
  diagnosticHints: {
    emptyPageHeuristics: ["npm", "package", "registry"],
    safeProbePaths: ["/"],
  },
};

// ============ 知识 / 内容 ============

// --- Wikipedia / Wikimedia ---

const wikipediaHosts = [
  "wikipedia.org",
  "www.wikipedia.org",
  "wikimedia.org",
  "upload.wikimedia.org",
];

const wikipediaHostPattern =
  /(^|\.)(wikipedia\.org|wikimedia\.org)$/;

export const WIKIPEDIA_PROFILE: SiteProfile = {
  id: "wikipedia",
  hostPattern: wikipediaHostPattern,
  hosts: wikipediaHosts,
  category: "knowledge",
  headerProfile: {
    acceptLanguage: "en-US",
  },
  scramjetFlags: {
    // Wikipedia 的 ResourceLoader 使用高度混淆的模块系统，
    // 解构重写可能破坏模块加载器，导致 URL 规范化循环或页面重载。
    destructureRewrites: false,
    // Wikipedia 的批量资源加载会产生大量预期内的 caught-error（如模块不存在回退），
    // 关闭错误捕获以减少日志噪声和性能损耗。
    captureErrors: false,
    // 重写产生无效 JS 时跳过注入，避免 ResourceLoader 链式加载异常。
    allowInvalidJs: false,
  },
  diagnosticHints: {
    emptyPageHeuristics: ["wikipedia", "wiki", "article", "encyclopedia"],
    safeProbePaths: ["/"],
  },
};

// ============ AI / 生产力 ============

// --- ChatGPT / OpenAI ---

const openaiHosts = [
  "chatgpt.com",
  "openai.com",
  "oaistatic.com",
  "oaiusercontent.com",
];

const openaiHostPattern =
  /(^|\.)(chatgpt\.com|openai\.com|oaistatic\.com|oaiusercontent\.com)$/;

export const OPENAI_PROFILE: SiteProfile = {
  id: "openai",
  hostPattern: openaiHostPattern,
  hosts: openaiHosts,
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/backend-api/"],
  },
  diagnosticHints: {
    loginPaths: ["/auth/login", "/login"],
    emptyPageHeuristics: ["chatgpt", "openai", "chat", "gpt"],
    manualOnlyPaths: ["/auth/"],
  },
};

// --- Claude / Anthropic ---

const claudeHosts = [
  "claude.ai",
  "anthropic.com",
];

const claudeHostPattern =
  /(^|\.)(claude\.ai|anthropic\.com)$/;

export const CLAUDE_PROFILE: SiteProfile = {
  id: "claude",
  hostPattern: claudeHostPattern,
  hosts: claudeHosts,
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["claude", "anthropic", "chat", "assistant"],
  },
};

// ============ 电商 ============

// --- Amazon ---

const amazonHosts = [
  "amazon.com",
  "www.amazon.com",
  "media-amazon.com",
  "ssl-images-amazon.com",
];

const amazonHostPattern =
  /(^|\.)(amazon\.com|media-amazon\.com|ssl-images-amazon\.com)$/;

export const AMAZON_PROFILE: SiteProfile = {
  id: "amazon",
  hostPattern: amazonHostPattern,
  hosts: amazonHosts,
  category: "commerce",
  diagnosticHints: {
    loginPaths: ["/ap/signin", "/ap/register"],
    emptyPageHeuristics: ["amazon", "shopping", "cart", "prime"],
    manualOnlyPaths: ["/ap/"],
  },
};

// --- eBay ---

const ebayHosts = [
  "ebay.com",
  "www.ebay.com",
  "ebayimg.com",
];

const ebayHostPattern =
  /(^|\.)(ebay\.com|ebayimg\.com)$/;

export const EBAY_PROFILE: SiteProfile = {
  id: "ebay",
  hostPattern: ebayHostPattern,
  hosts: ebayHosts,
  category: "commerce",
  diagnosticHints: {
    loginPaths: ["/signin"],
    emptyPageHeuristics: ["ebay", "shop", "listing", "seller"],
  },
};

// ============ 流媒体（补充） ============

const netflixHosts = [
  "netflix.com", "www.netflix.com", "nflxvideo.net", "nflximg.net", "nflxext.com",
  "nflxso.net", "nflxcookienet.com", "netflix.net", "cdn.netflix.com",
];
const netflixHostPattern = /(^|\.)(netflix\.com|nflxvideo\.net|nflximg\.net|nflxext\.com|nflxso\.net)$/;

export const NETFLIX_PROFILE: SiteProfile = {
  id: "netflix",
  hostPattern: netflixHostPattern,
  hosts: netflixHosts,
  category: "video",
  resourceHints: {
    mediaExtensions: ["mpd", "m4s", "ts", "mp4"],
    apiPathPrefixes: ["/api/", "/path/"],
  },
  diagnosticHints: {
    mediaDomains: ["nflxvideo.net", "nflximg.net", "cdn.netflix.com"],
    loginPaths: ["/login", "/SignUp"],
    emptyPageHeuristics: ["netflix", "browse", "title"],
  },
};

// ============ 音乐流媒体 ============

const spotifyHosts = [
  "spotify.com", "www.spotify.com", "open.spotify.com", "accounts.spotify.com",
  "scdn.co", "i.scdn.co", "spotifycdn.com", "p.scdn.co",
];
const spotifyHostPattern = /(^|\.)(spotify\.com|scdn\.co|spotifycdn\.com)$/;

export const SPOTIFY_PROFILE: SiteProfile = {
  id: "spotify",
  hostPattern: spotifyHostPattern,
  hosts: spotifyHosts,
  category: "video",
  resourceHints: {
    mediaExtensions: ["mp4", "m4s", "webm"],
    apiPathPrefixes: ["/api/", "/v1/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/signup"],
    emptyPageHeuristics: ["spotify", "music", "playlist", "podcast"],
  },
};

// ============ 出版 / 博客 ============

const mediumHosts = ["medium.com", "www.medium.com", "cdmedium.com", "miro.medium.com"];
const mediumHostPattern = /(^|\.)(medium\.com|miro\.medium\.com|cdmedium\.com)$/;

export const MEDIUM_PROFILE: SiteProfile = {
  id: "medium",
  hostPattern: mediumHostPattern,
  hosts: mediumHosts,
  category: "knowledge",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/_/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/sign-in", "/sign-up"],
    emptyPageHeuristics: ["medium", "story", "article", "member-only"],
  },
};

// ============ 电商（补充） ============

const walmartHosts = ["walmart.com", "www.walmart.com", "walmartimages.com", "i5.walmartimages.com"];
const walmartHostPattern = /(^|\.)(walmart\.com|walmartimages\.com)$/;

export const WALMART_PROFILE: SiteProfile = {
  id: "walmart",
  hostPattern: walmartHostPattern,
  hosts: walmartHosts,
  category: "commerce",
  diagnosticHints: {
    loginPaths: ["/account/login", "/signin"],
    emptyPageHeuristics: ["walmart", "shop", "product", "cart"],
  },
};

const etsyHosts = ["etsy.com", "www.etsy.com", "etsystatic.com"];
const etsyHostPattern = /(^|\.)(etsy\.com|etsystatic\.com)$/;

export const ETSY_PROFILE: SiteProfile = {
  id: "etsy",
  hostPattern: etsyHostPattern,
  hosts: etsyHosts,
  category: "commerce",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/v3/"],
  },
  diagnosticHints: {
    loginPaths: ["/signin", "/register"],
    emptyPageHeuristics: ["etsy", "shop", "listing", "handmade"],
  },
};

// ============ 会员制 / 众筹 ============

const patreonHosts = ["patreon.com", "www.patreon.com", "cdn.patreon.com"];
const patreonHostPattern = /(^|\.)(patreon\.com)$/;

export const PATREON_PROFILE: SiteProfile = {
  id: "patreon",
  hostPattern: patreonHostPattern,
  hosts: patreonHosts,
  category: "social",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/graphql"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/signup"],
    emptyPageHeuristics: ["patreon", "membership", "creator", "patron"],
  },
};

// ============ 问答平台 ============

const quoraHosts = ["quora.com", "www.quora.com", "qph.fs.quoracdn.net", "qph.cf2.quoracdn.net"];
const quoraHostPattern = /(^|\.)(quora\.com|quoracdn\.net)$/;

export const QUORA_PROFILE: SiteProfile = {
  id: "quora",
  hostPattern: quoraHostPattern,
  hosts: quoraHosts,
  category: "knowledge",
  diagnosticHints: {
    loginPaths: ["/login", "/signup"],
    emptyPageHeuristics: ["quora", "question", "answer", "what are"],
  },
};

// ============ 效率工具 ============

const notionHosts = ["notion.so", "www.notion.so", "notion-static.com"];
const notionHostPattern = /(^|\.)(notion\.so|notion-static\.com)$/;

export const NOTION_PROFILE: SiteProfile = {
  id: "notion",
  hostPattern: notionHostPattern,
  hosts: notionHosts,
  category: "developer",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/v3/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["notion", "workspace", "page", "document"],
  },
};

// ============ Profile 注册表 ============

/** 所有已注册的站点 profile（按分类优先级排序） */
export const SITE_PROFILES: SiteProfile[] = [
  // video
  YOUTUBE_PROFILE,
  TWITCH_PROFILE,
  VIMEO_PROFILE,
  TIKTOK_PROFILE,
  NETFLIX_PROFILE,
  // audio
  SPOTIFY_PROFILE,
  // social
  X_PROFILE,
  REDDIT_PROFILE,
  INSTAGRAM_PROFILE,
  FACEBOOK_PROFILE,
  PATREON_PROFILE,
  // archive
  AO3_PROFILE,
  // search
  GOOGLE_PROFILE,
  BING_PROFILE,
  DUCKDUCKGO_PROFILE,
  // developer
  GITHUB_PROFILE,
  STACKOVERFLOW_PROFILE,
  MDN_PROFILE,
  NPMCDN_PROFILE,
  NOTION_PROFILE,
  // knowledge
  WIKIPEDIA_PROFILE,
  MEDIUM_PROFILE,
  QUORA_PROFILE,
  // ai
  OPENAI_PROFILE,
  CLAUDE_PROFILE,
  // commerce
  AMAZON_PROFILE,
  EBAY_PROFILE,
  WALMART_PROFILE,
  ETSY_PROFILE,
  // top 400
  ...TOP400_SITE_PROFILES,
  // 扩展 profiles（来自 siteProfilesData.ts）
  ...EXTENDED_SITE_PROFILES,
  // 批量 profiles（来自 siteProfilesBulk.ts）— 覆盖 2000+ 全球网站
  ...BULK_SITE_PROFILES,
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
