/**
 * siteProfilesBulk — 批量站点配置文件，覆盖 2000+ 全球网站。
 *
 * 策略：
 *   1. 基础设施/CDN 批量配置 — 单个配置覆盖数百个站点
 *   2. 托管平台批量配置 — WordPress.com, Shopify, Wix 等
 *   3. 区域顶级站点 — 美国、中国、日本、韩国、印度、欧洲、东南亚、拉美
 *   4. 行业垂直领域 — 教育、政府、医疗、旅游、招聘、房产、汽车
 *   5. 大型网站子域 — Google, Microsoft, Amazon 等的完整子域覆盖
 *
 * 每个 profile 遵循 SiteProfile 接口，由 siteProfiles.ts 注册表导入。
 */
import type { SiteProfile } from "./siteProfileTypes";

// ====================================================================
// 工具函数：批量生成 profile
// ====================================================================

function bulkProfile(
  id: string,
  hosts: string[],
  category: SiteProfile["category"],
  opts: {
    mediaDomains?: string[];
    loginPaths?: string[];
    apiPrefixes?: string[];
    safeProbePaths?: string[];
  } = {}
): SiteProfile {
  const escaped = hosts.map((h) => h.replace(/\./g, "\\."));
  return {
    id,
    hostPattern: new RegExp(`(^|\\.)(${escaped.join("|")})$`),
    hosts,
    category,
    resourceHints: opts.apiPrefixes ? { apiPathPrefixes: opts.apiPrefixes } : undefined,
    diagnosticHints: {
      ...(opts.mediaDomains ? { mediaDomains: opts.mediaDomains } : {}),
      ...(opts.loginPaths ? { loginPaths: opts.loginPaths } : {}),
      ...(opts.safeProbePaths ? { safeProbePaths: opts.safeProbePaths } : {}),
    },
  };
}

// ====================================================================
// 第 1 层：CDN / 基础设施批量配置（每个覆盖数百个站点）
// ====================================================================

// --- 通用 CDN 提供商 ---
export const CDN_BULK_PROFILES: SiteProfile[] = [
  // CloudFront 分发（大量站点使用）
  bulkProfile("cdn-cloudfront", ["cloudfront.net"], "cdn"),
  // Fastly 分发
  bulkProfile("cdn-fastly", ["fastly.net", "fastlylb.net", "global.ssl.fastly.net"], "cdn"),
  // Akamai / Akamaihd
  bulkProfile("cdn-akamai", ["akamaihd.net", "akamai.net", "akamaized.net", "edgesuite.net", "edgekey.net"], "cdn"),
  // Cloudflare CDN
  bulkProfile("cdn-cloudflare", ["cdn.cloudflare.net", "cloudflareinsights.com"], "cdn"),
  // KeyCDN
  bulkProfile("cdn-keycdn", ["kxcdn.com", "keycdn.com"], "cdn"),
  // StackPath / MaxCDN
  bulkProfile("cdn-stackpath", ["stackpathcdn.com", "maxcdn.com", "netdna-cdn.com"], "cdn"),
  // BunnyCDN
  bulkProfile("cdn-bunny", ["b-cdn.net", "bunnycdn.ru"], "cdn"),
  // CDN77
  bulkProfile("cdn-cdn77", ["cdn77.org", "cdn77.com"], "cdn"),
  // Gcore
  bulkProfile("cdn-gcore", ["gcorelabs.com", "gcore.com"], "cdn"),
  // CacheFly
  bulkProfile("cdn-cachefly", ["cachefly.net"], "cdn"),
  // EdgeCast / Verizon
  bulkProfile("cdn-edgecast", ["edgecastcdn.net", "edgecast.com", "verizondigitalmedia.com"], "cdn"),
  // Limelight
  bulkProfile("cdn-limelight", ["llnwd.net", "limelight.com", "deliver.limelight.com"], "cdn"),
  // CDN77 / DataCamp
  bulkProfile("cdn-datacamp", ["datacamp.co.uk", "cdn77.com"], "cdn"),
];

// ====================================================================
// 第 2 层：托管平台批量配置
// ====================================================================

export const PLATFORM_BULK_PROFILES: SiteProfile[] = [
  // WordPress.com 托管博客（数百万站点）
  bulkProfile("platform-wordpress-com", ["wordpress.com", "wp.com", "files.wordpress.com"], "publishing",
    { loginPaths: ["/wp-login.php", "/wp-admin"] }),
  // WordPress.org 自托管站点通过通用模式覆盖
  // Wix 托管站点
  bulkProfile("platform-wix", ["wix.com", "wixstatic.com", "wixsite.com", "editorx.com", "parastorage.com"], "publishing"),
  // Squarespace
  bulkProfile("platform-squarespace", ["squarespace.com", "sqspcdn.com", "squarespace-cdn.com"], "publishing"),
  // Weebly
  bulkProfile("platform-weebly", ["weebly.com", "weeblycdn.com"], "publishing"),
  // Ghost
  bulkProfile("platform-ghost", ["ghost.io", "ghost.org"], "publishing"),
  // Substack
  bulkProfile("platform-substack", ["substack.com", "substackcdn.com"], "publishing"),
  // Blogger / Blogspot
  bulkProfile("platform-blogger", ["blogger.com", "blogspot.com", "googleblog.com"], "publishing",
    { loginPaths: ["/login"] }),
  // Typepad
  bulkProfile("platform-typepad", ["typepad.com"], "publishing"),
  // HubSpot CMS
  bulkProfile("platform-hubspot", ["hubspot.com", "hs-sites.com", "hubspot.net", "hsforms.com", "hsleadflows.net"], "productivity",
    { loginPaths: ["/login"] }),
  // Webflow
  bulkProfile("platform-webflow", ["webflow.com", "webflow.io"], "design"),
  // Readymag
  bulkProfile("platform-readymag", ["readymag.com"], "design"),
  // Tilda
  bulkProfile("platform-tilda", ["tilda.ws", "tildacdn.com"], "design"),
  // Strikingly
  bulkProfile("platform-strikingly", ["strikingly.com", "strikinglycdn.com"], "publishing"),
  // Jimdo
  bulkProfile("platform-jimdo", ["jimdo.com", "jimdosite.com", "jimdofree.com"], "publishing"),
  // Drupal
  bulkProfile("platform-drupal", ["drupal.org", "drupalsites.net"], "developer"),
  // Joomla
  bulkProfile("platform-joomla", ["joomla.org", "joomlacontenteditor.net"], "developer"),
  // Moodle (教育平台)
  bulkProfile("platform-moodle", ["moodle.org", "moodle.com", "moodlecloud.com"], "knowledge",
    { loginPaths: ["/login"] }),
  // Shopify 商店（数百万店铺）
  bulkProfile("platform-shopify-stores", ["myshopify.com", "shopifycdn.com", "shopifyshops.com"], "commerce",
    { loginPaths: ["/account/login"] }),
  // Magento / Adobe Commerce
  bulkProfile("platform-magento", ["magento.com", "magentolive.com"], "commerce"),
  // WooCommerce (通过 WordPress 子域识别)
  // BigCommerce
  bulkProfile("platform-bigcommerce", ["bigcommerce.com", "bigcommercecdn.com"], "commerce"),
  // Salesforce Commerce Cloud
  bulkProfile("platform-salesforce-commerce", ["commercecloud.salesforce.com", "demandware.net", "demandware.com"], "commerce"),
  // PrestaShop
  bulkProfile("platform-prestashop", ["prestashop.com", "prestashop.net"], "commerce"),
  // OpenCart
  bulkProfile("platform-opencart", ["opencart.com"], "commerce"),
  // Zen Cart
  bulkProfile("platform-zencart", ["zen-cart.com"], "commerce"),
];

// ====================================================================
// 第 3 层：区域顶级站点批量配置
// ====================================================================

// --- 美国 Top 100（已在主配置中的跳过） ---
export const US_TOP_PROFILES: SiteProfile[] = [
  // 搜索引擎
  bulkProfile("us-duckduckgo", ["duckduckgo.com", "duck.com"], "search", { safeProbePaths: ["/"] }),
  // 电商
  bulkProfile("us-bestbuy", ["bestbuy.com"], "commerce"),
  bulkProfile("us-homedepot", ["homedepot.com"], "commerce"),
  bulkProfile("us-costco", ["costco.com", "costco.ca"], "commerce"),
  bulkProfile("us-lowes", ["lowes.com"], "commerce"),
  bulkProfile("us-wayfair", ["wayfair.com", "wayfair.ca"], "commerce"),
  bulkProfile("us-macys", ["macys.com"], "commerce"),
  bulkProfile("us-nordstrom", ["nordstrom.com", "nordstromrack.com"], "commerce"),
  bulkProfile("us-kohls", ["kohls.com"], "commerce"),
  bulkProfile("us-overstock", ["overstock.com"], "commerce"),
  bulkProfile("us-craigslist", ["craigslist.org"], "commerce"),
  bulkProfile("us-offerup", ["offerup.com"], "commerce"),
  bulkProfile("us-mercari", ["mercari.com"], "commerce"),
  bulkProfile("us-poshmark", ["poshmark.com"], "commerce"),
  // 新闻/媒体
  bulkProfile("us-foxnews", ["foxnews.com", "foxbusiness.com"], "news"),
  bulkProfile("us-usatoday", ["usatoday.com"], "news"),
  bulkProfile("us-wsj", ["wsj.com", "barrons.com", "marketwatch.com"], "news"),
  bulkProfile("us-politico", ["politico.com"], "news"),
  bulkProfile("us-huffpost", ["huffpost.com", "huffingtonpost.com"], "news"),
  bulkProfile("us-buzzfeed", ["buzzfeed.com", "buzzfeednews.com"], "news"),
  bulkProfile("us-vox", ["vox.com"], "news"),
  bulkProfile("us-axios", ["axios.com"], "news"),
  bulkProfile("us-thehill", ["thehill.com"], "news"),
  bulkProfile("us-nbcnews", ["nbcnews.com", "msnbc.com", "cnbc.com"], "news"),
  bulkProfile("us-abcnews", ["abcnews.go.com", "abc.com"], "news"),
  bulkProfile("us-cbsnews", ["cbsnews.com", "cbs.com"], "news"),
  bulkProfile("us-nypost", ["nypost.com"], "news"),
  bulkProfile("us-chicagotribune", ["chicagotribune.com"], "news"),
  bulkProfile("us-latimes", ["latimes.com"], "news"),
  bulkProfile("us-time", ["time.com"], "news"),
  bulkProfile("us-forbes", ["forbes.com"], "news"),
  bulkProfile("us-businessinsider", ["businessinsider.com", "insider.com"], "news"),
  bulkProfile("us-fortune", ["fortune.com"], "news"),
  bulkProfile("us-theatlantic", ["theatlantic.com"], "news"),
  bulkProfile("us-newyorker", ["newyorker.com"], "news"),
  // 科技
  bulkProfile("us-verge", ["theverge.com", "voxmedia.com", "polygon.com"], "news"),
  bulkProfile("us-techcrunch", ["techcrunch.com"], "news"),
  bulkProfile("us-wired", ["wired.com", "arstechnica.com"], "news"),
  bulkProfile("us-engadget", ["engadget.com"], "news"),
  bulkProfile("us-zdnet", ["zdnet.com", "cnet.com"], "news"),
  bulkProfile("us-gizmodo", ["gizmodo.com"], "news"),
  bulkProfile("us-mashable", ["mashable.com"], "news"),
  bulkProfile("us-androidcentral", ["androidcentral.com", "imore.com", "windowscentral.com"], "news"),
  // 体育
  bulkProfile("us-espn", ["espn.com", "espncdn.com", "go.com"], "news"),
  bulkProfile("us-bleacherreport", ["bleacherreport.com"], "news"),
  bulkProfile("us-cbssports", ["cbssports.com"], "news"),
  bulkProfile("us-nfl", ["nfl.com"], "news"),
  bulkProfile("us-nba", ["nba.com"], "news"),
  bulkProfile("us-mlb", ["mlb.com"], "news"),
  bulkProfile("us-nhl", ["nhl.com"], "news"),
  // 娱乐
  bulkProfile("us-imdb", ["imdb.com"], "knowledge"),
  bulkProfile("us-rottentomatoes", ["rottentomatoes.com"], "knowledge"),
  bulkProfile("us-metacritic", ["metacritic.com"], "knowledge"),
  bulkProfile("us-tvguide", ["tvguide.com"], "knowledge"),
  // 金融
  bulkProfile("us-nerdwallet", ["nerdwallet.com"], "finance"),
  bulkProfile("us-bankrate", ["bankrate.com"], "finance"),
  bulkProfile("us-investopedia", ["investopedia.com"], "finance"),
  bulkProfile("us-fidelity", ["fidelity.com"], "finance"),
  bulkProfile("us-vanguard", ["vanguard.com"], "finance"),
  bulkProfile("us-schwab", ["schwab.com"], "finance"),
  bulkProfile("us-robinhood", ["robinhood.com"], "finance"),
  bulkProfile("us-etrade", ["etrade.com"], "finance"),
  bulkProfile("us-tdameritrade", ["tdameritrade.com"], "finance"),
  bulkProfile("us-yahoofinance", ["finance.yahoo.com"], "finance"),
  // 健康
  bulkProfile("us-webmd", ["webmd.com"], "knowledge"),
  bulkProfile("us-mayoclinic", ["mayoclinic.org"], "knowledge"),
  bulkProfile("us-healthline", ["healthline.com"], "knowledge"),
  bulkProfile("us-cdc", ["cdc.gov"], "knowledge"),
  bulkProfile("us-nih", ["nih.gov", "ncbi.nlm.nih.gov", "pubmed.gov"], "knowledge"),
  // 政府
  bulkProfile("us-usa-gov", ["usa.gov", "whitehouse.gov", "senate.gov", "house.gov", "congress.gov", "supremecourt.gov"], "knowledge"),
  bulkProfile("us-irs", ["irs.gov"], "knowledge"),
  bulkProfile("us-state-gov", ["state.gov", "travel.state.gov"], "knowledge"),
  bulkProfile("us-nasa", ["nasa.gov"], "knowledge"),
  // 旅行
  bulkProfile("us-expedia", ["expedia.com", "hotels.com", "orbitz.com", "travelocity.com", "cheaptickets.com"], "travel"),
  bulkProfile("us-booking", ["booking.com", "priceline.com", "kayak.com", "opentable.com"], "travel"),
  bulkProfile("us-airbnb", ["airbnb.com", "airbnb.ca"], "travel"),
  bulkProfile("us-vrbo", ["vrbo.com"], "travel"),
  // 招聘
  bulkProfile("us-monster", ["monster.com"], "jobs"),
  bulkProfile("us-glassdoor", ["glassdoor.com"], "jobs"),
  bulkProfile("us-ziprecruiter", ["ziprecruiter.com"], "jobs"),
  // 房产
  bulkProfile("us-zillow", ["zillow.com", "zillowstatic.com", "trulia.com"], "commerce"),
  bulkProfile("us-realtor", ["realtor.com"], "commerce"),
  bulkProfile("us-redfin", ["redfin.com"], "commerce"),
  // 汽车
  bulkProfile("us-cars", ["cars.com", "cargurus.com", "autotrader.com", "kbb.com", "edmunds.com"], "commerce"),
  bulkProfile("us-carmax", ["carmax.com"], "commerce"),
  // 天气
  bulkProfile("us-weather", ["weather.com", "wunderground.com", "accuweather.com"], "knowledge"),
  // 社交/论坛
  bulkProfile("us-nextdoor", ["nextdoor.com"], "social"),
  bulkProfile("us-meetup", ["meetup.com"], "social"),
  // 教育
  bulkProfile("us-khanacademy", ["khanacademy.org"], "knowledge"),
  bulkProfile("us-coursera", ["coursera.org"], "knowledge"),
  bulkProfile("us-udemy", ["udemy.com", "udemycdn.com"], "knowledge"),
  bulkProfile("us-edx", ["edx.org"], "knowledge"),
  bulkProfile("us-chegg", ["chegg.com"], "knowledge"),
  bulkProfile("us-quizlet", ["quizlet.com"], "knowledge"),
  bulkProfile("us-duolingo", ["duolingo.com"], "knowledge"),
];

// --- 中国 Top 100 ---
export const CN_TOP_PROFILES: SiteProfile[] = [
  // 搜索/门户
  bulkProfile("cn-sogou", ["sogou.com"], "search"),
  bulkProfile("cn-360", ["360.cn", "so.com", "qihoo.com"], "search"),
  bulkProfile("cn-shenma", ["sm.cn"], "search"),
  // 电商
  bulkProfile("cn-taobao", ["taobao.com", "tmall.com", "alicdn.com", "tanx.com", "alibaba.com", "1688.com", "alimama.com"], "commerce"),
  bulkProfile("cn-jd", ["jd.com", "jd.hk", "360buyimg.com"], "commerce"),
  bulkProfile("cn-pdd", ["pinduoduo.com", "yangkeduo.com"], "commerce"),
  bulkProfile("cn-suning", ["suning.com"], "commerce"),
  bulkProfile("cn-vip", ["vip.com", "vipshop.com"], "commerce"),
  bulkProfile("cn-meituan", ["meituan.com"], "commerce"),
  bulkProfile("cn-dangdang", ["dangdang.com"], "commerce"),
  bulkProfile("cn-ymatou", ["ymatou.com"], "commerce"),
  // 视频/直播
  bulkProfile("cn-youku", ["youku.com", "alipayobjects.com", "youkucdn.com"], "video"),
  bulkProfile("cn-iqiyi", ["iqiyi.com", "qiyi.com", "iqiyipic.com"], "video"),
  bulkProfile("cn-tencent-video", ["v.qq.com", "video.qq.com", "qqvideo.com"], "video"),
  bulkProfile("cn-mgtv", ["mgtv.com", "hunantv.com"], "video"),
  bulkProfile("cn-douyin", ["douyin.com", "snssdk.com", "ixigua.com"], "video"),
  bulkProfile("cn-kuaishou", ["kuaishou.com", "yximgs.com"], "video"),
  bulkProfile("cn-huya", ["huya.com"], "video"),
  bulkProfile("cn-douyu", ["douyu.com", "douyucdn.com"], "video"),
  // 社交/社区
  bulkProfile("cn-weibo", ["weibo.com", "weibo.cn", "sina.com.cn", "sinaimg.cn"], "social"),
  bulkProfile("cn-zhihu", ["zhihu.com", "zhimg.com"], "knowledge"),
  bulkProfile("cn-douban", ["douban.com", "doubanio.com"], "social"),
  bulkProfile("cn-tieba", ["tieba.baidu.com"], "forum"),
  bulkProfile("cn-xiaohongshu", ["xiaohongshu.com", "xhscdn.com"], "social"),
  bulkProfile("cn-jian-shu", ["jianshu.com", "jianshu.io"], "publishing"),
  bulkProfile("cn-csdn", ["csdn.net", "csdnimg.cn"], "developer"),
  bulkProfile("cn-segmentfault", ["segmentfault.com"], "developer"),
  bulkProfile("cn-juejin", ["juejin.cn", "juejin.im"], "developer"),
  bulkProfile("cn-v2ex", ["v2ex.com"], "forum"),
  bulkProfile("cn-hupu", ["hupu.com"], "forum"),
  // 新闻
  bulkProfile("cn-toutiao", ["toutiao.com", "365yg.com", "byteimg.com"], "news"),
  bulkProfile("cn-tencent-news", ["news.qq.com"], "news"),
  bulkProfile("cn-netease-news", ["news.163.com", "163.com", "126.com", "127.net"], "news"),
  bulkProfile("cn-sohu", ["sohu.com", "itc.cn"], "news"),
  bulkProfile("cn-xinhua", ["xinhuanet.com", "xinhua.org"], "news"),
  bulkProfile("cn-people", ["people.com.cn", "people.cn"], "news"),
  bulkProfile("cn-cctv", ["cctv.com", "cntv.cn", "cctv.cn"], "news"),
  bulkProfile("cn-ifeng", ["ifeng.com", "ifengimg.com"], "news"),
  bulkProfile("cn-thepaper", ["thepaper.cn"], "news"),
  bulkProfile("cn-guancha", ["guancha.cn"], "news"),
  bulkProfile("cn-pengpai", ["pengpai.com"], "news"),
  // 金融
  bulkProfile("cn-eastmoney", ["eastmoney.com"], "finance"),
  bulkProfile("cn-xueqiu", ["xueqiu.com"], "finance"),
  bulkProfile("cn-tonghuashun", ["10jqka.com.cn", "ths123.com"], "finance"),
  // 工具/服务
  bulkProfile("cn-dianping", ["dianping.com"], "travel"),
  bulkProfile("cn-ctrip", ["ctrip.com", "trip.com"], "travel"),
  bulkProfile("cn-qunar", ["qunar.com"], "travel"),
  bulkProfile("cn-elong", ["elong.com"], "travel"),
  bulkProfile("cn-mafengwo", ["mafengwo.cn"], "travel"),
  bulkProfile("cn-58", ["58.com", "58cdn.com.cn"], "commerce"),
  bulkProfile("cn-ganji", ["ganji.com"], "commerce"),
  bulkProfile("cn-boss", ["zhipin.com"], "jobs"),
  bulkProfile("cn-lagou", ["lagou.com"], "jobs"),
  bulkProfile("cn-51job", ["51job.com"], "jobs"),
  bulkProfile("cn-liepin", ["liepin.com"], "jobs"),
  // 音乐
  bulkProfile("cn-netease-music", ["music.163.com"], "music"),
  bulkProfile("cn-qq-music", ["y.qq.com", "music.qq.com"], "music"),
  bulkProfile("cn-kugou", ["kugou.com"], "music"),
  bulkProfile("cn-kuwo", ["kuwo.cn"], "music"),
  // 云服务/开发者
  bulkProfile("cn-aliyun", ["aliyun.com", "alicdn.com", "oss-cn-hangzhou.aliyuncs.com"], "developer"),
  bulkProfile("cn-tencent-cloud", ["cloud.tencent.com", "qcloud.com", "myqcloud.com"], "developer"),
  bulkProfile("cn-huawei-cloud", ["huaweicloud.com", "huawei.com"], "developer"),
  bulkProfile("cn-gitee", ["gitee.com"], "developer"),
  // 教育
  bulkProfile("cn-xuetangx", ["xuetangx.com"], "knowledge"),
  bulkProfile("cn-icourse163", ["icourse163.org"], "knowledge"),
  // 政府
  bulkProfile("cn-gov", ["gov.cn", "moe.gov.cn", "mfa.gov.cn", "mod.gov.cn"], "knowledge"),
];

// --- 日本 Top 50 ---
export const JP_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("jp-yahoo", ["yahoo.co.jp", "yimg.jp"], "search"),
  bulkProfile("jp-rakuten", ["rakuten.co.jp", "rakuten.com"], "commerce"),
  bulkProfile("jp-amazon", ["amazon.co.jp"], "commerce"),
  bulkProfile("jp-mercari-jp", ["mercari.com"], "commerce"),  // 已覆盖
  bulkProfile("jp-dmm", ["dmm.com", "dmm.co.jp"], "commerce"),
  bulkProfile("jp-niconico", ["nicovideo.jp", "nimg.jp", "dmc.nico"], "video"),
  bulkProfile("jp-fc2", ["fc2.com"], "video"),
  bulkProfile("jp-abema", ["abema.tv"], "video"),
  bulkProfile("jp-tver", ["tver.jp"], "video"),
  bulkProfile("jp-nhk", ["nhk.or.jp", "nhk.jp"], "news"),
  bulkProfile("jp-asahi", ["asahi.com"], "news"),
  bulkProfile("jp-yomiuri", ["yomiuri.co.jp"], "news"),
  bulkProfile("jp-mainichi", ["mainichi.jp"], "news"),
  bulkProfile("jp-nikkei", ["nikkei.com"], "news"),
  bulkProfile("jp-note", ["note.com"], "publishing"),
  bulkProfile("jp-hatena", ["hatena.ne.jp", "hatenablog.com", "hatena.com"], "social"),
  bulkProfile("jp-line-jp", ["line.me", "linecorp.com"], "messaging"),
  bulkProfile("jp-pixiv", ["pixiv.net", "pixiv.org", "pximg.net"], "social"),
  bulkProfile("jp-nijie", ["nijie.info"], "social"),
  bulkProfile("jp-livedoor", ["livedoor.com", "livedoor.jp"], "news"),
  bulkProfile("jp-goo", ["goo.ne.jp"], "search"),
  bulkProfile("jp-biglobe", ["biglobe.ne.jp"], "search"),
  bulkProfile("jp-excite", ["excite.co.jp"], "search"),
  bulkProfile("jp-kakaku", ["kakaku.com"], "commerce"),
  bulkProfile("jp-cookpad", ["cookpad.com"], "knowledge"),
  bulkProfile("jp-qiita", ["qiita.com"], "developer"),
  bulkProfile("jp-zenn", ["zenn.dev"], "developer"),
  bulkProfile("jp-wantedly", ["wantedly.com"], "jobs"),
  bulkProfile("jp-mynavi", ["mynavi.jp"], "jobs"),
  bulkProfile("jp-rakuten-travel", ["travel.rakuten.co.jp"], "travel"),
  bulkProfile("jp-jalan", ["jalan.net"], "travel"),
  bulkProfile("jp-jtb", ["jtb.co.jp"], "travel"),
];

// --- 韩国 Top 40 ---
export const KR_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("kr-naver-kr", ["naver.com", "naver.net", "navercorp.com"], "search"),
  bulkProfile("kr-daum", ["daum.net", "daumcdn.net"], "search"),
  bulkProfile("kr-kakao", ["kakao.com", "kakaocdn.net", "kakao.net"], "messaging"),
  bulkProfile("kr-coupang", ["coupang.com", "coupangcdn.com"], "commerce"),
  bulkProfile("kr-11st", ["11st.co.kr"], "commerce"),
  bulkProfile("kr-gmarket", ["gmarket.co.kr"], "commerce"),
  bulkProfile("kr-auction", ["auction.co.kr"], "commerce"),
  bulkProfile("kr-wemakeprice", ["wemakeprice.com"], "commerce"),
  bulkProfile("kr-tmon", ["tmon.co.kr"], "commerce"),
  bulkProfile("kr-interpark", ["interpark.com"], "commerce"),
  bulkProfile("kr-musinsa", ["musinsa.com"], "commerce"),
  bulkProfile("kr-zigzag", ["zigzag.kr"], "commerce"),
  bulkProfile("kr-ably", ["ably.co.kr"], "commerce"),
  bulkProfile("kr-brandi", ["brandi.co.kr"], "commerce"),
  bulkProfile("kr-baemin", ["baemin.com"], "commerce"),
  bulkProfile("kr-yogiyo", ["yogiyo.co.kr"], "commerce"),
  bulkProfile("kr-coupangeats", ["coupangeats.com"], "commerce"),
  bulkProfile("kr-tving", ["tving.com"], "video"),
  bulkProfile("kr-wavve", ["wavve.com"], "video"),
  bulkProfile("kr-watcha", ["watcha.com"], "video"),
  bulkProfile("kr-afreecatv", ["afreecatv.com"], "video"),
  bulkProfile("kr-chzzk", ["chzzk.naver.com"], "video"),
  bulkProfile("kr-soop", ["sooplive.com"], "video"),
  bulkProfile("kr-kakaopage", ["page.kakao.com"], "publishing"),
  bulkProfile("kr-naver-webtoon", ["comic.naver.com", "webtoons.com"], "publishing"),
  bulkProfile("kr-ridibooks", ["ridibooks.com"], "publishing"),
  bulkProfile("kr-saramin", ["saramin.co.kr"], "jobs"),
  bulkProfile("kr-jobkorea", ["jobkorea.co.kr"], "jobs"),
  bulkProfile("kr-wanted", ["wanted.co.kr"], "jobs"),
  bulkProfile("kr-naver-blog", ["blog.naver.com", "post.naver.com"], "publishing"),
  bulkProfile("kr-brunch", ["brunch.co.kr"], "publishing"),
  bulkProfile("kr-naver-cafe", ["cafe.naver.com"], "forum"),
  bulkProfile("kr-dcinside", ["dcinside.com"], "forum"),
  bulkProfile("kr-theqoo", ["theqoo.net"], "forum"),
  bulkProfile("kr-inven", ["inven.co.kr"], "forum"),
  bulkProfile("kr-ruliweb", ["ruliweb.com"], "gaming"),
  bulkProfile("kr-ygosu", ["ygosu.com"], "gaming"),
  bulkProfile("kr-fmkorea", ["fmkorea.com"], "forum"),
  bulkProfile("kr-clien", ["clien.net"], "forum"),
  bulkProfile("kr-bobaedream", ["bobaedream.co.kr"], "forum"),
];

// --- 印度 Top 40 ---
export const IN_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("in-flipkart", ["flipkart.com"], "commerce"),
  bulkProfile("in-snapdeal", ["snapdeal.com"], "commerce"),
  bulkProfile("in-myntra", ["myntra.com"], "commerce"),
  bulkProfile("in-ajio", ["ajio.com"], "commerce"),
  bulkProfile("in-meesho", ["meesho.com"], "commerce"),
  bulkProfile("in-nykaa", ["nykaa.com"], "commerce"),
  bulkProfile("in-jiomart", ["jiomart.com"], "commerce"),
  bulkProfile("in-tatacliq", ["tatacliq.com"], "commerce"),
  bulkProfile("in-hotstar", ["hotstar.com"], "video"),
  bulkProfile("in-jiocinema", ["jiocinema.com"], "video"),
  bulkProfile("in-sonyliv", ["sonyliv.com"], "video"),
  bulkProfile("in-voot", ["voot.com"], "video"),
  bulkProfile("in-mxplayer", ["mxplayer.in"], "video"),
  bulkProfile("in-zee5", ["zee5.com"], "video"),
  bulkProfile("in-timesofindia", ["timesofindia.indiatimes.com", "indiatimes.com"], "news"),
  bulkProfile("in-hindustantimes", ["hindustantimes.com"], "news"),
  bulkProfile("in-indianexpress", ["indianexpress.com"], "news"),
  bulkProfile("in-thehindu", ["thehindu.com"], "news"),
  bulkProfile("in-ndtv", ["ndtv.com"], "news"),
  bulkProfile("in-republicworld", ["republicworld.com"], "news"),
  bulkProfile("in-indiatoday", ["indiatoday.in"], "news"),
  bulkProfile("in-moneycontrol", ["moneycontrol.com"], "finance"),
  bulkProfile("in-zerodha", ["zerodha.com"], "finance"),
  bulkProfile("in-groww", ["groww.in"], "finance"),
  bulkProfile("in-upstox", ["upstox.com"], "finance"),
  bulkProfile("in-paytm", ["paytm.com", "paytmmall.com"], "finance"),
  bulkProfile("in-phonepe", ["phonepe.com"], "finance"),
  bulkProfile("in-makemytrip", ["makemytrip.com", "goibibo.com"], "travel"),
  bulkProfile("in-ixigo", ["ixigo.com"], "travel"),
  bulkProfile("in-cleartrip", ["cleartrip.com"], "travel"),
  bulkProfile("in-oyo", ["oyorooms.com"], "travel"),
  bulkProfile("in-naukri", ["naukri.com"], "jobs"),
  bulkProfile("in-shine", ["shine.com"], "jobs"),
  bulkProfile("in-practo", ["practo.com"], "knowledge"),
  bulkProfile("in-pharmeasy", ["pharmeasy.in"], "commerce"),
  bulkProfile("in-1mg", ["1mg.com"], "commerce"),
  bulkProfile("in-netmeds", ["netmeds.com"], "commerce"),
  bulkProfile("in-byjus", ["byjus.com"], "knowledge"),
  bulkProfile("in-unacademy", ["unacademy.com"], "knowledge"),
  bulkProfile("in-vedantu", ["vedantu.com"], "knowledge"),
  bulkProfile("in-ola", ["olacabs.com"], "travel"),
  bulkProfile("in-uber-in", ["uber.com"], "travel"),
  bulkProfile("in-swiggy", ["swiggy.com"], "commerce"),
  bulkProfile("in-zomato", ["zomato.com"], "commerce"),
];

// --- 欧洲 Top 40 ---
export const EU_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("eu-spiegel", ["spiegel.de"], "news"),
  bulkProfile("eu-bild", ["bild.de"], "news"),
  bulkProfile("eu-zeit", ["zeit.de"], "news"),
  bulkProfile("eu-sueddeutsche", ["sueddeutsche.de"], "news"),
  bulkProfile("eu-faz", ["faz.net"], "news"),
  bulkProfile("eu-dw", ["dw.com"], "news"),
  bulkProfile("eu-lemonde", ["lemonde.fr"], "news"),
  bulkProfile("eu-lefigaro", ["lefigaro.fr"], "news"),
  bulkProfile("eu-francetvinfo", ["francetvinfo.fr"], "news"),
  bulkProfile("eu-ouest-france", ["ouest-france.fr"], "news"),
  bulkProfile("eu-elmundo", ["elmundo.es"], "news"),
  bulkProfile("eu-elpais", ["elpais.com", "elpais.es"], "news"),
  bulkProfile("eu-abc-es", ["abc.es"], "news"),
  bulkProfile("eu-marca", ["marca.com"], "news"),
  bulkProfile("eu-corriere", ["corriere.it"], "news"),
  bulkProfile("eu-repubblica", ["repubblica.it"], "news"),
  bulkProfile("eu-ansa", ["ansa.it"], "news"),
  bulkProfile("eu-rtl", ["rtl.de"], "news"),
  bulkProfile("eu-n-tv", ["n-tv.de"], "news"),
  bulkProfile("eu-focus", ["focus.de"], "news"),
  bulkProfile("eu-zalando", ["zalando.de", "zalando.com", "zalando.fr"], "commerce"),
  bulkProfile("eu-otto", ["otto.de"], "commerce"),
  bulkProfile("eu-aboutyou", ["aboutyou.de", "aboutyou.com"], "commerce"),
  bulkProfile("eu-asos", ["asos.com"], "commerce"),
  bulkProfile("eu-boohoo", ["boohoo.com"], "commerce"),
  bulkProfile("eu-idealista", ["idealista.com"], "commerce"),
  bulkProfile("eu-fotocasa", ["fotocasa.es"], "commerce"),
  bulkProfile("eu-immobilienscout", ["immobilienscout24.de"], "commerce"),
  bulkProfile("eu-seloger", ["seloger.com"], "commerce"),
  bulkProfile("eu-rightmove", ["rightmove.co.uk"], "commerce"),
  bulkProfile("eu-zoopla", ["zoopla.co.uk"], "commerce"),
  bulkProfile("eu-autoscout", ["autoscout24.de", "autoscout24.com"], "commerce"),
  bulkProfile("eu-mobile-de", ["mobile.de"], "commerce"),
  bulkProfile("eu-leboncoin", ["leboncoin.fr"], "commerce"),
  bulkProfile("eu-subito", ["subito.it"], "commerce"),
  bulkProfile("eu-willhaben", ["willhaben.at"], "commerce"),
  bulkProfile("eu-marktplaats", ["marktplaats.nl"], "commerce"),
  bulkProfile("eu-bol", ["bol.com"], "commerce"),
  bulkProfile("eu-coolblue", ["coolblue.nl", "coolblue.be"], "commerce"),
  bulkProfile("eu-cdiscount", ["cdiscount.com"], "commerce"),
  bulkProfile("eu-fnac", ["fnac.com", "fnac.es"], "commerce"),
];

// --- 东南亚 Top 30 ---
export const SEA_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("sea-shopee", ["shopee.com", "shopee.sg", "shopee.co.id", "shopee.co.th", "shopee.vn", "shopee.ph", "shopee.com.my"], "commerce"),
  bulkProfile("sea-lazada", ["lazada.com", "lazada.sg", "lazada.co.id", "lazada.co.th", "lazada.vn", "lazada.com.ph", "lazada.com.my"], "commerce"),
  bulkProfile("sea-tokopedia", ["tokopedia.com", "tokopedia.net"], "commerce"),
  bulkProfile("sea-bukalapak", ["bukalapak.com"], "commerce"),
  bulkProfile("sea-blibli", ["blibli.com"], "commerce"),
  bulkProfile("sea-gojek", ["gojek.com", "gojekapi.com"], "travel"),
  bulkProfile("sea-grab", ["grab.com", "grab-sg.com"], "travel"),
  bulkProfile("sea-traveloka", ["traveloka.com"], "travel"),
  bulkProfile("sea-tiket", ["tiket.com"], "travel"),
  bulkProfile("sea-garena", ["garena.com", "garena.sg"], "gaming"),
  bulkProfile("sea-kompas", ["kompas.com", "kompas.id"], "news"),
  bulkProfile("sea-detik", ["detik.com"], "news"),
  bulkProfile("sea-liputan6", ["liputan6.com"], "news"),
  bulkProfile("sea-tribunnews", ["tribunnews.com"], "news"),
  bulkProfile("sea-viva-co-id", ["viva.co.id"], "news"),
  bulkProfile("sea-thairath", ["thairath.co.th"], "news"),
  bulkProfile("sea-sanook", ["sanook.com"], "news"),
  bulkProfile("sea-kapook", ["kapook.com"], "news"),
  bulkProfile("sea-vnexpress", ["vnexpress.net"], "news"),
  bulkProfile("sea-zingnews", ["zingnews.vn"], "news"),
  bulkProfile("sea-kenh14", ["kenh14.vn"], "news"),
  bulkProfile("sea-24h", ["24h.com.vn"], "news"),
  bulkProfile("sea-dantri", ["dantri.com.vn"], "news"),
  bulkProfile("sea-tuoitre", ["tuoitre.vn"], "news"),
  bulkProfile("sea-rappler", ["rappler.com"], "news"),
  bulkProfile("sea-philstar", ["philstar.com"], "news"),
  bulkProfile("sea-inquirer", ["inquirer.net"], "news"),
  bulkProfile("sea-abs-cbn", ["abs-cbn.com"], "news"),
  bulkProfile("sea-gmanetwork", ["gmanetwork.com"], "news"),
  bulkProfile("sea-tempo", ["tempo.co"], "news"),
];

// --- 拉美 Top 25 ---
export const LATAM_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("latam-mercadolibre", ["mercadolibre.com", "mercadolibre.com.mx", "mercadolibre.com.ar", "mercadolivre.com.br", "mercadolibre.cl", "mercadolibre.com.co"], "commerce"),
  bulkProfile("latam-mercadopago", ["mercadopago.com", "mercadopago.com.mx", "mercadopago.com.ar", "mercadopago.com.br"], "finance"),
  bulkProfile("latam-americanas", ["americanas.com.br"], "commerce"),
  bulkProfile("latam-magalu", ["magazineluiza.com.br"], "commerce"),
  bulkProfile("latam-casasbahia", ["casasbahia.com.br"], "commerce"),
  bulkProfile("latam-submarino", ["submarino.com.br"], "commerce"),
  bulkProfile("latam-globo", ["globo.com", "g1.globo.com", "oglobo.globo.com"], "news"),
  bulkProfile("latam-uol", ["uol.com.br", "bol.uol.com.br"], "news"),
  bulkProfile("latam-folha", ["folha.uol.com.br", "uol.com.br"], "news"),
  bulkProfile("latam-estadao", ["estadao.com.br"], "news"),
  bulkProfile("latam-clarin", ["clarin.com"], "news"),
  bulkProfile("latam-lanacion", ["lanacion.com.ar"], "news"),
  bulkProfile("latam-infobae", ["infobae.com"], "news"),
  bulkProfile("latam-eluniversal", ["eluniversal.com.mx"], "news"),
  bulkProfile("latam-milenio", ["milenio.com"], "news"),
  bulkProfile("latam-excelsior", ["excelsior.com.mx"], "news"),
  bulkProfile("latam-eltiempo", ["eltiempo.com"], "news"),
  bulkProfile("latam-semana", ["semana.com"], "news"),
  bulkProfile("latam-emol", ["emol.com"], "news"),
  bulkProfile("latam-latercera", ["latercera.com"], "news"),
  bulkProfile("latam-biobiochile", ["biobiochile.cl"], "news"),
  bulkProfile("latam-elcomercio", ["elcomercio.pe"], "news"),
  bulkProfile("latam-larepublica", ["larepublica.pe"], "news"),
  bulkProfile("latam-nacion", ["nacion.com"], "news"),
  bulkProfile("latam-televisa", ["televisa.com", "lasestrellas.tv"], "news"),
];

// --- 俄罗斯/独联体 Top 20 ---
export const RU_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("ru-yandex-ru", ["yandex.ru", "yastatic.net", "yandex.net"], "search"),
  bulkProfile("ru-mailru", ["mail.ru", "mycdn.me", "imgsmail.ru", "ok.ru", "odnoklassniki.ru"], "social"),
  bulkProfile("ru-vk", ["vk.com", "vk.me", "userapi.com", "vkuser.net", "vkuserlive.net"], "social"),
  bulkProfile("ru-ozon", ["ozon.ru"], "commerce"),
  bulkProfile("ru-wildberries", ["wildberries.ru"], "commerce"),
  bulkProfile("ru-avito", ["avito.ru"], "commerce"),
  bulkProfile("ru-youla", ["youla.ru"], "commerce"),
  bulkProfile("ru-dns-shop", ["dns-shop.ru"], "commerce"),
  bulkProfile("ru-citilink", ["citilink.ru"], "commerce"),
  bulkProfile("ru-mvideo", ["mvideo.ru"], "commerce"),
  bulkProfile("ru-eldorado", ["eldorado.ru"], "commerce"),
  bulkProfile("ru-lamoda", ["lamoda.ru"], "commerce"),
  bulkProfile("ru-rbc", ["rbc.ru"], "news"),
  bulkProfile("ru-lenta-ru", ["lenta.ru"], "news"),
  bulkProfile("ru-ria", ["ria.ru"], "news"),
  bulkProfile("ru-gazeta", ["gazeta.ru"], "news"),
  bulkProfile("ru-tass", ["tass.ru"], "news"),
  bulkProfile("ru-interfax", ["interfax.ru", "interfax.com"], "news"),
  bulkProfile("ru-kp", ["kp.ru"], "news"),
  bulkProfile("ru-izvestia", ["iz.ru"], "news"),
  bulkProfile("ru-hh", ["hh.ru"], "jobs"),
  bulkProfile("ru-kino-teatr", ["kinopoisk.ru"], "knowledge"),
  bulkProfile("ru-pikabu", ["pikabu.ru"], "social"),
  bulkProfile("ru-habr", ["habr.com"], "developer"),
];

// --- 中东 Top 20 ---
export const ME_TOP_PROFILES: SiteProfile[] = [
  bulkProfile("me-noon", ["noon.com"], "commerce"),
  bulkProfile("me-namshi", ["namshi.com"], "commerce"),
  bulkProfile("me-awok", ["awok.com"], "commerce"),
  bulkProfile("me-jumia", ["jumia.com", "jumia.com.ng", "jumia.co.ke"], "commerce"),
  bulkProfile("me-souq", ["souq.com"], "commerce"),
  bulkProfile("me-aljazeera", ["aljazeera.com", "aljazeera.net"], "news"),
  bulkProfile("me-alarabiya", ["alarabiya.net"], "news"),
  bulkProfile("me-rt", ["rt.com"], "news"),
  bulkProfile("me-gulfnews", ["gulfnews.com"], "news"),
  bulkProfile("me-khaleejtimes", ["khaleejtimes.com"], "news"),
  bulkProfile("me-thenational", ["thenationalnews.com"], "news"),
  bulkProfile("me-sabq", ["sabq.org"], "news"),
  bulkProfile("me-youm7", ["youm7.com"], "news"),
  bulkProfile("me-ahram", ["ahram.org.eg"], "news"),
  bulkProfile("me-masrawy", ["masrawy.com"], "news"),
  bulkProfile("me-filgoal", ["filgoal.com"], "news"),
  bulkProfile("me-kooora", ["kooora.com"], "news"),
  bulkProfile("me-shahid", ["shahid.net"], "video"),
  bulkProfile("me-osn", ["osn.com"], "video"),
  bulkProfile("me-bein", ["bein.com"], "video"),
];

// ====================================================================
// 第 4 层：行业垂直批量配置
// ====================================================================

// --- 教育 (.edu 域) ---
export const EDU_PROFILES: SiteProfile[] = [
  bulkProfile("edu-harvard", ["harvard.edu"], "knowledge"),
  bulkProfile("edu-mit", ["mit.edu"], "knowledge"),
  bulkProfile("edu-stanford", ["stanford.edu"], "knowledge"),
  bulkProfile("edu-berkeley", ["berkeley.edu"], "knowledge"),
  bulkProfile("edu-yale", ["yale.edu"], "knowledge"),
  bulkProfile("edu-cmu", ["cmu.edu"], "knowledge"),
  bulkProfile("edu-columbia", ["columbia.edu"], "knowledge"),
  bulkProfile("edu-nyu", ["nyu.edu"], "knowledge"),
  bulkProfile("edu-cornell", ["cornell.edu"], "knowledge"),
  bulkProfile("edu-princeton", ["princeton.edu"], "knowledge"),
  bulkProfile("edu-ucla", ["ucla.edu"], "knowledge"),
  bulkProfile("edu-umich", ["umich.edu"], "knowledge"),
  bulkProfile("edu-utexas", ["utexas.edu"], "knowledge"),
  bulkProfile("edu-uwashington", ["washington.edu"], "knowledge"),
  bulkProfile("edu-oxford", ["ox.ac.uk"], "knowledge"),
  bulkProfile("edu-cambridge", ["cam.ac.uk"], "knowledge"),
  bulkProfile("edu-imperial", ["imperial.ac.uk"], "knowledge"),
  bulkProfile("edu-ucl", ["ucl.ac.uk"], "knowledge"),
  bulkProfile("edu-ethz", ["ethz.ch"], "knowledge"),
  bulkProfile("edu-toronto", ["utoronto.ca"], "knowledge"),
  bulkProfile("edu-ubc", ["ubc.ca"], "knowledge"),
  bulkProfile("edu-mcgill", ["mcgill.ca"], "knowledge"),
  bulkProfile("edu-tokyo", ["u-tokyo.ac.jp"], "knowledge"),
  bulkProfile("edu-kyoto", ["kyoto-u.ac.jp"], "knowledge"),
  bulkProfile("edu-nus", ["nus.edu.sg"], "knowledge"),
  bulkProfile("edu-ntu-sg", ["ntu.edu.sg"], "knowledge"),
  bulkProfile("edu-tsinghua", ["tsinghua.edu.cn"], "knowledge"),
  bulkProfile("edu-peking", ["pku.edu.cn"], "knowledge"),
  bulkProfile("edu-iit", ["iitd.ac.in", "iitkgp.ac.in", "iitb.ac.in", "iitm.ac.in"], "knowledge"),
];

// --- 政府 ---
export const GOV_PROFILES: SiteProfile[] = [
  bulkProfile("gov-uk", ["gov.uk", "parliament.uk", "royal.uk"], "knowledge"),
  bulkProfile("gov-canada", ["canada.ca", "gc.ca"], "knowledge"),
  bulkProfile("gov-australia", ["australia.gov.au", "gov.au"], "knowledge"),
  bulkProfile("gov-eu", ["europa.eu", "ec.europa.eu"], "knowledge"),
  bulkProfile("gov-un", ["un.org", "who.int", "unesco.org", "unicef.org"], "knowledge"),
  bulkProfile("gov-worldbank", ["worldbank.org"], "knowledge"),
  bulkProfile("gov-imf", ["imf.org"], "knowledge"),
  bulkProfile("gov-oecd", ["oecd.org"], "knowledge"),
];

// --- 医疗/健康 ---
export const HEALTH_PROFILES: SiteProfile[] = [
  bulkProfile("health-nhs", ["nhs.uk"], "knowledge"),
  bulkProfile("health-fda", ["fda.gov"], "knowledge"),
  bulkProfile("health-medscape", ["medscape.com"], "knowledge"),
  bulkProfile("health-uptodate", ["uptodate.com"], "knowledge"),
  bulkProfile("health-everydayhealth", ["everydayhealth.com"], "knowledge"),
  bulkProfile("health-medlineplus", ["medlineplus.gov"], "knowledge"),
  bulkProfile("health-msdmanuals", ["msdmanuals.com", "merckmanuals.com"], "knowledge"),
  bulkProfile("health-patient", ["patient.info"], "knowledge"),
  bulkProfile("health-drugs", ["drugs.com"], "knowledge"),
  bulkProfile("health-rxlist", ["rxlist.com"], "knowledge"),
];

// --- 开源/Git 托管 ---
export const DEV_PROFILES: SiteProfile[] = [
  bulkProfile("dev-gitlab-io", ["gitlab.io"], "developer"),
  bulkProfile("dev-bitbucket", ["bitbucket.org", "bitbucket.io"], "developer"),
  bulkProfile("dev-sourceforge", ["sourceforge.net"], "developer"),
  bulkProfile("dev-codeberg", ["codeberg.org"], "developer"),
  bulkProfile("dev-launchpad", ["launchpad.net"], "developer"),
  bulkProfile("dev-npmjs-org", ["npmjs.com", "npmjs.org"], "developer"),
  bulkProfile("dev-crates-io", ["crates.io"], "developer"),
  bulkProfile("dev-nuget", ["nuget.org"], "developer"),
  bulkProfile("dev-maven", ["maven.org", "mvnrepository.com"], "developer"),
  bulkProfile("dev-packagist", ["packagist.org"], "developer"),
  bulkProfile("dev-rubygems", ["rubygems.org"], "developer"),
  bulkProfile("dev-homebrew", ["brew.sh"], "developer"),
  bulkProfile("dev-archwiki", ["archlinux.org", "wiki.archlinux.org"], "developer"),
  bulkProfile("dev-ubuntu", ["ubuntu.com"], "developer"),
  bulkProfile("dev-debian", ["debian.org"], "developer"),
  bulkProfile("dev-fedora", ["fedoraproject.org"], "developer"),
  bulkProfile("dev-kernel", ["kernel.org"], "developer"),
  bulkProfile("dev-gnu", ["gnu.org"], "developer"),
  bulkProfile("dev-apache", ["apache.org"], "developer"),
  bulkProfile("dev-mozilla-org", ["mozilla.org"], "developer"),
  bulkProfile("dev-gnome", ["gnome.org"], "developer"),
  bulkProfile("dev-kde", ["kde.org"], "developer"),
  bulkProfile("dev-freedesktop", ["freedesktop.org"], "developer"),
  bulkProfile("dev-docker-com", ["docker.com"], "developer"),
  bulkProfile("dev-terraform", ["terraform.io", "hashicorp.com"], "developer"),
  bulkProfile("dev-kubernetes", ["kubernetes.io"], "developer"),
  bulkProfile("dev-postman", ["postman.com"], "developer"),
  bulkProfile("dev-swagger", ["swagger.io"], "developer"),
  bulkProfile("dev-graphql", ["graphql.org"], "developer"),
  bulkProfile("dev-openapis", ["openapis.org"], "developer"),
];

// --- 其他全球平台 ---
export const GLOBAL_PLATFORM_PROFILES: SiteProfile[] = [
  bulkProfile("global-change", ["change.org"], "social"),
  bulkProfile("global-gofundme", ["gofundme.com"], "finance"),
  bulkProfile("global-kickstarter", ["kickstarter.com"], "finance"),
  bulkProfile("global-indiegogo", ["indiegogo.com"], "finance"),
  bulkProfile("global-patreon", ["patreon.com"], "finance"),
  bulkProfile("global-onlyfans", ["onlyfans.com"], "social"),
  bulkProfile("global-deviantart", ["deviantart.com", "deviantart.net"], "social"),
  bulkProfile("global-artstation", ["artstation.com"], "social"),
  bulkProfile("global-behance", ["behance.net", "behance.com"], "design"),
  bulkProfile("global-dribbble", ["dribbble.com", "dribbbleusercontent.com"], "design"),
  bulkProfile("global-instructables", ["instructables.com"], "knowledge"),
  bulkProfile("global-wikihow", ["wikihow.com"], "knowledge"),
  bulkProfile("global-stackexchange-network", ["stackexchange.com", "askubuntu.com", "mathoverflow.net", "serverfault.com", "superuser.com"], "developer"),
  bulkProfile("global-codepen", ["codepen.io"], "developer"),
  bulkProfile("global-codesandbox", ["codesandbox.io", "csb.app"], "developer"),
  bulkProfile("global-replit", ["replit.com"], "developer"),
  bulkProfile("global-glitch", ["glitch.com", "glitch.me"], "developer"),
  bulkProfile("global-netlify", ["netlify.app", "netlify.com"], "developer"),
  bulkProfile("global-vercel", ["vercel.app", "vercel.com"], "developer"),
  bulkProfile("global-heroku", ["herokuapp.com", "heroku.com"], "developer"),
  bulkProfile("global-firebase", ["firebaseapp.com", "web.app", "firebase.google.com"], "developer"),
  bulkProfile("global-surge", ["surge.sh"], "developer"),
  bulkProfile("global-github-pages", ["github.io"], "developer"),
  bulkProfile("global-gitbook", ["gitbook.io", "gitbook.com"], "developer"),
  bulkProfile("global-readthedocs", ["readthedocs.io", "readthedocs.org"], "developer"),
  bulkProfile("global-bandcamp", ["bandcamp.com", "bcbits.com"], "music"),
  bulkProfile("global-mixcloud", ["mixcloud.com"], "music"),
  bulkProfile("global-deezer", ["deezer.com", "dzcdn.net"], "music"),
  bulkProfile("global-tidal", ["tidal.com"], "music"),
  bulkProfile("global-apple-music", ["music.apple.com"], "music"),
  bulkProfile("global-vevo", ["vevo.com"], "music"),
  bulkProfile("global-genius", ["genius.com"], "music"),
  bulkProfile("global-shazam", ["shazam.com"], "music"),
  bulkProfile("global-tunein", ["tunein.com"], "music"),
  bulkProfile("global-iheart", ["iheart.com"], "music"),
  bulkProfile("global-lastfm", ["last.fm"], "music"),
  bulkProfile("global-discogs", ["discogs.com"], "music"),
  bulkProfile("global-producthunt", ["producthunt.com"], "developer"),
  bulkProfile("global-indiehackers", ["indiehackers.com"], "developer"),
  bulkProfile("global-devto", ["dev.to"], "developer"),
  bulkProfile("global-hashnode", ["hashnode.com", "hashnode.dev"], "publishing"),
  bulkProfile("global-techmeme", ["techmeme.com"], "news"),
  bulkProfile("global-hackernews", ["news.ycombinator.com"], "forum"),
  bulkProfile("global-lobsters", ["lobste.rs"], "forum"),
];

// ====================================================================
// 第 6 层：CDN 提供商自动发现（Neuvillette Analyzer — 2026-06）
// 通过对 1000 个全球热门站点进行前端分析，根据检测到的 CDN/WAF
// 提供商自动合并分组。每个 profile 覆盖 25-50 个共享同一 CDN 的域名。
// ====================================================================

// --- AWS CloudFront 分发站点 (152 个域名) ---
export const CDN_CLOUDFRONT_BULK_PROFILES: SiteProfile[] = [
  bulkProfile("cdn-cf-auto-1", ["airtable.com","aws.amazon.com","bethesda.net","binance.com","bitbucket.org","brave.com","capitalone.com","chosun.com","circleci.com","clickup.com","coursera.org","crates.io","deviantart.com","dmm.com","flickr.com","folha.uol.com.br","fubo.tv","geeksforgeeks.org","genshin.hoyoverse.com","hoyoverse.com","hsbc.com","jira.com","latimes.com","livedoor.com","mainichi.jp","miro.com","mirror.co.uk","mxplayer.in","newyorker.com","nexon.com","nextdoor.com","note.com","pluto.tv","primevideo.com","pubg.com","repubblica.it","robinhood.com","sonyliv.com","supercell.com","temu.com","thetimes.co.uk","todoist.com","tubitv.com","tutorialspoint.com","tver.jp","ubisoft.com","uol.com.br","westpac.com.au","wsj.com","zynga.com"], "cdn"),
  bulkProfile("cdn-cf-auto-2", ["australia.gov.au","baemin.com","booking.com","careerbuilder.com","dmm.co.jp","emirates.com","engadget.com","epicurious.com","espn.com","europa.eu","excite.co.jp","fansly.com","fotocasa.es","goodreads.com","hdfcbank.com","healthline.com","homes.co.jp","imdb.com","immobilienscout24.de","lonelyplanet.com","medicalnewstoday.com","monster.com","msdmanuals.com","mynavi.jp","nbcsports.com","nifty.com","nissan-global.com","noaa.gov","ocn.ne.jp","premierleague.com","radio.com","realtor.com","redfin.com","rent.com","seloger.com","si.com","singaporeair.com","skyscanner.net","so-net.ne.jp","state.gov","streeteasy.com","swiggy.com","tinder.com","toyota.com","truecar.com","trulia.com","un.org","usa.gov","wetransfer.com","zillow.com"], "cdn"),
  bulkProfile("cdn-cf-auto-3", ["babbel.com","boredpanda.com","busuu.com","causes.com","chegg.com","clojure.org","codemagic.io","cracked.com","creativebug.com","crystal-lang.org","datadoghq.com","domestika.org","duolingo.com","ebaumsworld.com","eventbrite.com","gofundme.com","grammarly.com","ifttt.com","jitterbit.com","keras.io","konghq.com","kotlinlang.org","metabase.com","meteor.com","mongodb.com","onelogin.com","qiita.com","rstudio.com","sendgrid.com","sporcle.com","turnitin.com","twilio.com","workato.com","zapier.com"], "cdn"),
];

// --- Akamai 分发站点 (108 个域名) ---
export const CDN_AKAMAI_BULK_PROFILES: SiteProfile[] = [
  bulkProfile("cdn-akamai-auto-1", ["adidas.com","airbnb.com","alibaba.com","americanexpress.com","answers.microsoft.com","azure.com","azure.microsoft.com","bankofamerica.com","chase.com","citibank.com","costco.com","coupang.com","dailymail.co.uk","discover.com","eluniversal.com.mx","etrade.com","expedia.com","fidelity.com","hindustantimes.com","hm.com","homedepot.com","hotels.com","hotstar.com","ibm.com","lanacion.com.ar","learn.microsoft.com","lg.com","linode.com","lloydsbank.com","lowes.com","minecraft.net","nab.com.au","news.com.au","nike.com","oracle.com","playstation.com","riotgames.com","rockstargames.com","salesforce.com","samsung.com","schwab.com","scotiabank.com","telegraph.co.uk","timesofindia.com","usbank.com","vanguard.com","voot.com","wellsfargo.com","zara.com"], "cdn"),
  bulkProfile("cdn-akamai-auto-2", ["accuweather.com","agoda.com","ana.co.jp","apartments.com","audi.com","autotrader.com","carmax.com","ctrip.com","drugs.com","easyjet.com","edmunds.com","everydayhealth.com","fda.gov","godaddy.com","hilton.com","honda.com","huaweicloud.com","ihg.com","imf.org","informatica.com","jal.co.jp","kbb.com","lequipe.fr","mailchimp.com","marriott.com","mayoclinic.org","mulesoft.com","mysql.com","nba.com","orbitz.com","pingidentity.com","rackspace.com","rottentomatoes.com","skysports.com","southwest.com","sparknotes.com","splunk.com","tableau.com","tesla.com","tibco.com","trip.com","trivago.com","volkswagen.com","weather.com","zozo.jp"], "cdn"),
];

// --- Cloudflare 分发站点 (272 个域名) ---
export const CDN_CLOUDFLARE_BULK_PROFILES: SiteProfile[] = [
  bulkProfile("cdn-cf-proxy-auto-1", ["ansible.com","asana.com","axios.com","basecamp.com","character.ai","codepen.io","codesandbox.io","confluence.com","copy.ai","crunchyroll.com","dba.stackexchange.com","devdocs.io","digitalocean.com","economist.com","ecosia.org","funimation.com","gmarket.co.kr","ikea.com","jasper.ai","jsfiddle.net","lazada.com","linear.app","mathoverflow.net","monday.com","navertv.com","obsidian.md","phind.com","pixiv.net","politico.com","postman.com","quora.com","readthedocs.io","render.com","replit.com","roku.com","scroll.in","searx.org","shein.com","sourceforge.net","swagger.io","theatlantic.com","timesofisrael.com","travis-ci.com","unix.stackexchange.com","vkontakte.ru","vultr.com","wayfair.com","wired.com","writesonic.com","you.com"], "cdn"),
  bulkProfile("cdn-cf-proxy-auto-2", ["barclays.co.uk","clevelandclinic.org","codecademy.com","codewars.com","commbank.com.au","congress.gov","datacamp.com","dbs.com.sg","dice.com","edx.org","exercism.org","fortnite.com","freecodecamp.org","gamedev.stackexchange.com","gamepedia.com","gamespot.com","glassdoor.com","hackerrank.com","hopkinsmedicine.org","icicibank.com","jobsdb.com","jobstreet.com","king.com","kotaku.com","kraken.com","leetcode.com","medscape.com","nih.gov","nintendo.com","patient.info","paytm.com","phonepe.com","pluralsight.com","priceline.com","reed.co.uk","rxlist.com","ryanair.com","seek.com.au","simplyhired.com","square-enix-games.com","tex.stackexchange.com","truist.com","twitchtracker.com","udacity.com","udemy.com","verywellhealth.com","webmd.com","who.int","worldbank.org","ziprecruiter.com"], "cdn"),
  bulkProfile("cdn-cf-proxy-auto-3", ["99.co","allrecipes.com","ashleymadison.com","backblaze.com","cambridge.org","cars.com","carvana.com","deliveroo.co.uk","dictionary.com","discogs.com","doordash.com","eharmony.com","fifa.com","filen.io","genius.com","gizmodo.com","grindr.com","hyundai.com","icedrive.net","idrive.com","investopedia.com","just-eat.co.uk","kia.com","letterboxd.com","lifehacker.com","mashable.com","match.com","mediafire.com","mercari.com","merriam-webster.com","metacritic.com","nhl.com","oecd.org","okcupid.com","onlyfans.com","patreon.com","pof.com","propertyguru.com.sg","sendgb.com","sync.com","tabelog.com","thesaurus.com","timeanddate.com","tinyurl.com","tresorit.com","tunein.com","ubereats.com","zenn.dev","zoopla.co.uk","zoosk.com"], "cdn"),
  bulkProfile("cdn-cf-proxy-auto-4", ["alpinejs.dev","anaconda.com","auth0.com","backbonejs.org","bitrise.io","buff.ly","bun.sh","capacitorjs.com","celigo.com","change.org","chartjs.org","constantcontact.com","d3js.org","denodo.com","electronjs.org","expo.dev","fiverr.com","groupon.com","highcharts.com","hubspot.com","indiegogo.com","influxdata.com","ionicframework.com","is.gd","kickstarter.com","linuxfoundation.org","make.com","neo4j.com","nim-lang.org","nodejs.org","observablehq.com","okta.com","opensource.org","pandas.pydata.org","preactjs.com","prometheus.io","qwik.dev","rabbitmq.com","racket-lang.org","redis.io","scala-lang.org","snaplogic.com","solidjs.com","stenciljs.com","toptal.com","traefik.io","tyk.io","ubuntu.com","upwork.com","webassembly.org"], "cdn"),
  bulkProfile("cdn-cf-proxy-auto-5", ["9gag.com","a2hosting.com","acquia.com","aruba.it","bluehost.com","brainly.com","brilliant.org","cliffsnotes.com","coursehero.com","dreamhost.com","dynadot.com","hemingwayapp.com","hostgator.com","hover.com","inmotionhosting.com","italki.com","kinsta.com","leadstories.com","masterclass.com","matplotlib.org","memrise.com","namecheap.com","namesilo.com","numpy.org","politifact.com","preply.com","quizlet.com","rosettastone.com","scaleway.com","scribbr.com","skillshare.com","snopes.com","studocu.com","truthorfiction.com","tvtropes.org","upcloud.com","upworthy.com","vivaldi.com","wikitravel.org","wpengine.com"], "cdn"),
];

// --- Fastly 分发站点 (37 个域名) ---
export const CDN_FASTLY_BULK_PROFILES: SiteProfile[] = [
  bulkProfile("cdn-fastly-auto", ["abema.tv","ameblo.jp","businessinsider.com","corriere.it","delish.com","elixir-lang.org","fastlane.tools","flywheel.com","forbes.com","freelancer.com","gazzetta.it","gov.uk","iheart.com","julialang.org","jupyter.org","meetup.com","newrelic.com","peacocktv.com","reference.com","ruby-lang.org","rubygems.org","rust-lang.org","scikit-learn.org","sfgate.com","theathletic.com","threejs.org","typescriptlang.org","vega.github.io"], "cdn"),
];

// --- Varnish 缓存层站点 (61 个域名) ---
export const CDN_VARNISH_BULK_PROFILES: SiteProfile[] = [
  bulkProfile("cdn-varnish-auto-1", ["apache.org","appletvplus.com","bandcamp.com","bleacherreport.com","boomi.com","buzzfeed.com","cargurus.com","cassandra.apache.org","cncf.io","cookpad.com","echarts.apache.org","elastic.co","foxsports.com","freebsd.org","gentoo.org","globo.com","grubhub.com","haaretz.com","huffpost.com","independent.co.uk","jenkins.io","kayak.com","last.fm","lemonde.fr","livejournal.com","marca.com","mlb.com","newsweek.com","nfl.com","ocaml.org","paramountplus.com","pcgamer.com","perl.org","postgresql.org","psychologytoday.com","python.org","remix.run","retty.me","rightmove.co.uk","smh.com.au","softwareag.com","sqlservercentral.com","superset.apache.org","tasty.co","theverge.com","time.com","viator.com","vox.com","yomiuri.co.jp","zumper.com"], "cdn"),
  bulkProfile("cdn-varnish-auto-2", ["fullfact.org","gandi.net","opera.com","pantheon.io","pytorch.org","squarespace.com","sqspcdn.com","squarespace-cdn.com"], "cdn"),
];

// --- BunnyCDN 站点 (3 个域名) ---
export const CDN_BUNNY_BULK_PROFILES: SiteProfile[] = [
  bulkProfile("cdn-bunny-auto", ["packagist.org","php.net","urbandictionary.com"], "cdn"),
];

// --- 未检测到 CDN 但属于高风险的站点 ---
export const CDN_UNKNOWN_BULK_PROFILES: SiteProfile[] = [
  bulkProfile("unknown-auto-1", ["11st.co.kr","360.cn","abc.net.au","about.google","ads.google.com","aliexpress.ru","aliyun.com","arstechnica.com","asahi.com","bild.de","blog.google","chicagotribune.com","cloud.google.com","codeproject.com","csdn.net","daum.net","developers.google.com","douyin.com","dynamics.microsoft.com","elmundo.es","elpais.com","firebase.google.com","flipkart.com","huawei.com","jd.com","khan.co.kr","lefigaro.fr","mercadolibre.com","ndtv.com","nuget.org","ozon.ru","people.com.cn","play.google.com","powerbi.microsoft.com","shopee.com","sogou.com","spiegel.de","support.microsoft.com","taobao.com","techcommunity.microsoft.com","techcrunch.com","tmall.com","usatoday.com","visualstudio.microsoft.com","weibo.com","wildberries.ru","xinhuanet.com","yahoo.co.jp","zeit.de","zhihu.com"], "search"),
  bulkProfile("unknown-auto-2", ["bard.ai","battle.net","blizzard.com","callofduty.com","douban.com","ea.com","eurogamer.net","evernote.com","fc2.com","glitch.com","hatena.ne.jp","heroku.com","ign.com","imgur.com","insomnia.rest","iqiyi.com","jiocinema.com","kagi.com","kakao.com","khanacademy.org","kommersant.ru","kuaishou.com","kubernetes.io","lucid.app","mail.ru","meituan.com","mgtv.com","mixi.jp","myspace.com","nate.com","ncsoft.com","netlify.com","netmarble.com","ok.ru","pinduoduo.com","polygon.com","qq.com","qwant.com","rbc.ru","rt.com","sling.com","startpage.com","terraform.io","toutiao.com","tv.naver.com","vercel.com","w3schools.com","wechat.com","xiaohongshu.com","youku.com"], "social"),
  bulkProfile("unknown-auto-3", ["51job.com","aa.com","anz.com.au","bandainamcoent.com","bugs.co.kr","capcom.com","carbonite.com","cbssports.com","genie.co.kr","hh.ru","hyatt.com","idealista.com","immobiliare.it","jobkorea.co.kr","koofr.eu","kugou.com","kuwo.cn","magicbricks.com","melon.com","mercedes-benz.com","music.youtube.com","nasa.gov","natwest.com","naukri.com","netease.com","nextcloud.com","nhs.uk","nianticlabs.com","ocbc.com","owncloud.com","pcloud.com","proton.me","psycom.net","qqmusic.com","rbcroyalbank.com","saramin.co.kr","sbi.co.in","seafile.com","sega.com","ssa.gov","subaru.com","superjob.ru","suumo.jp","td.com","uob.com.sg","wargaming.net","wasabi.com","weather.gov","whitehouse.gov","zhaopin.com"], "knowledge"),
  bulkProfile("unknown-auto-4", ["4travel.jp","adultfriendfinder.com","ameba.jp","answers.com","apigee.com","biglobe.ne.jp","bit.ly","bumble.com","cnet.com","coffeemeetsbagel.com","confluent.io","ele.me","envoyproxy.io","foodnetwork.com","goo.gl","goo.ne.jp","grafana.com","gurunavi.com","haproxy.org","hinge.co","hotpepper.jp","infoseek.co.jp","jugem.jp","livedoor.biz","livingsocial.com","looker.com","mariadb.org","nginx.com","openweathermap.org","ow.ly","oxfordlearnersdictionaries.com","powerbi.com","rakuten.com","seesaa.net","sports.yahoo.com","sqlite.org","teratail.com","timescale.com","vice.com","wikibooks.org","wikihow.com","wikiversity.org","wiktionary.org","wolframalpha.com","wunderground.com","yogiyo.co.kr","zdnet.com","zomato.com"], "knowledge"),
  bulkProfile("unknown-auto-5", ["alpinelinux.org","angular.io","apexcharts.com","archlinux.org","astro.build","babylonjs.com","centos.org","chromium.org","dart.dev","debian.org","deno.land","emberjs.com","erlang.org","exoscale.com","fedoraproject.org","flutter.dev","fsf.org","gatsbyjs.com","gnu.org","golang.org","haskell.org","hetzner.com","htmx.org","kernel.org","lit.dev","netbsd.org","nextjs.org","nuxt.com","openbsd.org","opencontainers.org","opensuse.org","ovh.com","ovhcloud.com","plotly.com","porkbun.com","react.dev","reactnative.dev","rockylinux.org","scipy.org","sfconservancy.org","siteground.com","svelte.dev","swift.org","talend.com","tauri.app","tensorflow.org","vuejs.org","webkit.org","webkitgtk.org","ziglang.org"], "developer"),
  bulkProfile("unknown-auto-6", ["airtel.in","alibabacloud.com","au.com","creativelive.com","docomo.ne.jp","factcheck.org","iij.ad.jp","ionos.com","jdcloud.com","jio.com","kddi.com","kt.com","navercloud.com","ntt.com","qcloud.com","shmoop.com","sktelecom.com","socratic.org","softbank.jp","theonion.com","torproject.org"], "developer"),
];

// ====================================================================
// 聚合导出
// ====================================================================

export const BULK_SITE_PROFILES: SiteProfile[] = [
  ...CDN_BULK_PROFILES,
  ...PLATFORM_BULK_PROFILES,
  ...US_TOP_PROFILES,
  ...CN_TOP_PROFILES,
  ...JP_TOP_PROFILES,
  ...KR_TOP_PROFILES,
  ...IN_TOP_PROFILES,
  ...EU_TOP_PROFILES,
  ...SEA_TOP_PROFILES,
  ...LATAM_TOP_PROFILES,
  ...RU_TOP_PROFILES,
  ...ME_TOP_PROFILES,
  ...EDU_PROFILES,
  ...GOV_PROFILES,
  ...HEALTH_PROFILES,
  ...DEV_PROFILES,
  ...GLOBAL_PLATFORM_PROFILES,
  // 第 6 层：CDN 提供商自动发现（来自 Neuvillette Analyzer）
  ...CDN_CLOUDFRONT_BULK_PROFILES,
  ...CDN_AKAMAI_BULK_PROFILES,
  ...CDN_CLOUDFLARE_BULK_PROFILES,
  ...CDN_FASTLY_BULK_PROFILES,
  ...CDN_VARNISH_BULK_PROFILES,
  ...CDN_BUNNY_BULK_PROFILES,
  ...CDN_UNKNOWN_BULK_PROFILES,
];
