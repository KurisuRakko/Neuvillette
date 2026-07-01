/**
 * siteProfilesTop400 — 主流 Top 400 站点补充配置。
 *
 * 从 siteProfiles.ts 拆分出来以保持单文件 < 1000 行。
 * 包含主流网站（PayPal、Zoom、Canva、WhatsApp、Yahoo、Apple、Adobe、
 * Salesforce、Dropbox、Shopify、WordPress、IMDb 等）的兼容配置。
 */
import type { SiteProfile } from "./siteProfileTypes";

const paypalHosts = ["paypal.com", "www.paypal.com", "paypalobjects.com", "paypal-mktg.com", "paypal.community"];
const paypalHostPattern = /(^|\.)(paypal\.com|paypalobjects\.com)$/;
export const PAYPAL_PROFILE: SiteProfile = {
  id: "paypal", hostPattern: paypalHostPattern, hosts: paypalHosts, category: "finance",
  diagnosticHints: { loginPaths: ["/signin", "/authflow"], emptyPageHeuristics: ["paypal", "wallet", "payment"] },
};

const zoomHosts = ["zoom.us", "www.zoom.us", "zoom.com", "us02web.zoom.us", "us05web.zoom.us", "cdn.zoom.us"];
const zoomHostPattern = /(^|\.)(zoom\.us|zoom\.com)$/;
export const ZOOM_PROFILE: SiteProfile = {
  id: "zoom", hostPattern: zoomHostPattern, hosts: zoomHosts, category: "video",
  resourceHints: { apiPathPrefixes: ["/api/"] },
  diagnosticHints: { loginPaths: ["/signin"], emptyPageHeuristics: ["zoom", "meeting", "video", "conference"] },
};

const canvaHosts = ["canva.com", "www.canva.com", "canva-static.com", "canva.cn"];
const canvaHostPattern = /(^|\.)(canva\.com|canva-static\.com|canva\.cn)$/;
export const CANVA_PROFILE: SiteProfile = {
  id: "canva", hostPattern: canvaHostPattern, hosts: canvaHosts, category: "design",
  runtimeHints: { disableFingerprintGuard: true },
  diagnosticHints: { loginPaths: ["/login", "/signup"], emptyPageHeuristics: ["canva", "design", "template"] },
};

const whatsappHosts = ["whatsapp.com", "www.whatsapp.com", "web.whatsapp.com", "whatsapp.net", "cdn.whatsapp.net"];
const whatsappHostPattern = /(^|\.)(whatsapp\.com|whatsapp\.net)$/;
export const WHATSAPP_PROFILE: SiteProfile = {
  id: "whatsapp", hostPattern: whatsappHostPattern, hosts: whatsappHosts, category: "messaging",
  resourceHints: { apiPathPrefixes: ["/api/"] },
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["whatsapp", "web", "chat"] },
};

const yahooHosts = ["yahoo.com", "www.yahoo.com", "mail.yahoo.com", "finance.yahoo.com", "sports.yahoo.com", "news.yahoo.com", "yahooapis.com", "yimg.com"];
const yahooHostPattern = /(^|\.)(yahoo\.com|yimg\.com|yahooapis\.com)$/;
export const YAHOO_PROFILE: SiteProfile = {
  id: "yahoo", hostPattern: yahooHostPattern, hosts: yahooHosts, category: "news",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["yahoo", "mail", "finance", "news", "sports"] },
};

const appleHosts = ["apple.com", "www.apple.com", "icloud.com", "cdn.apple.com", "apps.apple.com", "developer.apple.com", "support.apple.com", "apple-cloudkit.com"];
const appleHostPattern = /(^|\.)(apple\.com|icloud\.com|apple-cloudkit\.com)$/;
export const APPLE_PROFILE: SiteProfile = {
  id: "apple", hostPattern: appleHostPattern, hosts: appleHosts, category: "knowledge",
  diagnosticHints: { loginPaths: ["/signin", "/account"], emptyPageHeuristics: ["apple", "iphone", "mac", "store"] },
};

const adobeHosts = ["adobe.com", "www.adobe.com", "adobelogin.com", "adobecqms.net", "adobe.io", "adobeidna1.adobe.com", "photoshop.com", "behance.net"];
const adobeHostPattern = /(^|\.)(adobe\.com|adobelogin\.com|behance\.net)$/;
export const ADOBE_PROFILE: SiteProfile = {
  id: "adobe", hostPattern: adobeHostPattern, hosts: adobeHosts, category: "design",
  resourceHints: { apiPathPrefixes: ["/api/", "/v2/"] },
  diagnosticHints: { loginPaths: ["/login", "/auth"], emptyPageHeuristics: ["adobe", "creative", "cloud", "photoshop"] },
};

const salesforceHosts = ["salesforce.com", "www.salesforce.com", "force.com", "cloudforce.com", "salesforceliveagent.com", "marketingcloudapps.com"];
const salesforceHostPattern = /(^|\.)(salesforce\.com|force\.com|salesforceliveagent\.com)$/;
export const SALESFORCE_PROFILE: SiteProfile = {
  id: "salesforce", hostPattern: salesforceHostPattern, hosts: salesforceHosts, category: "productivity",
  resourceHints: { apiPathPrefixes: ["/api/", "/services/"] },
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["salesforce", "cloud", "crm"] },
};

const dropboxHosts = ["dropbox.com", "www.dropbox.com", "dropboxstatic.com", "dropboxusercontent.com", "dl.dropboxusercontent.com"];
const dropboxHostPattern = /(^|\.)(dropbox\.com|dropboxstatic\.com|dropboxusercontent\.com)$/;
export const DROPBOX_PROFILE: SiteProfile = {
  id: "dropbox", hostPattern: dropboxHostPattern, hosts: dropboxHosts, category: "storage",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["dropbox", "cloud", "file", "sync"] },
};

const shopifyHosts = ["shopify.com", "www.shopify.com", "myshopify.com", "shopifycdn.com", "shopifysvc.com"];
const shopifyHostPattern = /(^|\.)(shopify\.com|myshopify\.com|shopifycdn\.com)$/;
export const SHOPIFY_PROFILE: SiteProfile = {
  id: "shopify", hostPattern: shopifyHostPattern, hosts: shopifyHosts, category: "commerce",
  diagnosticHints: { loginPaths: ["/admin", "/login"], emptyPageHeuristics: ["shopify", "store", "cart", "checkout"] },
};

const wordpressHosts = ["wordpress.com", "www.wordpress.com", "wp.com", "wordpress.org", "gravatar.com"];
const wordpressHostPattern = /(^|\.)(wordpress\.com|wordpress\.org|gravatar\.com)$/;
export const WORDPRESS_PROFILE: SiteProfile = {
  id: "wordpress", hostPattern: wordpressHostPattern, hosts: wordpressHosts, category: "publishing",
  diagnosticHints: { loginPaths: ["/login", "/wp-login"], emptyPageHeuristics: ["wordpress", "blog", "post"] },
};

const imdbHosts = ["imdb.com", "www.imdb.com", "m.media-amazon.com"];
const imdbHostPattern = /(^|\.)(imdb\.com)$/;
export const IMDB_PROFILE: SiteProfile = {
  id: "imdb", hostPattern: imdbHostPattern, hosts: imdbHosts, category: "knowledge",
  diagnosticHints: { emptyPageHeuristics: ["imdb", "movie", "tv", "actor", "rating"] },
};

// ============ 新闻 ============
const cnnHosts = ["cnn.com", "www.cnn.com", "cnn.io", "cnn.it"];
const cnnHostPattern = /(^|\.)(cnn\.com)$/;
export const CNN_PROFILE: SiteProfile = {
  id: "cnn", hostPattern: cnnHostPattern, hosts: cnnHosts, category: "news",
  diagnosticHints: { emptyPageHeuristics: ["cnn", "news", "breaking"] },
};

const bbcHosts = ["bbc.com", "www.bbc.com", "bbc.co.uk", "bbci.co.uk", "bbc.in"];
const bbcHostPattern = /(^|\.)(bbc\.com|bbc\.co\.uk|bbci\.co\.uk)$/;
export const BBC_PROFILE: SiteProfile = {
  id: "bbc", hostPattern: bbcHostPattern, hosts: bbcHosts, category: "news",
  diagnosticHints: { emptyPageHeuristics: ["bbc", "news", "sport", "weather"] },
};

const nytHosts = ["nytimes.com", "www.nytimes.com", "nyt.com", "nyti.ms"];
const nytHostPattern = /(^|\.)(nytimes\.com|nyt\.com|nyti\.ms)$/;
export const NYT_PROFILE: SiteProfile = {
  id: "nytimes", hostPattern: nytHostPattern, hosts: nytHosts, category: "news",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["new york times", "nytimes", "news"] },
};

const reutersHosts = ["reuters.com", "www.reuters.com", "reutersmedia.net"];
const reutersHostPattern = /(^|\.)(reuters\.com|reutersmedia\.net)$/;
export const REUTERS_PROFILE: SiteProfile = {
  id: "reuters", hostPattern: reutersHostPattern, hosts: reutersHosts, category: "news",
  diagnosticHints: { emptyPageHeuristics: ["reuters", "news", "world", "business"] },
};

const forbesHosts = ["forbes.com", "www.forbes.com", "forbesimg.com", "forbes.community"];
const forbesHostPattern = /(^|\.)(forbes\.com|forbesimg\.com)$/;
export const FORBES_PROFILE: SiteProfile = {
  id: "forbes", hostPattern: forbesHostPattern, hosts: forbesHosts, category: "news",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["forbes", "business", "investing"] },
};

const bloombergHosts = ["bloomberg.com", "www.bloomberg.com", "bloomberg.net", "bne.ws", "bloombergmedia.com"];
const bloombergHostPattern = /(^|\.)(bloomberg\.com|bloomberg\.net|bne\.ws|bloombergmedia\.com)$/;
export const BLOOMBERG_PROFILE: SiteProfile = {
  id: "bloomberg", hostPattern: bloombergHostPattern, hosts: bloombergHosts, category: "news",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["bloomberg", "markets", "finance"] },
};

// ============ 旅游 ============
const bookingHosts = ["booking.com", "www.booking.com", "bookingstatic.com", "bstatic.com"];
const bookingHostPattern = /(^|\.)(booking\.com|bstatic\.com)$/;
export const BOOKING_PROFILE: SiteProfile = {
  id: "booking", hostPattern: bookingHostPattern, hosts: bookingHosts, category: "travel",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["booking", "hotel", "travel", "reservation"] },
};

const tripadvisorHosts = ["tripadvisor.com", "www.tripadvisor.com", "tripadvisor.co.uk", "tacdn.com", "static-tacdn.com"];
const tripadvisorHostPattern = /(^|\.)(tripadvisor\.com|tacdn\.com)$/;
export const TRIPADVISOR_PROFILE: SiteProfile = {
  id: "tripadvisor", hostPattern: tripadvisorHostPattern, hosts: tripadvisorHosts, category: "travel",
  diagnosticHints: { emptyPageHeuristics: ["tripadvisor", "travel", "hotel", "restaurant", "review"] },
};

// ============ 求职 ============
const indeedHosts = ["indeed.com", "www.indeed.com", "indeedstatic.com"];
const indeedHostPattern = /(^|\.)(indeed\.com|indeedstatic\.com)$/;
export const INDEED_PROFILE: SiteProfile = {
  id: "indeed", hostPattern: indeedHostPattern, hosts: indeedHosts, category: "jobs",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["indeed", "jobs", "career", "hiring"] },
};

const glassdoorHosts = ["glassdoor.com", "www.glassdoor.com", "glassdoor.co.uk", "gddask.com"];
const glassdoorHostPattern = /(^|\.)(glassdoor\.com|gddask\.com)$/;
export const GLASSDOOR_PROFILE: SiteProfile = {
  id: "glassdoor", hostPattern: glassdoorHostPattern, hosts: glassdoorHosts, category: "jobs",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["glassdoor", "salary", "review", "interview"] },
};

// ============ 游戏 ============
const steamHosts = ["steampowered.com", "www.steampowered.com", "steamcommunity.com", "steamstatic.com", "steamcdn-a.akamaihd.net"];
const steamHostPattern = /(^|\.)(steampowered\.com|steamcommunity\.com|steamstatic\.com)$/;
export const STEAM_PROFILE: SiteProfile = {
  id: "steam", hostPattern: steamHostPattern, hosts: steamHosts, category: "gaming",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["steam", "game", "store", "community"] },
};

const epicHosts = ["epicgames.com", "www.epicgames.com", "epicgames.dev", "fortnite.com", "unrealengine.com", "cdn.epicgames.com"];
const epicHostPattern = /(^|\.)(epicgames\.com|fortnite\.com|unrealengine\.com)$/;
export const EPIC_PROFILE: SiteProfile = {
  id: "epicgames", hostPattern: epicHostPattern, hosts: epicHosts, category: "gaming",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["epic games", "fortnite", "unreal"] },
};

const robloxHosts = ["roblox.com", "www.roblox.com", "rbxcdn.com"];
const robloxHostPattern = /(^|\.)(roblox\.com|rbxcdn\.com)$/;
export const ROBLOX_PROFILE: SiteProfile = {
  id: "roblox", hostPattern: robloxHostPattern, hosts: robloxHosts, category: "gaming",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["roblox", "game", "avatar"] },
};

const chessHosts = ["chess.com", "www.chess.com", "chesscdn.com"];
const chessHostPattern = /(^|\.)(chess\.com|chesscdn\.com)$/;
export const CHESS_PROFILE: SiteProfile = {
  id: "chess", hostPattern: chessHostPattern, hosts: chessHosts, category: "gaming",
  resourceHints: { apiPathPrefixes: ["/api/"] },
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["chess", "game", "board"] },
};

// ============ 教育 ============
const duolingoHosts = ["duolingo.com", "www.duolingo.com", "duolingo-static.com"];
const duolingoHostPattern = /(^|\.)(duolingo\.com|duolingo-static\.com)$/;
export const DUOLINGO_PROFILE: SiteProfile = {
  id: "duolingo", hostPattern: duolingoHostPattern, hosts: duolingoHosts, category: "knowledge",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["duolingo", "language", "learn", "lesson"] },
};

const courseraHosts = ["coursera.org", "www.coursera.org", "coursera-static.com"];
const courseraHostPattern = /(^|\.)(coursera\.org)$/;
export const COURSERA_PROFILE: SiteProfile = {
  id: "coursera", hostPattern: courseraHostPattern, hosts: courseraHosts, category: "knowledge",
  resourceHints: { apiPathPrefixes: ["/api/"] },
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["coursera", "course", "learn", "education"] },
};

// ============ 加密货币 ============
const coinbaseHosts = ["coinbase.com", "www.coinbase.com", "coinbase-static.com"];
const coinbaseHostPattern = /(^|\.)(coinbase\.com)$/;
export const COINBASE_PROFILE: SiteProfile = {
  id: "coinbase", hostPattern: coinbaseHostPattern, hosts: coinbaseHosts, category: "finance",
  diagnosticHints: { loginPaths: ["/login", "/signin"], emptyPageHeuristics: ["coinbase", "crypto", "bitcoin", "wallet"] },
};

const binanceHosts = ["binance.com", "www.binance.com", "binance.us", "bnbstatic.com"];
const binanceHostPattern = /(^|\.)(binance\.com|bnbstatic\.com)$/;
export const BINANCE_PROFILE: SiteProfile = {
  id: "binance", hostPattern: binanceHostPattern, hosts: binanceHosts, category: "finance",
  resourceHints: { apiPathPrefixes: ["/api/", "/sapi/"] },
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["binance", "crypto", "trade", "exchange"] },
};

// ============ 天气 ============
const weatherHosts = ["weather.com", "www.weather.com", "weather-channel.com"];
const weatherHostPattern = /(^|\.)(weather\.com|weather-channel\.com)$/;
export const WEATHER_PROFILE: SiteProfile = {
  id: "weather", hostPattern: weatherHostPattern, hosts: weatherHosts, category: "news",
  diagnosticHints: { emptyPageHeuristics: ["weather", "forecast", "temperature", "radar"] },
};

// ============ 房地产 ============
const zillowHosts = ["zillow.com", "www.zillow.com", "zillowstatic.com"];
const zillowHostPattern = /(^|\.)(zillow\.com|zillowstatic\.com)$/;
export const ZILLOW_PROFILE: SiteProfile = {
  id: "zillow", hostPattern: zillowHostPattern, hosts: zillowHosts, category: "maps",
  resourceHints: { apiPathPrefixes: ["/api/"] },
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["zillow", "home", "real estate", "mortgage"] },
};

// ============ 科技 ============
const samsungHosts = ["samsung.com", "www.samsung.com", "samsungcloud.com", "samsungcnt.com"];
const samsungHostPattern = /(^|\.)(samsung\.com|samsungcloud\.com)$/;
export const SAMSUNG_PROFILE: SiteProfile = {
  id: "samsung", hostPattern: samsungHostPattern, hosts: samsungHosts, category: "knowledge",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["samsung", "galaxy", "phone", "tv"] },
};

const linkedinHostPattern = /(^|\.)(linkedin\.com)$/;
const linkedinHosts = ["linkedin.com", "www.linkedin.com", "licdn.com", "linkedin-static.com"];
export const LINKEDIN_PROFILE: SiteProfile = {
  id: "linkedin", hostPattern: linkedinHostPattern, hosts: linkedinHosts, category: "jobs",
  scramjetFlags: { captureErrors: false },
  diagnosticHints: { loginPaths: ["/login", "/signup"], emptyPageHeuristics: ["linkedin", "profile", "job", "network"] },
};

// ============ 电商 LatAm ============
const mercadolibreHosts = ["mercadolibre.com", "www.mercadolibre.com", "mercadolibre.xxx", "mlstatic.com"];
const mercadolibreHostPattern = /(^|\.)(mercadolibre\.com|mlstatic\.com)$/;
export const MERCADOLIBRE_PROFILE: SiteProfile = {
  id: "mercadolibre", hostPattern: mercadolibreHostPattern, hosts: mercadolibreHosts, category: "commerce",
  diagnosticHints: { loginPaths: ["/login"], emptyPageHeuristics: ["mercadolibre", "comprar", "vender", "producto"] },
};

/** Top 400 补充站点 profiles */
export const TOP400_SITE_PROFILES: SiteProfile[] = [
  PAYPAL_PROFILE, ZOOM_PROFILE, CANVA_PROFILE, WHATSAPP_PROFILE,
  YAHOO_PROFILE, APPLE_PROFILE, ADOBE_PROFILE, SALESFORCE_PROFILE,
  DROPBOX_PROFILE, SHOPIFY_PROFILE, WORDPRESS_PROFILE, IMDB_PROFILE,
  // 新闻
  CNN_PROFILE, BBC_PROFILE, NYT_PROFILE, REUTERS_PROFILE,
  FORBES_PROFILE, BLOOMBERG_PROFILE,
  // 旅游
  BOOKING_PROFILE, TRIPADVISOR_PROFILE,
  // 求职
  INDEED_PROFILE, GLASSDOOR_PROFILE, LINKEDIN_PROFILE,
  // 游戏
  STEAM_PROFILE, EPIC_PROFILE, ROBLOX_PROFILE, CHESS_PROFILE,
  // 教育
  DUOLINGO_PROFILE, COURSERA_PROFILE,
  // 加密货币
  COINBASE_PROFILE, BINANCE_PROFILE,
  // 天气 + 房地产 + 科技 + 区域电商
  WEATHER_PROFILE, ZILLOW_PROFILE, SAMSUNG_PROFILE, MERCADOLIBRE_PROFILE,
];
