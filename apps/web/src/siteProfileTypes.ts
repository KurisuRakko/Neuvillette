/**
 * siteProfileTypes — 站点 profile 核心类型定义。
 *
 * 从 siteProfiles.ts 提取，避免 siteProfiles.ts ↔ siteProfilesData.ts 循环导入。
 */
import type { ScramjetFlags } from "@mercuryworkshop/scramjet";

/** 站点分类 */
export type SiteCategory =
  | "video"
  | "social"
  | "archive"
  | "cdn"
  | "search"
  | "developer"
  | "knowledge"
  | "commerce"
  | "ai"
  | "forum"
  | "email"
  | "messaging"
  | "music"
  | "gaming"
  | "finance"
  | "maps"
  | "news"
  | "productivity"
  | "storage"
  | "design"
  | "travel"
  | "jobs"
  | "publishing";

/** 针对特定站点的 HTTP 请求头微调，减少 bot 检测概率 */
export interface SiteHeaderProfile {
  /** 禁用 Sec-CH-UA-* Client Hints（某些 DataDome/PerimeterX 站点会检测这些头） */
  disableClientHints?: boolean;
  /** 使用特定的 Accept-Language（覆盖全局设置） */
  acceptLanguage?: "en-US" | "zh-CN" | "browser" | "none";
  /** 使用特定 Accept 头（如 Google APIs 需要 application/json 等） */
  acceptOverride?: string;
  /** 强制添加 Origin 头（某些 API 需要） */
  forceOrigin?: boolean;
  /** 禁用 Origin/Referer 重写（对于明确检查 Referer 的站点） */
  disableOriginRefererRewrite?: boolean;
  /** 移除所有 Sec-Fetch 头（某些旧版 WAF 可能误判） */
  disableSecFetch?: boolean;
  /** 设置特定的 Referer（目标站点要求特定 referrer） */
  refererOverride?: string;
}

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
  /** 请求头配置文件：减少被目标站点 bot 检测的概率 */
  headerProfile?: SiteHeaderProfile;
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
