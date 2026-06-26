/**
 * wafCookieStore — WAF 挑战 Cookie 跨导航持久化。
 *
 * 代理的核心兼容性问题之一：当目标站点通过 WAF（Cloudflare、Akamai等）
 * 的 JavaScript/Cookie 挑战后，返回的验证 Cookie（__cf_bm、cf_clearance、
 * ak_bmsc 等）在下次导航时丢失，导致每次页面加载都重新触发挑战。
 *
 * 本模块在 Service Worker 层维护一个按域名索引的 Cookie 存储，
 * 持久化到 IndexedDB：
 *   1. 提取响应中的 WAF 相关 Set-Cookie
 *   2. 按目标域名存储到 IndexedDB
 *   3. 在后续请求中自动注入存储的 Cookie
 *   4. 支持 Cookie 过期检查
 */

// WAF/CAPTCHA 相关的 Cookie 名称模式
const WAF_COOKIE_PATTERNS = [
  // Cloudflare
  "__cf_bm",        // Cloudflare Bot Management
  "cf_clearance",   // Cloudflare 挑战通过后的通行 Cookie
  "cf_chl_rc_m",    // Cloudflare Challenge
  "cf_chl_rc_ni",   // Cloudflare Challenge
  "cf_chl_2",       // Cloudflare Challenge
  "cf_chl_seq_",    // Cloudflare Challenge sequence
  // Akamai
  "ak_bmsc",        // Akamai Bot Manager Session Cookie
  "bm_sz",          // Akamai Bot Manager 大小参数
  "_abck",          // Akamai Bot Cookie Key
  "akavpau_",       // Akamai 验证
  // Imperva/Incapsula
  "visid_incap_",   // Incapsula 访客 ID
  "incap_ses_",     // Incapsula 会话
  "nlbi_",          // Incapsula 负载均衡
  "reese84",        // Incapsula 高级防护
  // PerimeterX/HUMAN
  "_px",            // PerimeterX cookie 前缀
  "_px3",           // PerimeterX v3
  "pxcts",          // PerimeterX 跨站
  // DataDome
  "datadome",       // DataDome 检测
  // Radware
  "radware_",       // Radware session
  // Fortinet
  "FORTIWAFSID",    // Fortinet FortiWeb Session ID
  // Citrix
  "ns_af",          // Citrix NetScaler
  "NSC_",           // Citrix NetScaler
  // F5
  "f5_cspm",        // F5 CSPM
  "BIGipServer",    // F5 BIG-IP 持久性
  // ShieldSquare
  "_ss_",           // ShieldSquare
  // Kasada
  "__kdt",          // Kasada Detection Token
];

const DB_NAME = "neuvillette-waf-cookies";
const DB_VERSION = 1;
const STORE_NAME = "wafCookiesByDomain";
const COOKIE_FLUSH_INTERVAL_MS = 5000;

interface CookieEntry {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number | null; // Unix timestamp ms, null = session
  maxAge: number | null;  // seconds
  secure: boolean;
  httpOnly: boolean;
  sameSite: string;
  storedAt: number;
}

interface CookieStorage {
  [domain: string]: CookieEntry[];
}

/**
 * 解析 Set-Cookie 头部字符串
 */
function parseSetCookie(setCookieValue: string): CookieEntry | null {
  const parts = setCookieValue.split(";").map((p) => p.trim());
  const [nameValue, ...attributeParts] = parts;
  const eqIndex = nameValue.indexOf("=");
  if (eqIndex === -1) return null;

  const name = nameValue.slice(0, eqIndex).trim();
  const value = nameValue.slice(eqIndex + 1).trim();

  let expires: number | null = null;
  let maxAge: number | null = null;
  let domain = "";
  let path = "/";
  let secure = false;
  let httpOnly = false;
  let sameSite = "Lax";

  for (const attr of attributeParts) {
    const lower = attr.toLowerCase();
    if (lower.startsWith("expires=")) {
      const dateStr = attr.slice("expires=".length);
      const parsed = Date.parse(dateStr);
      if (!isNaN(parsed)) expires = parsed;
    } else if (lower.startsWith("max-age=")) {
      const val = parseInt(attr.slice("max-age=".length), 10);
      if (!isNaN(val)) maxAge = val;
    } else if (lower.startsWith("domain=")) {
      domain = attr.slice("domain=".length).replace(/^\./, "");
    } else if (lower.startsWith("path=")) {
      path = attr.slice("path=".length) || "/";
    } else if (lower === "secure") {
      secure = true;
    } else if (lower === "httponly") {
      httpOnly = true;
    } else if (lower.startsWith("samesite=")) {
      sameSite = attr.slice("samesite=".length).trim();
    }
  }

  return {
    name,
    value,
    domain: domain.toLowerCase(),
    path,
    expires,
    maxAge,
    secure,
    httpOnly,
    sameSite,
    storedAt: Date.now(),
  };
}

function isWafCookie(name: string): boolean {
  return WAF_COOKIE_PATTERNS.some((pattern) =>
    name.toLowerCase().startsWith(pattern.toLowerCase()) ||
    name.toLowerCase() === pattern.toLowerCase()
  );
}

function cookieEntryToHeader(entry: CookieEntry): string {
  return `${entry.name}=${entry.value}`;
}

/**
 * 检查 Cookie 是否过期
 */
function isCookieExpired(entry: CookieEntry): boolean {
  if (entry.expires && Date.now() > entry.expires) return true;
  if (entry.maxAge !== null) {
    const expiryFromMaxAge = entry.storedAt + entry.maxAge * 1000;
    if (Date.now() > expiryFromMaxAge) return true;
  }
  return false;
}

/**
 * Service Worker 内可用的 WAF Cookie 持久化存储。
 * 维护一个 domain → CookieEntry[] 的内存缓存，
 * 通过 IndexedDB 进行跨导航持久化。
 */
export class WafCookieStore {
  private cookies: CookieStorage = {};
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  /** 初始化：从 IndexedDB 加载持久化的 Cookie */
  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.loadFromDB();
    await this.initPromise;
    this.initialized = true;
    this.initPromise = null;

    // 定期刷新到 IndexedDB
    this.flushTimer = setInterval(() => {
      this.flushToDB();
    }, COOKIE_FLUSH_INTERVAL_MS);
  }

  /** 销毁：刷新并清理定时器 */
  destroy(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.flushToDB();
  }

  /**
   * 从响应中提取 WAF Cookie 并存储
   * @param domain - 目标站点域名
   * @param setCookieHeaders - 响应中的 Set-Cookie 头值列表
   */
  async absorbResponse(domain: string, setCookieHeaders: string[]): Promise<void> {
    if (!this.initialized) await this.init();

    const key = domain.toLowerCase();
    let stored = this.cookies[key] || [];

    for (const rawCookie of setCookieHeaders) {
      const entry = parseSetCookie(rawCookie);
      if (!entry) continue;

      // 只存储 WAF 相关的 Cookie
      if (!isWafCookie(entry.name)) continue;

      // 过期检查
      if (isCookieExpired(entry)) continue;

      // 更新现有 Cookie 或添加新 Cookie
      const existingIndex = stored.findIndex((c) => c.name === entry.name);
      if (existingIndex >= 0) {
        stored[existingIndex] = entry;
      } else {
        stored.push(entry);
      }
    }

    // 清理过期 Cookie
    stored = stored.filter((c) => !isCookieExpired(c));

    this.cookies[key] = stored;
  }

  /**
   * 获取指定域名的 WAF Cookie，格式化为 Cookie 请求头值
   * @param domain - 目标站点域名
   * @returns Cookie 头字符串（如 "name1=val1; name2=val2"）
   */
  async getCookieHeader(domain: string): Promise<string | null> {
    if (!this.initialized) await this.init();

    const key = domain.toLowerCase();
    const stored = this.cookies[key] || [];

    // 清理过期 Cookie
    const valid = stored.filter((c) => !isCookieExpired(c));
    if (valid.length !== stored.length) {
      this.cookies[key] = valid;
    }

    if (valid.length === 0) return null;

    return valid.map(cookieEntryToHeader).join("; ");
  }

  /**
   * 清除指定域名的所有 Cookie
   */
  async clearDomain(domain: string): Promise<void> {
    if (!this.initialized) await this.init();
    delete this.cookies[domain.toLowerCase()];
  }

  /**
   * 清除所有 Cookie
   */
  async clear(): Promise<void> {
    if (!this.initialized) await this.init();
    this.cookies = {};
    await this.deleteDB();
  }

  // ========== IndexedDB 持久化 ==========

  private openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = (event) => {
        resolve((event.target as IDBOpenDBRequest).result);
      };
      request.onerror = () => {
        reject(new Error("Failed to open WAF cookie database"));
      };
    });
  }

  private async loadFromDB(): Promise<void> {
    try {
      const db = await this.openDB();
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const allCookies = await new Promise<CookieStorage>((resolve) => {
        const result: CookieStorage = {};
        const request = store.openCursor();
        request.onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
          if (cursor) {
            result[cursor.key as string] = cursor.value as CookieEntry[];
            cursor.continue();
          } else {
            resolve(result);
          }
        };
        request.onerror = () => resolve({});
      });

      // 清理过期 Cookie
      for (const [domain, entries] of Object.entries(allCookies)) {
        allCookies[domain] = entries.filter((c) => !isCookieExpired(c));
        if (allCookies[domain].length === 0) {
          delete allCookies[domain];
        }
      }

      this.cookies = allCookies;
      db.close();
    } catch {
      // IndexedDB 不可用（如隐私模式），使用纯内存存储
      this.cookies = {};
    }
  }

  private async flushToDB(): Promise<void> {
    if (Object.keys(this.cookies).length === 0) return;

    try {
      const db = await this.openDB();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);

      for (const [domain, entries] of Object.entries(this.cookies)) {
        if (entries.length > 0) {
          store.put(entries, domain);
        } else {
          store.delete(domain);
        }
      }

      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });

      db.close();
    } catch {
      // 静默失败
    }
  }

  private async deleteDB(): Promise<void> {
    try {
      const db = await this.openDB();
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      db.close();
    } catch {
      // 静默失败
    }
  }

  /** 获取调试信息 */
  getStats(): { domains: number; totalCookies: number } {
    let totalCookies = 0;
    for (const entries of Object.values(this.cookies)) {
      totalCookies += entries.length;
    }
    return { domains: Object.keys(this.cookies).length, totalCookies };
  }
}

/** 全局单例，供 transport 层和 SW 之间共享 */
let globalStore: WafCookieStore | null = null;

export function getWafCookieStore(): WafCookieStore {
  if (!globalStore) {
    globalStore = new WafCookieStore();
    globalStore.init().catch(() => {
      // IndexedDB 初始化失败，降级为纯内存模式
    });
  }
  return globalStore;
}
