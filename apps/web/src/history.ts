/**
 * history — 浏览历史持久化存储与检索。
 *
 * 提供 frecency（frequency + recency）排名的历史查询，
 * 支持在地址栏自动补全和历史列表中复用。
 */
import { domainLabel } from "./domainLabel";
import { readAdvancedCompatibilityPreference } from "./uiPreferences";

/** 历史记录条目 */
export type HistoryEntry = {
  url: string;
  title: string;
  visitedAt: number;
};

const HISTORY_STORAGE_KEY = "neuvillette_history";
const MAX_HISTORY_ENTRIES = 50;

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readHistory(): HistoryEntry[] {
  const storage = safeLocalStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e: unknown) =>
        e &&
        typeof e === "object" &&
        typeof (e as HistoryEntry).url === "string" &&
        typeof (e as HistoryEntry).visitedAt === "number"
    );
  } catch {
    return [];
  }
}

export function writeHistoryEntry(url: string, title?: string): void {
  const prefs = readAdvancedCompatibilityPreference();
  if (!prefs.saveHistory) return;
  const history = readHistory();
  const filtered = history.filter((e) => e.url !== url);
  filtered.unshift({
    url,
    title: title || domainLabel(url),
    visitedAt: Date.now(),
  });
  const trimmed = filtered.slice(0, MAX_HISTORY_ENTRIES);
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // localStorage 满了或被禁用，静默丢弃。
  }
}

/**
 * Frecency 排名：结合访问近度（recency）和字符串匹配度（frequency）。
 * 近期访问的优先，精确前缀匹配 > 子串匹配。
 */
export function rankHistoryEntries(
  entries: HistoryEntry[],
  query: string,
  limit = 6
): HistoryEntry[] {
  if (!query || query.length === 0) return [];
  const lower = query.toLowerCase();
  const now = Date.now();

  const scored = entries
    .filter((e) => {
      return (
        e.url.toLowerCase().includes(lower) ||
        e.title.toLowerCase().includes(lower)
      );
    })
    .map((e) => {
      const hoursAgo = (now - e.visitedAt) / (1000 * 60 * 60);
      const recencyScore = 1 / (1 + hoursAgo / 24); // 24h 内最高，逐渐衰减

      const urlLower = e.url.toLowerCase();
      const titleLower = e.title.toLowerCase();
      let matchScore = 0;
      if (urlLower.startsWith(lower)) matchScore = 3;
      else if (urlLower.includes(lower)) matchScore = 1.5;
      if (titleLower.startsWith(lower)) matchScore = Math.max(matchScore, 2);
      else if (titleLower.includes(lower)) matchScore = Math.max(matchScore, 1);

      return { entry: e, score: recencyScore + matchScore };
    })
    .filter((s) => s.score > 0);

  // 去重 URL
  const seen = new Set<string>();
  const deduped: typeof scored = [];
  for (const s of scored) {
    if (seen.has(s.entry.url)) continue;
    seen.add(s.entry.url);
    deduped.push(s);
  }

  return deduped.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.entry);
}
