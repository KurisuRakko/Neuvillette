import dns from "node:dns";
import type {
  LookupAddress,
  LookupAllOptions,
  LookupOptions
} from "node:dns";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import type { AppConfig } from "../types.js";

const BLOCKED_HOSTNAMES = new Set(["localhost"]);
export const SECURITY_LEVEL_UNSUPPORTED_CODE = "security_level_unsupported";
export const DEFAULT_PROXY_SECURITY_BLOCKED_HOSTS = [
  "theepochtimes.com",
  "*.theepochtimes.com",
  "epochtimes.com",
  "*.epochtimes.com",
  "dajiyuan",
  "*.dajiyuan",
  "dajiyuan.com",
  "*.dajiyuan.com",
  "dajiyuan.org",
  "*.dajiyuan.org",
  "dajiyuan.net",
  "*.dajiyuan.net",
  "falundafa.org",
  "*.falundafa.org",
  "falungong.org",
  "*.falungong.org",
  "faluninfo.net",
  "*.faluninfo.net",
  "falunhr.org",
  "*.falunhr.org",
  "minghui.org",
  "*.minghui.org",
  "ntdtv.com",
  "*.ntdtv.com"
] as const;

export class ProxySecurityBlockedError extends RangeError {
  code = SECURITY_LEVEL_UNSUPPORTED_CODE;

  constructor(hostname: string) {
    super(`安全级别不支持: ${normalizeHostname(hostname)}`);
  }
}

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[(.*)\]$/, "$1").replace(/\.$/, "").toLowerCase();
}

function normalizeHostPattern(pattern: string): string {
  return pattern.trim().replace(/\.$/, "").toLowerCase();
}

export function effectiveProxySecurityBlockedHosts(config: AppConfig): string[] {
  const hosts = [
    ...DEFAULT_PROXY_SECURITY_BLOCKED_HOSTS,
    ...config.proxySecurityBlockedHosts
  ].map(normalizeHostPattern).filter(Boolean);

  return [...new Set(hosts)];
}

function hostMatchesPattern(host: string, pattern: string): boolean {
  if (pattern === "*") return true;
  if (pattern.startsWith("*.")) {
    const suffix = pattern.slice(2);
    return host !== suffix && host.endsWith(`.${suffix}`);
  }
  return host === pattern;
}

function assertAllowedHost(hostname: string, config: AppConfig): void {
  const host = normalizeHostname(hostname);
  const allowed = config.proxyAllowedHosts.some((pattern) =>
    hostMatchesPattern(host, pattern)
  );

  if (!allowed) {
    throw new RangeError("Host is not in PROXY_ALLOWED_HOSTS");
  }
}

function assertNotSecurityBlockedHost(hostname: string, config: AppConfig): void {
  const host = normalizeHostname(hostname);
  const blocked = effectiveProxySecurityBlockedHosts(config).some((pattern) =>
    hostMatchesPattern(host, pattern)
  );

  if (blocked) {
    throw new ProxySecurityBlockedError(host);
  }
}

function parseIpAddress(hostname: string): ipaddr.IPv4 | ipaddr.IPv6 | null {
  const host = normalizeHostname(hostname);
  if (!ipaddr.isValid(host)) return null;

  const parsed = ipaddr.parse(host);
  if (parsed.kind() === "ipv6") {
    const ipv6 = parsed as ipaddr.IPv6;
    if (ipv6.isIPv4MappedAddress()) {
      return ipv6.toIPv4Address();
    }
  }

  return parsed;
}

export function assertPublicIpAddress(address: string): void {
  const parsed = parseIpAddress(address);
  if (!parsed) return;

  // 只允许公网 unicast；private、loopback、linkLocal、metadata 等都自然被挡住。
  if (parsed.range() !== "unicast") {
    throw new RangeError("Destination IP range is not allowed");
  }
}

export function normalizeProxyUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new RangeError("URL is required");

  const candidate = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  return new URL(candidate);
}

export function assertProxyUrlAllowed(url: URL, config: AppConfig): void {
  // 允许 HTTP、HTTPS 以及 WebSocket 协议（ws/wss 用于代理 WebSocket 连接）
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) {
    throw new RangeError("Only http, https, ws, and wss destinations are allowed");
  }

  if (url.username || url.password) {
    throw new RangeError("URL credentials are not allowed");
  }

  const host = normalizeHostname(url.hostname);
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost")) {
    throw new RangeError("Localhost destinations are not allowed");
  }

  // 安全级别拦截必须在服务端完成，避免前端绕过后直接走 Bare 出站。
  assertNotSecurityBlockedHost(host, config);
  assertAllowedHost(host, config);
  assertPublicIpAddress(host);
}

export function validateProxyInput(input: string, config: AppConfig): URL {
  const url = normalizeProxyUrl(input);
  assertProxyUrlAllowed(url, config);
  return url;
}

export function assertBareRemoteAllowed(remote: URL, config: AppConfig): void {
  assertProxyUrlAllowed(remote, config);
}

// DNS 缓存：减少对同一主机名的重复 DNS 查询延迟。
// TTL 设为 60 秒，在安全性和性能之间取得平衡。
// 最大容量限制防止在大量不同主机名访问时无限增长。
const dnsCache = new Map<string, { records: dns.LookupAddress[]; expiresAt: number }>();
const DNS_CACHE_TTL_MS = 60_000;
const DNS_CACHE_MAX_SIZE = 1000;

function getCachedDns(hostname: string): dns.LookupAddress[] | null {
  const entry = dnsCache.get(hostname);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    dnsCache.delete(hostname);
    return null;
  }
  return entry.records;
}

function setCachedDns(hostname: string, records: dns.LookupAddress[]): void {
  // 超过容量上限时，移除最早插入的条目（Map 维护插入顺序）
  if (dnsCache.size >= DNS_CACHE_MAX_SIZE) {
    const oldest = dnsCache.keys().next().value;
    if (oldest) dnsCache.delete(oldest);
  }
  dnsCache.set(hostname, { records, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
}

/** 定期清理过期的 DNS 缓存条目，防止在达到容量上限前积累过期数据 */
export function startDnsCacheCleanup(intervalMs = 60_000): NodeJS.Timeout {
  return setInterval(() => {
    const now = Date.now();
    for (const [hostname, entry] of dnsCache) {
      if (now > entry.expiresAt) {
        dnsCache.delete(hostname);
      }
    }
  }, intervalMs).unref();
}

export async function resolveAndValidateHostname(
  hostname: string
): Promise<void> {
  const directIp = parseIpAddress(hostname);
  if (directIp) {
    assertPublicIpAddress(hostname);
    return;
  }

  const cached = getCachedDns(hostname);
  if (cached) {
    for (const record of cached) {
      assertPublicIpAddress(record.address);
    }
    return;
  }

  // 首先尝试系统 DNS 解析（getaddrinfo，速度快且尊重系统配置）
  try {
    const records = await dns.promises.lookup(hostname, { all: true });
    setCachedDns(hostname, records);
    for (const record of records) {
      assertPublicIpAddress(record.address);
    }
    return;
  } catch (primaryError) {
    // 系统解析器对某些 TLD（如 .ne.jp、某些 ccTLD）可能失败；
    // 回退到直接 DNS 协议解析（dns.resolve，绕过系统 hosts/nsswitch）
    try {
      const addresses = await dns.promises.resolve(hostname, "A");
      if (!addresses || addresses.length === 0) {
        throw primaryError;
      }
      const records: dns.LookupAddress[] = addresses.map((addr) => ({
        address: addr,
        family: 4,
      }));
      // 也尝试 AAAA 记录（IPv6）
      try {
        const aaaaRecords = await dns.promises.resolve(hostname, "AAAA");
        for (const addr of aaaaRecords) {
          records.push({ address: addr, family: 6 });
        }
      } catch {
        // IPv6 不是必需的
      }
      setCachedDns(hostname, records);
      for (const record of records) {
        assertPublicIpAddress(record.address);
      }
      return;
    } catch {
      throw primaryError;
    }
  }
}

export function formatProxyValidationError(
  error: unknown,
  hostname?: string
): string {
  if (isProxySecurityBlockedError(error)) {
    return "安全级别不支持";
  }

  const maybeDnsError = error as NodeJS.ErrnoException | undefined;
  if (maybeDnsError?.code === "ENOTFOUND") {
    return hostname
      ? `Cannot resolve host: ${hostname}`
      : "Cannot resolve destination host";
  }

  if (maybeDnsError?.code === "EAI_AGAIN") {
    return hostname
      ? `DNS lookup timed out for host: ${hostname}`
      : "DNS lookup timed out";
  }

  return error instanceof Error ? error.message : "Invalid URL";
}

export function isProxySecurityBlockedError(
  error: unknown
): error is ProxySecurityBlockedError {
  return (
    error instanceof ProxySecurityBlockedError ||
    (typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === SECURITY_LEVEL_UNSUPPORTED_CODE)
  );
}

type SafeLookupOptions = LookupOptions | number;
type SafeLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string,
  family: number
) => void;
type SafeLookupAllCallback = (
  err: NodeJS.ErrnoException | null,
  addresses: LookupAddress[]
) => void;

function normalizeLookupOptions(options: SafeLookupOptions): LookupOptions {
  return typeof options === "number" ? { family: options } : options || {};
}

function normalizeLookupRecord(record: LookupAddress | string): LookupAddress {
  if (typeof record === "string") {
    return { address: record, family: isIP(record) };
  }

  return record;
}

function failLookup(
  callback: SafeLookupCallback,
  options: LookupOptions,
  error: NodeJS.ErrnoException
): void {
  if (options.all) {
    (callback as unknown as SafeLookupAllCallback)(error, []);
    return;
  }

  callback(error, "0.0.0.0", 4);
}

export function createSafeLookup(config: AppConfig) {
  return function safeLookup(
    hostname: string,
    options: SafeLookupOptions,
    callback: SafeLookupCallback
  ): void {
    const lookupOptions = normalizeLookupOptions(options);

    try {
      assertNotSecurityBlockedHost(hostname, config);
      assertAllowedHost(hostname, config);
      assertPublicIpAddress(hostname);
    } catch (error) {
      failLookup(callback, lookupOptions, error as NodeJS.ErrnoException);
      return;
    }

    // 命中 DNS 缓存则直接返回，跳过真实的 DNS 查询
    const cached = getCachedDns(hostname);
    if (cached) {
      const normalizedRecords = cached.map(normalizeLookupRecord);
      try {
        for (const record of normalizedRecords) {
          assertPublicIpAddress(record.address);
        }
      } catch (guardError) {
        failLookup(callback, lookupOptions, guardError as NodeJS.ErrnoException);
        return;
      }
      deliverLookupResult(callback, lookupOptions, normalizedRecords);
      return;
    }

    dns.lookup(hostname, { ...lookupOptions, all: true } as LookupAllOptions, (error, records) => {
      if (error) {
        failLookup(callback, lookupOptions, error);
        return;
      }

      const normalizedRecords = records.map(normalizeLookupRecord);
      // 将 DNS 结果写入缓存供后续请求复用
      setCachedDns(hostname, records);

      try {
        for (const record of normalizedRecords) {
          assertPublicIpAddress(record.address);
        }
      } catch (guardError) {
        failLookup(callback, lookupOptions, guardError as NodeJS.ErrnoException);
        return;
      }

      deliverLookupResult(callback, lookupOptions, normalizedRecords);
    });
  };
}

function deliverLookupResult(
  callback: SafeLookupCallback,
  lookupOptions: LookupOptions,
  normalizedRecords: LookupAddress[]
): void {
  if (lookupOptions.all) {
    (callback as unknown as SafeLookupAllCallback)(null, normalizedRecords);
    return;
  }

  const family = lookupOptions.family || 0;
  const selected =
    normalizedRecords.find((record) => !family || record.family === family) ||
    normalizedRecords[0];

  if (!selected) {
    callback(new Error("No DNS records found"), "0.0.0.0", 4);
    return;
  }

  callback(null, selected.address, selected.family);
}
