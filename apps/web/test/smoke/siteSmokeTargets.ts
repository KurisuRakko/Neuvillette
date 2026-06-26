/**
 * siteSmokeTargets — 真实站点冒烟测试目标清单。
 *
 * 默认不跑真实站点（避免依赖外网），设置 SMOKE_COMPAT=1 后才执行。
 * 每个目标的验收标准：
 *   - 不无限刷新
 *   - 不静默白屏
 *   - 不出现未捕获 JS error 导致 shell 崩溃
 *   - 遇到 challenge/WAF/login wall 时必须展示结构化诊断或 toast
 *   - 不要求代理内通过验证码
 */

export type SiteSmokeTarget = {
  /** 可读标签 */
  label: string;
  /** 代理目标 URL */
  url: string;
  /** 预期最低要求：page_visible（页面可见）或 diagnostic_shown（结构化诊断/toast） */
  acceptance: "page_visible" | "diagnostic_shown" | "either";
  /** 已知可能遇到的障碍类型提示（用于日志） */
  knownBarriers?: string;
};

/**
 * 热门站点冒烟目标清单。
 * 按优先覆盖顺序排列：搜索引擎、内容平台、社交媒体、电商。
 * 所有站点必须为公开可访问页面，不需要登录。
 */
export const SITE_SMOKE_TARGETS: SiteSmokeTarget[] = [
  {
    label: "Google Search",
    url: "https://www.google.com/search?q=neuvillette",
    acceptance: "either",
    knownBarriers: "reCAPTCHA / Cloudflare challenge"
  },
  {
    label: "Bing",
    url: "https://www.bing.com/search?q=test",
    acceptance: "either",
    knownBarriers: "可能限流"
  },
  {
    label: "DuckDuckGo Lite",
    url: "https://lite.duckduckgo.com/lite/?q=test",
    acceptance: "page_visible",
    knownBarriers: "通常无风控"
  },
  {
    label: "YouTube public video",
    url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    acceptance: "either",
    knownBarriers: "Cloudflare challenge / 登录提示"
  },
  {
    label: "Reddit public page",
    url: "https://www.reddit.com/r/programming/",
    acceptance: "either",
    knownBarriers: "可能限流或要求登录"
  },
  {
    label: "GitHub repo page",
    url: "https://github.com/torvalds/linux",
    acceptance: "page_visible",
    knownBarriers: "通常无风控"
  },
  {
    label: "Wikipedia article",
    url: "https://en.wikipedia.org/wiki/Proxy_server",
    acceptance: "page_visible",
    knownBarriers: "通常无风控"
  },
  {
    label: "Stack Overflow question",
    url: "https://stackoverflow.com/questions/11227809/why-is-processing-a-sorted-array-faster-than-processing-an-unsorted-array",
    acceptance: "page_visible",
    knownBarriers: "通常无风控"
  },
  {
    label: "MDN page",
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Proxy_servers_and_tunneling",
    acceptance: "page_visible",
    knownBarriers: "通常无风控"
  },
  {
    label: "X public profile",
    url: "https://x.com/",
    acceptance: "either",
    knownBarriers: "Cloudflare challenge / 登录要求"
  },
  {
    label: "AO3 home",
    url: "https://archiveofourown.org/",
    acceptance: "page_visible",
    knownBarriers: "通常无风控，但可能 525 SSL 错误"
  },
  {
    label: "Twitch channel",
    url: "https://www.twitch.tv/",
    acceptance: "either",
    knownBarriers: "Cloudflare challenge"
  },
  {
    label: "Vimeo video",
    url: "https://vimeo.com/",
    acceptance: "either",
    knownBarriers: "可能限流"
  },
  {
    label: "ChatGPT landing",
    url: "https://chatgpt.com/",
    acceptance: "either",
    knownBarriers: "Cloudflare Turnstile"
  },
  {
    label: "Amazon search",
    url: "https://www.amazon.com/s?k=laptop",
    acceptance: "either",
    knownBarriers: "CloudFront WAF / 可能限流"
  },
  {
    label: "eBay search",
    url: "https://www.ebay.com/sch/i.html?_nkw=laptop",
    acceptance: "either",
    knownBarriers: "可能限流"
  }
];

export const SMOKE_COMPAT_ENV_KEY = "SMOKE_COMPAT";
export const shouldRunCompat = process.env[SMOKE_COMPAT_ENV_KEY] === "1";

/**
 * 验证站点冒烟结果是否满足最低验收标准。
 * 返回 null 表示通过，否则返回失败原因。
 */
export function validateSiteSmokeOutcome(params: {
  label: string;
  target: SiteSmokeTarget;
  frameVisible: boolean;
  diagnosticOrToastVisible: boolean;
  consoleErrors: string[];
}): string | null {
  const { label, target, frameVisible, diagnosticOrToastVisible, consoleErrors } = params;

  if (consoleErrors.length > 0) {
    return `${label}: 出现未捕获错误 — ${consoleErrors.join("; ")}`;
  }

  if (target.acceptance === "page_visible" && !frameVisible) {
    return `${label}: 需要页面可见但 iframe 为空`;
  }

  if (target.acceptance === "diagnostic_shown" && !diagnosticOrToastVisible) {
    return `${label}: 需要展示诊断但未触发`;
  }

  if (target.acceptance === "either" && !frameVisible && !diagnosticOrToastVisible) {
    return `${label}: 页面不可见且未展示诊断 — 可能静默失败`;
  }

  return null;
}
