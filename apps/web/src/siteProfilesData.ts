/**
 * siteProfilesData — 扩展站点 profile 数据集。
 *
 * 从 siteProfiles.ts 分离，避免单文件超过 1000 行。
 * 覆盖 Google 全家桶、Microsoft 365 系列、社交媒体、流媒体、
 * 电商、新闻、开发者工具、AI、生产力、云存储、金融、游戏、
 * 音乐、知识、Apple 服务及国内外大型平台。
 *
 * 每个 profile 遵循 SiteProfile 接口，由 siteProfiles.ts 中的
 * SITE_PROFILES 注册表统一导入。
 */
import type { SiteProfile } from "./siteProfileTypes";

// ====================================================================
// Google 全家桶（搜索主 profile 已在 siteProfiles.ts 中定义）
// ====================================================================

// --- Gmail ---
export const GMAIL_PROFILE: SiteProfile = {
  id: "gmail",
  hostPattern: /(^|\.)mail\.google\.com$/,
  hosts: ["mail.google.com"],
  category: "email",
  resourceHints: {
    apiPathPrefixes: ["/mail/", "/sync/", "/chat/"],
  },
  diagnosticHints: {
    loginPaths: ["/mail/"],
    emptyPageHeuristics: ["gmail", "inbox", "mail"],
    manualOnlyPaths: ["/mail/"],
  },
};

// --- Google Drive / Docs / Sheets / Slides ---
export const GOOGLE_DRIVE_PROFILE: SiteProfile = {
  id: "google-drive",
  hostPattern: /(^|\.)(drive|docs|sheets|slides)\.google\.com$/,
  hosts: [
    "drive.google.com",
    "docs.google.com",
    "sheets.google.com",
    "slides.google.com",
  ],
  category: "productivity",
  resourceHints: {
    apiPathPrefixes: ["/drive/", "/document/", "/spreadsheets/", "/presentation/"],
  },
  diagnosticHints: {
    loginPaths: ["/drive/"],
    emptyPageHeuristics: ["drive", "docs", "sheets", "slides", "google"],
  },
};

// --- Google Maps ---
export const GOOGLE_MAPS_PROFILE: SiteProfile = {
  id: "google-maps",
  hostPattern: /(^|\.)maps\.google\.com$/,
  hosts: ["maps.google.com"],
  category: "maps",
  resourceHints: {
    apiPathPrefixes: ["/maps/", "/maps-api-v3/"],
  },
  diagnosticHints: {
    loginPaths: ["/maps/"],
    emptyPageHeuristics: ["maps", "google", "directions"],
  },
};

// --- Google Photos ---
export const GOOGLE_PHOTOS_PROFILE: SiteProfile = {
  id: "google-photos",
  hostPattern: /(^|\.)photos\.google\.com$/,
  hosts: ["photos.google.com"],
  category: "storage",
  resourceHints: {
    apiPathPrefixes: ["/photos/"],
    mediaExtensions: ["jpg", "jpeg", "png", "webp", "mp4", "mov"],
  },
  diagnosticHints: {
    loginPaths: ["/photos/"],
    emptyPageHeuristics: ["photos", "google", "albums"],
  },
};

// --- Google Calendar ---
export const GOOGLE_CALENDAR_PROFILE: SiteProfile = {
  id: "google-calendar",
  hostPattern: /(^|\.)calendar\.google\.com$/,
  hosts: ["calendar.google.com"],
  category: "productivity",
  resourceHints: {
    apiPathPrefixes: ["/calendar/"],
  },
  diagnosticHints: {
    loginPaths: ["/calendar/"],
    emptyPageHeuristics: ["calendar", "google", "event"],
  },
};

// --- Google Meet ---
export const GOOGLE_MEET_PROFILE: SiteProfile = {
  id: "google-meet",
  hostPattern: /(^|\.)meet\.google\.com$/,
  hosts: ["meet.google.com"],
  category: "video",
  resourceHints: {
    apiPathPrefixes: ["/meet/"],
  },
  diagnosticHints: {
    loginPaths: ["/meet/"],
    emptyPageHeuristics: ["meet", "google", "meeting"],
  },
};

// --- Google Translate ---
export const GOOGLE_TRANSLATE_PROFILE: SiteProfile = {
  id: "google-translate",
  hostPattern: /(^|\.)translate\.google\.com$/,
  hosts: ["translate.google.com"],
  category: "knowledge",
  resourceHints: {
    apiPathPrefixes: ["/translate/"],
  },
  diagnosticHints: {
    emptyPageHeuristics: ["translate", "google", "translation"],
    safeProbePaths: ["/"],
  },
};

// --- Google News ---
export const GOOGLE_NEWS_PROFILE: SiteProfile = {
  id: "google-news",
  hostPattern: /(^|\.)news\.google\.com$/,
  hosts: ["news.google.com"],
  category: "news",
  resourceHints: {
    apiPathPrefixes: ["/news/"],
  },
  diagnosticHints: {
    emptyPageHeuristics: ["news", "google", "headlines"],
    safeProbePaths: ["/"],
  },
};

// --- Google Scholar ---
export const GOOGLE_SCHOLAR_PROFILE: SiteProfile = {
  id: "google-scholar",
  hostPattern: /(^|\.)scholar\.google\.com$/,
  hosts: ["scholar.google.com"],
  category: "knowledge",
  diagnosticHints: {
    emptyPageHeuristics: ["scholar", "articles", "citations"],
    safeProbePaths: ["/"],
  },
};

// --- Google Books ---
export const GOOGLE_BOOKS_PROFILE: SiteProfile = {
  id: "google-books",
  hostPattern: /(^|\.)books\.google\.com$/,
  hosts: ["books.google.com"],
  category: "knowledge",
  diagnosticHints: {
    emptyPageHeuristics: ["books", "google", "preview"],
    safeProbePaths: ["/"],
  },
};

// --- Google Earth ---
export const GOOGLE_EARTH_PROFILE: SiteProfile = {
  id: "google-earth",
  hostPattern: /(^|\.)earth\.google\.com$/,
  hosts: ["earth.google.com"],
  category: "maps",
  diagnosticHints: {
    emptyPageHeuristics: ["earth", "google", "globe"],
  },
};

// ====================================================================
// Microsoft 365 系列
// ====================================================================

// --- Outlook / Hotmail ---
export const OUTLOOK_PROFILE: SiteProfile = {
  id: "outlook",
  hostPattern: /(^|\.)(outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|hotmail\.com)$/,
  hosts: [
    "outlook.live.com",
    "outlook.office.com",
    "outlook.office365.com",
    "hotmail.com",
  ],
  category: "email",
  resourceHints: {
    apiPathPrefixes: ["/mail/", "/owa/", "/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/owa/"],
    emptyPageHeuristics: ["outlook", "mail", "inbox", "microsoft"],
    manualOnlyPaths: ["/mail/", "/owa/"],
  },
};

// --- OneDrive ---
export const ONEDRIVE_PROFILE: SiteProfile = {
  id: "onedrive",
  hostPattern: /(^|\.)(onedrive\.live\.com|onedrive\.com)$/,
  hosts: ["onedrive.live.com", "onedrive.com"],
  category: "storage",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "gif", "mp4", "mov", "pdf"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["onedrive", "files", "storage", "microsoft"],
  },
};

// --- Microsoft 365 / Office.com ---
export const OFFICE365_PROFILE: SiteProfile = {
  id: "office365",
  hostPattern: /(^|\.)office\.com$/,
  hosts: ["office.com", "www.office.com"],
  category: "productivity",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/launch/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["office", "microsoft", "word", "excel", "powerpoint"],
  },
};

// --- Microsoft Teams ---
export const MICROSOFT_TEAMS_PROFILE: SiteProfile = {
  id: "microsoft-teams",
  hostPattern: /(^|\.)(teams\.microsoft\.com|teams\.live\.com)$/,
  hosts: ["teams.microsoft.com", "teams.live.com"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/v1/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["teams", "microsoft", "chat", "meeting"],
  },
};

// --- SharePoint ---
export const SHAREPOINT_PROFILE: SiteProfile = {
  id: "sharepoint",
  hostPattern: /(^|\.)sharepoint\.com$/,
  hosts: ["sharepoint.com"],
  category: "productivity",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/_api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/_layouts/15/"],
    emptyPageHeuristics: ["sharepoint", "microsoft", "documents"],
  },
};

// --- MSN ---
export const MSN_PROFILE: SiteProfile = {
  id: "msn",
  hostPattern: /(^|\.)msn\.com$/,
  hosts: ["msn.com", "www.msn.com"],
  category: "news",
  diagnosticHints: {
    emptyPageHeuristics: ["msn", "news", "microsoft"],
    safeProbePaths: ["/"],
  },
};

// --- Xbox / Microsoft Store ---
export const XBOX_PROFILE: SiteProfile = {
  id: "xbox",
  hostPattern: /(^|\.)(xbox\.com|microsoft\.com)$/,
  hosts: ["xbox.com", "microsoft.com", "www.microsoft.com"],
  category: "gaming",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/signin"],
    emptyPageHeuristics: ["xbox", "microsoft", "game", "store"],
    safeProbePaths: ["/"],
  },
};

// ====================================================================
// 社交媒体（Facebook/Instagram/Reddit/X 已在 siteProfiles.ts 中）
// ====================================================================

// --- LinkedIn ---
export const LINKEDIN_PROFILE: SiteProfile = {
  id: "linkedin",
  hostPattern: /(^|\.)(linkedin\.com|lnkd\.in)$/,
  hosts: ["linkedin.com", "lnkd.in"],
  category: "social",
  resourceHints: {
    apiPathPrefixes: ["/voyager/api/", "/api/"],
    mediaExtensions: ["mp4"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/signup"],
    emptyPageHeuristics: ["linkedin", "profile", "network", "jobs"],
  },
};

// --- Pinterest ---
export const PINTEREST_PROFILE: SiteProfile = {
  id: "pinterest",
  hostPattern: /(^|\.)(pinterest\.com|pinimg\.com)$/,
  hosts: ["pinterest.com", "pinimg.com"],
  category: "social",
  resourceHints: {
    apiPathPrefixes: ["/resource/", "/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "webp", "gif"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["pinterest", "pin", "ideas", "home"],
    safeProbePaths: ["/"],
  },
};

// --- Tumblr ---
export const TUMBLR_PROFILE: SiteProfile = {
  id: "tumblr",
  hostPattern: /(^|\.)(tumblr\.com|media\.tumblr\.com)$/,
  hosts: ["tumblr.com", "media.tumblr.com"],
  category: "social",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "gif", "mp4"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["tumblr", "dashboard", "blog", "post"],
  },
};

// --- Discord ---
export const DISCORD_PROFILE: SiteProfile = {
  id: "discord",
  hostPattern: /(^|\.)(discord\.com|discordapp\.com|discord\.gg|discord\.media)$/,
  hosts: ["discord.com", "discordapp.com", "discord.gg", "discord.media"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/register"],
    emptyPageHeuristics: ["discord", "chat", "server", "channel"],
  },
};

// --- Telegram Web ---
export const TELEGRAM_PROFILE: SiteProfile = {
  id: "telegram",
  hostPattern: /(^|\.)(web\.telegram\.org|t\.me)$/,
  hosts: ["web.telegram.org", "t.me"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/apiws/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["telegram", "chat", "messages"],
  },
};

// --- WhatsApp Web ---
export const WHATSAPP_PROFILE: SiteProfile = {
  id: "whatsapp",
  hostPattern: /(^|\.)web\.whatsapp\.com$/,
  hosts: ["web.whatsapp.com"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "webp", "mp4", "opus"],
  },
  diagnosticHints: {
    loginPaths: ["/"],
    emptyPageHeuristics: ["whatsapp", "chat", "messages"],
  },
};

// --- Threads ---
export const THREADS_PROFILE: SiteProfile = {
  id: "threads",
  hostPattern: /(^|\.)threads\.net$/,
  hosts: ["threads.net", "www.threads.net"],
  category: "social",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "webp", "mp4"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["threads", "post", "reply"],
  },
};

// --- Bluesky ---
export const BLUESKY_PROFILE: SiteProfile = {
  id: "bluesky",
  hostPattern: /(^|\.)(bsky\.app|bsky\.social)$/,
  hosts: ["bsky.app", "bsky.social"],
  category: "social",
  resourceHints: {
    apiPathPrefixes: ["/xrpc/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["bluesky", "skyline", "post", "feed"],
  },
};

// --- Snapchat Web ---
export const SNAPCHAT_PROFILE: SiteProfile = {
  id: "snapchat",
  hostPattern: /(^|\.)(web\.snapchat\.com|snapchat\.com)$/,
  hosts: ["web.snapchat.com", "snapchat.com"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["snapchat", "snap", "chat", "lens"],
  },
};

// ====================================================================
// 视频 / 流媒体
// ====================================================================

// --- Netflix ---
export const NETFLIX_PROFILE: SiteProfile = {
  id: "netflix",
  hostPattern: /(^|\.)(netflix\.com|nflxvideo\.net|nflxext\.com)$/,
  hosts: ["netflix.com", "nflxvideo.net", "nflxext.com"],
  category: "video",
  resourceHints: {
    mediaExtensions: ["mpd", "m4s", "mp4", "webm"],
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    mediaDomains: ["nflxvideo.net", "nflxext.com"],
    loginPaths: ["/login"],
    emptyPageHeuristics: ["netflix", "watch", "browse"],
    manualOnlyPaths: ["/login", "/browse"],
  },
};

// --- Disney+ / Hulu ---
export const DISNEYPLUS_PROFILE: SiteProfile = {
  id: "disneyplus",
  hostPattern: /(^|\.)(disneyplus\.com|hulu\.com)$/,
  hosts: ["disneyplus.com", "hulu.com"],
  category: "video",
  resourceHints: {
    mediaExtensions: ["mpd", "m4s", "mp4", "m3u8", "ts"],
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["disney", "hulu", "watch", "browse"],
    manualOnlyPaths: ["/login"],
  },
};

// --- Max (HBO Max) ---
export const MAX_PROFILE: SiteProfile = {
  id: "max",
  hostPattern: /(^|\.)(max\.com|hbomax\.com)$/,
  hosts: ["max.com", "hbomax.com"],
  category: "video",
  resourceHints: {
    mediaExtensions: ["mpd", "m4s", "mp4", "m3u8", "ts"],
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/sign-in"],
    emptyPageHeuristics: ["max", "hbo", "watch", "browse"],
  },
};

// --- Dailymotion ---
export const DAILYMOTION_PROFILE: SiteProfile = {
  id: "dailymotion",
  hostPattern: /(^|\.)(dailymotion\.com|dmcdn\.net)$/,
  hosts: ["dailymotion.com", "dmcdn.net"],
  category: "video",
  resourceHints: {
    mediaExtensions: ["mp4", "webm", "m3u8", "ts"],
    apiPathPrefixes: ["/api/", "/player/"],
  },
  diagnosticHints: {
    mediaDomains: ["dmcdn.net"],
    loginPaths: ["/login"],
    emptyPageHeuristics: ["dailymotion", "video", "watch"],
  },
};

// --- Bilibili ---
export const BILIBILI_PROFILE: SiteProfile = {
  id: "bilibili",
  hostPattern: /(^|\.)(bilibili\.com|biliapi\.net|biliapi\.com|hdslb\.com)$/,
  hosts: ["bilibili.com", "biliapi.net", "biliapi.com", "hdslb.com"],
  category: "video",
  resourceHints: {
    mediaExtensions: ["mp4", "flv", "m4s", "mpd", "m3u8", "ts"],
    apiPathPrefixes: ["/x/", "/api/"],
  },
  diagnosticHints: {
    mediaDomains: ["hdslb.com", "biliapi.net"],
    loginPaths: ["/login"],
    emptyPageHeuristics: ["bilibili", "video", "bangumi", "动画"],
  },
};

// --- NicoNico ---
export const NICONICO_PROFILE: SiteProfile = {
  id: "niconico",
  hostPattern: /(^|\.)(nicovideo\.jp|nimg\.jp|dmc\.nico)$/,
  hosts: ["nicovideo.jp", "www.nicovideo.jp", "nimg.jp", "dmc.nico"],
  category: "video",
  resourceHints: {
    mediaExtensions: ["mp4", "flv", "swf"],
    apiPathPrefixes: ["/api/", "/watch/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["niconico", "nicovideo", "video", "動画"],
  },
};

// ====================================================================
// 电商
// ====================================================================

// --- Walmart ---
export const WALMART_PROFILE: SiteProfile = {
  id: "walmart",
  hostPattern: /(^|\.)walmart\.com$/,
  hosts: ["walmart.com", "www.walmart.com"],
  category: "commerce",
  diagnosticHints: {
    loginPaths: ["/account/login"],
    emptyPageHeuristics: ["walmart", "shop", "cart", "save"],
  },
};

// --- Etsy ---
export const ETSY_PROFILE: SiteProfile = {
  id: "etsy",
  hostPattern: /(^|\.)(etsy\.com|etsystatic\.com)$/,
  hosts: ["etsy.com", "etsystatic.com"],
  category: "commerce",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/signin"],
    emptyPageHeuristics: ["etsy", "shop", "handmade", "vintage"],
    safeProbePaths: ["/"],
  },
};

// --- AliExpress ---
export const ALIEXPRESS_PROFILE: SiteProfile = {
  id: "aliexpress",
  hostPattern: /(^|\.)(aliexpress\.com|alicdn\.com)$/,
  hosts: ["aliexpress.com", "alicdn.com"],
  category: "commerce",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "webp"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["aliexpress", "shop", "product", "price"],
  },
};

// --- Shopify ---
export const SHOPIFY_PROFILE: SiteProfile = {
  id: "shopify",
  hostPattern: /(^|\.)(shopify\.com|myshopify\.com)$/,
  hosts: ["shopify.com", "myshopify.com"],
  category: "commerce",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login", "/account/login"],
    emptyPageHeuristics: ["shopify", "store", "cart", "checkout"],
  },
};

// --- Target ---
export const TARGET_PROFILE: SiteProfile = {
  id: "target",
  hostPattern: /(^|\.)target\.com$/,
  hosts: ["target.com", "www.target.com"],
  category: "commerce",
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["target", "shop", "cart", "deals"],
    safeProbePaths: ["/"],
  },
};

// ====================================================================
// 新闻 / 媒体
// ====================================================================

// --- BBC ---
export const BBC_PROFILE: SiteProfile = {
  id: "bbc",
  hostPattern: /(^|\.)(bbc\.com|bbc\.co\.uk|bbci\.co\.uk)$/,
  hosts: ["bbc.com", "bbc.co.uk", "bbci.co.uk"],
  category: "news",
  diagnosticHints: {
    loginPaths: ["/signin"],
    emptyPageHeuristics: ["bbc", "news", "sport", "weather"],
    safeProbePaths: ["/"],
  },
};

// --- CNN ---
export const CNN_PROFILE: SiteProfile = {
  id: "cnn",
  hostPattern: /(^|\.)(cnn\.com|turner\.com)$/,
  hosts: ["cnn.com", "turner.com"],
  category: "news",
  diagnosticHints: {
    emptyPageHeuristics: ["cnn", "news", "world", "politics"],
    safeProbePaths: ["/"],
  },
};

// --- New York Times ---
export const NYTIMES_PROFILE: SiteProfile = {
  id: "nytimes",
  hostPattern: /(^|\.)nytimes\.com$/,
  hosts: ["nytimes.com", "www.nytimes.com"],
  category: "news",
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["new york times", "nytimes", "news", "opinion"],
    safeProbePaths: ["/"],
  },
};

// --- The Guardian ---
export const GUARDIAN_PROFILE: SiteProfile = {
  id: "guardian",
  hostPattern: /(^|\.)(theguardian\.com|guim\.co\.uk)$/,
  hosts: ["theguardian.com", "guim.co.uk"],
  category: "news",
  diagnosticHints: {
    emptyPageHeuristics: ["guardian", "news", "opinion", "sport"],
    safeProbePaths: ["/"],
  },
};

// --- Reuters ---
export const REUTERS_PROFILE: SiteProfile = {
  id: "reuters",
  hostPattern: /(^|\.)reuters\.com$/,
  hosts: ["reuters.com", "www.reuters.com"],
  category: "news",
  diagnosticHints: {
    emptyPageHeuristics: ["reuters", "news", "world", "business"],
    safeProbePaths: ["/"],
  },
};

// --- Bloomberg ---
export const BLOOMBERG_PROFILE: SiteProfile = {
  id: "bloomberg",
  hostPattern: /(^|\.)bloomberg\.com$/,
  hosts: ["bloomberg.com", "www.bloomberg.com"],
  category: "news",
  diagnosticHints: {
    loginPaths: ["/account/login"],
    emptyPageHeuristics: ["bloomberg", "markets", "business", "finance"],
    safeProbePaths: ["/"],
  },
};

// --- Washington Post ---
export const WASHINGTONPOST_PROFILE: SiteProfile = {
  id: "washingtonpost",
  hostPattern: /(^|\.)washingtonpost\.com$/,
  hosts: ["washingtonpost.com", "www.washingtonpost.com"],
  category: "news",
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["washington post", "news", "politics", "opinions"],
    safeProbePaths: ["/"],
  },
};

// --- NPR ---
export const NPR_PROFILE: SiteProfile = {
  id: "npr",
  hostPattern: /(^|\.)npr\.org$/,
  hosts: ["npr.org", "www.npr.org"],
  category: "news",
  diagnosticHints: {
    emptyPageHeuristics: ["npr", "news", "podcasts", "music"],
    safeProbePaths: ["/"],
  },
};

// --- Associated Press ---
export const APNEWS_PROFILE: SiteProfile = {
  id: "apnews",
  hostPattern: /(^|\.)apnews\.com$/,
  hosts: ["apnews.com"],
  category: "news",
  diagnosticHints: {
    emptyPageHeuristics: ["ap news", "associated press", "breaking"],
    safeProbePaths: ["/"],
  },
};

// ====================================================================
// 开发者 / 技术
// ====================================================================

// --- GitLab ---
export const GITLAB_PROFILE: SiteProfile = {
  id: "gitlab",
  hostPattern: /(^|\.)gitlab\.com$/,
  hosts: ["gitlab.com"],
  category: "developer",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/users/sign_in"],
    emptyPageHeuristics: ["gitlab", "repository", "project", "merge"],
    safeProbePaths: ["/"],
  },
};

// --- PyPI ---
export const PYPI_PROFILE: SiteProfile = {
  id: "pypi",
  hostPattern: /(^|\.)(pypi\.org|pythonhosted\.org)$/,
  hosts: ["pypi.org", "pythonhosted.org"],
  category: "developer",
  diagnosticHints: {
    emptyPageHeuristics: ["pypi", "python", "package", "pip"],
    safeProbePaths: ["/"],
  },
};

// --- Docker Hub ---
export const DOCKERHUB_PROFILE: SiteProfile = {
  id: "dockerhub",
  hostPattern: /(^|\.)hub\.docker\.com$/,
  hosts: ["hub.docker.com"],
  category: "developer",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/v2/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["docker", "hub", "container", "image"],
  },
};

// --- Hugging Face ---
export const HUGGINGFACE_PROFILE: SiteProfile = {
  id: "huggingface",
  hostPattern: /(^|\.)huggingface\.co$/,
  hosts: ["huggingface.co"],
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["hugging face", "model", "dataset", "space"],
    safeProbePaths: ["/"],
  },
};

// --- Medium ---
export const MEDIUM_PROFILE: SiteProfile = {
  id: "medium",
  hostPattern: /(^|\.)(medium\.com|miro\.medium\.com)$/,
  hosts: ["medium.com", "miro.medium.com"],
  category: "publishing",
  resourceHints: {
    apiPathPrefixes: ["/_/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/m/signin"],
    emptyPageHeuristics: ["medium", "story", "article", "read"],
    safeProbePaths: ["/"],
  },
};

// --- Internet Archive ---
export const ARCHIVE_PROFILE: SiteProfile = {
  id: "archive",
  hostPattern: /(^|\.)(archive\.org|web\.archive\.org)$/,
  hosts: ["archive.org", "web.archive.org"],
  category: "archive",
  diagnosticHints: {
    loginPaths: ["/account/login"],
    emptyPageHeuristics: ["internet archive", "wayback", "web"],
    safeProbePaths: ["/"],
  },
};

// ====================================================================
// AI / 对话
// ====================================================================

// --- Google Gemini ---
export const GEMINI_PROFILE: SiteProfile = {
  id: "gemini",
  hostPattern: /(^|\.)gemini\.google\.com$/,
  hosts: ["gemini.google.com"],
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["gemini", "google", "bard", "assistant"],
  },
};

// --- Perplexity ---
export const PERPLEXITY_PROFILE: SiteProfile = {
  id: "perplexity",
  hostPattern: /(^|\.)perplexity\.ai$/,
  hosts: ["perplexity.ai", "www.perplexity.ai"],
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["perplexity", "search", "ask", "answer"],
  },
};

// --- DeepSeek ---
export const DEEPSEEK_PROFILE: SiteProfile = {
  id: "deepseek",
  hostPattern: /(^|\.)(chat\.deepseek\.com|deepseek\.com)$/,
  hosts: ["chat.deepseek.com", "deepseek.com"],
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    emptyPageHeuristics: ["deepseek", "chat", "ai", "assistant"],
  },
};

// --- Poe by Quora ---
export const POE_PROFILE: SiteProfile = {
  id: "poe",
  hostPattern: /(^|\.)poe\.com$/,
  hosts: ["poe.com"],
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["poe", "chat", "bot", "quora"],
  },
};

// --- Grok / xAI ---
export const GROK_PROFILE: SiteProfile = {
  id: "grok",
  hostPattern: /(^|\.)(grok\.com|x\.ai)$/,
  hosts: ["grok.com", "x.ai"],
  category: "ai",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["grok", "xai", "chat"],
  },
};

// ====================================================================
// 生产力 / 协作
// ====================================================================

// --- Notion ---
export const NOTION_PROFILE: SiteProfile = {
  id: "notion",
  hostPattern: /(^|\.)(notion\.so|notion\.com)$/,
  hosts: ["notion.so", "notion.com"],
  category: "productivity",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["notion", "page", "database", "workspace"],
  },
};

// --- Figma ---
export const FIGMA_PROFILE: SiteProfile = {
  id: "figma",
  hostPattern: /(^|\.)(figma\.com|figstatic\.com)$/,
  hosts: ["figma.com", "figstatic.com"],
  category: "design",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["figma", "design", "file", "prototype"],
  },
};

// --- Canva ---
export const CANVA_PROFILE: SiteProfile = {
  id: "canva",
  hostPattern: /(^|\.)canva\.com$/,
  hosts: ["canva.com", "www.canva.com"],
  category: "design",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "svg", "mp4", "gif"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["canva", "design", "template", "create"],
  },
};

// --- Slack ---
export const SLACK_PROFILE: SiteProfile = {
  id: "slack",
  hostPattern: /(^|\.)(slack\.com|slack-edge\.com)$/,
  hosts: ["slack.com", "slack-edge.com"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/signin"],
    emptyPageHeuristics: ["slack", "channel", "message", "workspace"],
  },
};

// --- Trello / Atlassian ---
export const ATLASSIAN_PROFILE: SiteProfile = {
  id: "atlassian",
  hostPattern: /(^|\.)(trello\.com|atlassian\.net|atlassian\.com)$/,
  hosts: ["trello.com", "atlassian.net", "atlassian.com"],
  category: "productivity",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/rest/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["trello", "jira", "confluence", "atlassian"],
  },
};

// --- Zoom ---
export const ZOOM_PROFILE: SiteProfile = {
  id: "zoom",
  hostPattern: /(^|\.)zoom\.us$/,
  hosts: ["zoom.us"],
  category: "video",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/signin"],
    emptyPageHeuristics: ["zoom", "meeting", "webinar", "video"],
  },
};

// ====================================================================
// 云存储 / 文件共享
// ====================================================================

// --- Dropbox ---
export const DROPBOX_PROFILE: SiteProfile = {
  id: "dropbox",
  hostPattern: /(^|\.)(dropbox\.com|dropboxstatic\.com|dropboxusercontent\.com)$/,
  hosts: ["dropbox.com", "dropboxstatic.com", "dropboxusercontent.com"],
  category: "storage",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "gif", "mp4", "mov", "pdf", "docx"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["dropbox", "files", "storage", "share"],
  },
};

// --- Box ---
export const BOX_PROFILE: SiteProfile = {
  id: "box",
  hostPattern: /(^|\.)box\.com$/,
  hosts: ["box.com", "app.box.com"],
  category: "storage",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["box", "files", "storage", "folder"],
  },
};

// --- Mega ---
export const MEGA_PROFILE: SiteProfile = {
  id: "mega",
  hostPattern: /(^|\.)(mega\.nz|mega\.io)$/,
  hosts: ["mega.nz", "mega.io"],
  category: "storage",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["mega", "cloud", "storage", "file"],
  },
};

// ====================================================================
// 金融 / 支付
// ====================================================================

// --- Stripe ---
export const STRIPE_PROFILE: SiteProfile = {
  id: "stripe",
  hostPattern: /(^|\.)(stripe\.com|js\.stripe\.com)$/,
  hosts: ["stripe.com", "js.stripe.com"],
  category: "finance",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["stripe", "payment", "dashboard", "billing"],
    manualOnlyPaths: ["/login", "/dashboard"],
  },
};

// --- PayPal ---
export const PAYPAL_PROFILE: SiteProfile = {
  id: "paypal",
  hostPattern: /(^|\.)(paypal\.com|paypalobjects\.com)$/,
  hosts: ["paypal.com", "paypalobjects.com"],
  category: "finance",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/signin"],
    emptyPageHeuristics: ["paypal", "payment", "wallet", "send"],
    manualOnlyPaths: ["/signin", "/checkout"],
  },
};

// --- Coinbase ---
export const COINBASE_PROFILE: SiteProfile = {
  id: "coinbase",
  hostPattern: /(^|\.)coinbase\.com$/,
  hosts: ["coinbase.com"],
  category: "finance",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/signin"],
    emptyPageHeuristics: ["coinbase", "crypto", "trade", "wallet"],
  },
};

// ====================================================================
// 游戏
// ====================================================================

// --- Steam ---
export const STEAM_PROFILE: SiteProfile = {
  id: "steam",
  hostPattern: /(^|\.)(steampowered\.com|steamcommunity\.com|steamstatic\.com)$/,
  hosts: ["steampowered.com", "steamcommunity.com", "steamstatic.com"],
  category: "gaming",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "webp", "mp4", "webm"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["steam", "store", "game", "community"],
    safeProbePaths: ["/"],
  },
};

// --- Roblox ---
export const ROBLOX_PROFILE: SiteProfile = {
  id: "roblox",
  hostPattern: /(^|\.)(roblox\.com|rbxcdn\.com)$/,
  hosts: ["roblox.com", "rbxcdn.com"],
  category: "gaming",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["roblox", "game", "avatar", "experience"],
  },
};

// --- Epic Games ---
export const EPICGAMES_PROFILE: SiteProfile = {
  id: "epicgames",
  hostPattern: /(^|\.)(epicgames\.com|epicgames\.dev|unrealengine\.com)$/,
  hosts: ["epicgames.com", "epicgames.dev", "unrealengine.com"],
  category: "gaming",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["epic", "unreal", "store", "game"],
    safeProbePaths: ["/"],
  },
};

// ====================================================================
// 音乐 / 音频
// ====================================================================

// --- Spotify ---
export const SPOTIFY_PROFILE: SiteProfile = {
  id: "spotify",
  hostPattern: /(^|\.)(spotify\.com|scdn\.co)$/,
  hosts: ["spotify.com", "scdn.co"],
  category: "music",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["mp3", "ogg", "aac", "flac"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["spotify", "music", "playlist", "podcast"],
    manualOnlyPaths: ["/login"],
  },
};

// --- SoundCloud ---
export const SOUNDCLOUD_PROFILE: SiteProfile = {
  id: "soundcloud",
  hostPattern: /(^|\.)(soundcloud\.com|sndcdn\.com)$/,
  hosts: ["soundcloud.com", "sndcdn.com"],
  category: "music",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["mp3", "ogg", "aac", "flac", "wav"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["soundcloud", "track", "music", "play"],
  },
};

// ====================================================================
// 知识 / 参考
// ====================================================================

// --- Fandom / Wikia ---
export const FANDOM_PROFILE: SiteProfile = {
  id: "fandom",
  hostPattern: /(^|\.)(fandom\.com|wikia\.com|wikia\.org)$/,
  hosts: ["fandom.com", "wikia.com", "wikia.org"],
  category: "knowledge",
  diagnosticHints: {
    emptyPageHeuristics: ["fandom", "wiki", "community", "explore"],
    safeProbePaths: ["/"],
  },
};

// --- Quora ---
export const QUORA_PROFILE: SiteProfile = {
  id: "quora",
  hostPattern: /(^|\.)quora\.com$/,
  hosts: ["quora.com", "www.quora.com"],
  category: "knowledge",
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["quora", "question", "answer", "space"],
    safeProbePaths: ["/"],
  },
};

// --- Britannica ---
export const BRITANNICA_PROFILE: SiteProfile = {
  id: "britannica",
  hostPattern: /(^|\.)britannica\.com$/,
  hosts: ["britannica.com", "www.britannica.com"],
  category: "knowledge",
  diagnosticHints: {
    emptyPageHeuristics: ["britannica", "encyclopedia", "article", "topic"],
    safeProbePaths: ["/"],
  },
};

// ====================================================================
// Apple 服务
// ====================================================================

// --- Apple.com ---
export const APPLE_PROFILE: SiteProfile = {
  id: "apple",
  hostPattern: /(^|\.)(apple\.com|cdn-apple\.com|apple-dns\.net)$/,
  hosts: ["apple.com", "cdn-apple.com", "apple-dns.net"],
  category: "commerce",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "webp", "mp4", "mov", "m4v"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["apple", "mac", "iphone", "ipad", "watch"],
    safeProbePaths: ["/"],
  },
};

// --- iCloud ---
export const ICLOUD_PROFILE: SiteProfile = {
  id: "icloud",
  hostPattern: /(^|\.)(icloud\.com|icloud-content\.com)$/,
  hosts: ["icloud.com", "icloud-content.com"],
  category: "storage",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
    mediaExtensions: ["jpg", "jpeg", "png", "heic", "mp4", "mov"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["icloud", "photos", "drive", "notes", "mail"],
    manualOnlyPaths: ["/login"],
  },
};

// ====================================================================
// 国内外大型平台
// ====================================================================

// --- Baidu ---
export const BAIDU_PROFILE: SiteProfile = {
  id: "baidu",
  hostPattern: /(^|\.)(baidu\.com|bdstatic\.com)$/,
  hosts: ["baidu.com", "bdstatic.com"],
  category: "search",
  resourceHints: {
    apiPathPrefixes: ["/sug/", "/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["百度", "baidu", "搜索", "search"],
    safeProbePaths: ["/"],
  },
};

// --- Yandex ---
export const YANDEX_PROFILE: SiteProfile = {
  id: "yandex",
  hostPattern: /(^|\.)(yandex\.com|yandex\.ru|yastatic\.net)$/,
  hosts: ["yandex.com", "yandex.ru", "yastatic.net"],
  category: "search",
  resourceHints: {
    apiPathPrefixes: ["/api/", "/suggest/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["yandex", "яндекс", "search", "поиск"],
    safeProbePaths: ["/"],
  },
};

// --- Naver ---
export const NAVER_PROFILE: SiteProfile = {
  id: "naver",
  hostPattern: /(^|\.)(naver\.com|naver\.net|navercorp\.com)$/,
  hosts: ["naver.com", "naver.net", "navercorp.com"],
  category: "search",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["naver", "네이버", "search", "검색"],
    safeProbePaths: ["/"],
  },
};

// --- Yahoo ---
export const YAHOO_PROFILE: SiteProfile = {
  id: "yahoo",
  hostPattern: /(^|\.)yahoo\.com$/,
  hosts: ["yahoo.com", "www.yahoo.com"],
  category: "search",
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["yahoo", "news", "mail", "search"],
    safeProbePaths: ["/"],
  },
};

// --- Indeed ---
export const INDEED_PROFILE: SiteProfile = {
  id: "indeed",
  hostPattern: /(^|\.)indeed\.com$/,
  hosts: ["indeed.com", "www.indeed.com"],
  category: "jobs",
  diagnosticHints: {
    loginPaths: ["/account/login"],
    emptyPageHeuristics: ["indeed", "job", "career", "salary"],
    safeProbePaths: ["/"],
  },
};

// --- TripAdvisor ---
export const TRIPADVISOR_PROFILE: SiteProfile = {
  id: "tripadvisor",
  hostPattern: /(^|\.)tripadvisor\.com$/,
  hosts: ["tripadvisor.com", "www.tripadvisor.com"],
  category: "travel",
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["tripadvisor", "hotel", "restaurant", "review"],
    safeProbePaths: ["/"],
  },
};

// --- WeChat Web ---
export const WECHAT_PROFILE: SiteProfile = {
  id: "wechat",
  hostPattern: /(^|\.)(web\.wechat\.com|wx\.qq\.com)$/,
  hosts: ["web.wechat.com", "wx.qq.com"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/cgi-bin/"],
  },
  diagnosticHints: {
    loginPaths: ["/"],
    emptyPageHeuristics: ["wechat", "微信", "chat", "messages"],
  },
};

// --- Line ---
export const LINE_PROFILE: SiteProfile = {
  id: "line",
  hostPattern: /(^|\.)(line\.me|line-scdn\.net)$/,
  hosts: ["line.me", "line-scdn.net"],
  category: "messaging",
  resourceHints: {
    apiPathPrefixes: ["/api/"],
  },
  diagnosticHints: {
    loginPaths: ["/login"],
    emptyPageHeuristics: ["line", "chat", "sticker", "talk"],
  },
};

// ====================================================================
// 扩展 registry — 所有扩展 profile 的数组
// ====================================================================

export const EXTENDED_SITE_PROFILES: SiteProfile[] = [
  // Google 全家桶
  GMAIL_PROFILE,
  GOOGLE_DRIVE_PROFILE,
  GOOGLE_MAPS_PROFILE,
  GOOGLE_PHOTOS_PROFILE,
  GOOGLE_CALENDAR_PROFILE,
  GOOGLE_MEET_PROFILE,
  GOOGLE_TRANSLATE_PROFILE,
  GOOGLE_NEWS_PROFILE,
  GOOGLE_SCHOLAR_PROFILE,
  GOOGLE_BOOKS_PROFILE,
  GOOGLE_EARTH_PROFILE,
  // Microsoft 365 系列
  OUTLOOK_PROFILE,
  ONEDRIVE_PROFILE,
  OFFICE365_PROFILE,
  MICROSOFT_TEAMS_PROFILE,
  SHAREPOINT_PROFILE,
  MSN_PROFILE,
  XBOX_PROFILE,
  // 社交媒体
  LINKEDIN_PROFILE,
  PINTEREST_PROFILE,
  TUMBLR_PROFILE,
  DISCORD_PROFILE,
  TELEGRAM_PROFILE,
  WHATSAPP_PROFILE,
  THREADS_PROFILE,
  BLUESKY_PROFILE,
  SNAPCHAT_PROFILE,
  // 视频 / 流媒体
  NETFLIX_PROFILE,
  DISNEYPLUS_PROFILE,
  MAX_PROFILE,
  DAILYMOTION_PROFILE,
  BILIBILI_PROFILE,
  NICONICO_PROFILE,
  // 电商
  WALMART_PROFILE,
  ETSY_PROFILE,
  ALIEXPRESS_PROFILE,
  SHOPIFY_PROFILE,
  TARGET_PROFILE,
  // 新闻 / 媒体
  BBC_PROFILE,
  CNN_PROFILE,
  NYTIMES_PROFILE,
  GUARDIAN_PROFILE,
  REUTERS_PROFILE,
  BLOOMBERG_PROFILE,
  WASHINGTONPOST_PROFILE,
  NPR_PROFILE,
  APNEWS_PROFILE,
  // 开发者 / 技术
  GITLAB_PROFILE,
  PYPI_PROFILE,
  DOCKERHUB_PROFILE,
  HUGGINGFACE_PROFILE,
  MEDIUM_PROFILE,
  ARCHIVE_PROFILE,
  // AI / 对话
  GEMINI_PROFILE,
  PERPLEXITY_PROFILE,
  DEEPSEEK_PROFILE,
  POE_PROFILE,
  GROK_PROFILE,
  // 生产力 / 协作
  NOTION_PROFILE,
  FIGMA_PROFILE,
  CANVA_PROFILE,
  SLACK_PROFILE,
  ATLASSIAN_PROFILE,
  ZOOM_PROFILE,
  // 云存储
  DROPBOX_PROFILE,
  BOX_PROFILE,
  MEGA_PROFILE,
  // 金融
  STRIPE_PROFILE,
  PAYPAL_PROFILE,
  COINBASE_PROFILE,
  // 游戏
  STEAM_PROFILE,
  ROBLOX_PROFILE,
  EPICGAMES_PROFILE,
  // 音乐
  SPOTIFY_PROFILE,
  SOUNDCLOUD_PROFILE,
  // 知识
  FANDOM_PROFILE,
  QUORA_PROFILE,
  BRITANNICA_PROFILE,
  // Apple
  APPLE_PROFILE,
  ICLOUD_PROFILE,
  // 国内外大型平台
  BAIDU_PROFILE,
  YANDEX_PROFILE,
  NAVER_PROFILE,
  YAHOO_PROFILE,
  INDEED_PROFILE,
  TRIPADVISOR_PROFILE,
  WECHAT_PROFILE,
  LINE_PROFILE,
];
