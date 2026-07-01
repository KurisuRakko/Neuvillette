/**
 * bookmarks — 书签持久化存储与检索。
 *
 * 提供添加/删除/查询书签的 CRUD 操作，
 * 数据存储于 localStorage。
 */

export type Bookmark = {
  url: string;
  title: string;
  addedAt: number;
};

const BOOKMARKS_STORAGE_KEY = "neuvillette_bookmarks";
const DEFAULT_BOOKMARKS: Bookmark[] = [
  { url: "https://www.youtube.com/", title: "YouTube", addedAt: 1 },
  { url: "https://x.com/", title: "X", addedAt: 2 },
  { url: "https://chatgpt.com/", title: "ChatGPT", addedAt: 3 },
  { url: "https://archiveofourown.org/", title: "AO3", addedAt: 4 },
  { url: "https://www.google.com/", title: "Google", addedAt: 5 },
  { url: "https://scholar.google.com/", title: "Google 学术", addedAt: 6 },
  { url: "https://www.wikipedia.org/", title: "Wikipedia", addedAt: 7 },
  { url: "https://rakko.cn/", title: "rakko.cn", addedAt: 8 },
];

function safeLocalStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export function readBookmarks(): Bookmark[] {
  const storage = safeLocalStorage();
  if (!storage) return DEFAULT_BOOKMARKS;
  try {
    const raw = storage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return DEFAULT_BOOKMARKS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_BOOKMARKS;
    return parsed.filter(
      (e: unknown) => e && typeof e === "object" && typeof (e as Bookmark).url === "string"
    );
  } catch {
    return DEFAULT_BOOKMARKS;
  }
}

export function addBookmark(url: string, title?: string): void {
  const bookmarks = readBookmarks();
  const filtered = bookmarks.filter((b) => b.url !== url);
  filtered.unshift({ url, title: title || url, addedAt: Date.now() });
  saveBookmarks(filtered);
}

export function removeBookmark(url: string): void {
  const bookmarks = readBookmarks();
  saveBookmarks(bookmarks.filter((b) => b.url !== url));
}

export function isBookmarked(url: string): boolean {
  return readBookmarks().some((b) => b.url === url);
}

function saveBookmarks(bookmarks: Bookmark[]): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
  } catch { /* 静默 */ }
}
