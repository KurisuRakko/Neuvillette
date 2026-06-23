import { UI_PREFERENCE_STORAGE_KEYS } from "./uiPreferences";

const PROXY_KEYWORDS = ["scramjet", "bare", "proxy", "neuvillette"];

/** 需要保留的 localStorage key 前缀（不会被清理） */
const PRESERVED_KEY_PREFIXES = [
  // UI 偏好设置
  ...UI_PREFERENCE_STORAGE_KEYS as readonly string[],
];

/** 需要清理的 localStorage key 前缀 */
const PURGE_KEY_PREFIXES = [
  "neuvillette:",
  "scramjet:",
  "scramjet",
  "bare:",
  "bare",
  "__scramjet",
  "__scramjet_",
];

function getLocalStorage(): Storage | null {
  if (typeof globalThis.localStorage === "undefined") return null;
  if (typeof globalThis.localStorage.getItem !== "function") return null;
  return globalThis.localStorage;
}

function getSessionStorage(): Storage | null {
  if (typeof globalThis.sessionStorage === "undefined") return null;
  if (typeof globalThis.sessionStorage.getItem !== "function") return null;
  return globalThis.sessionStorage;
}

function shouldDeleteNamedStore(name: string): boolean {
  const lower = name.toLowerCase();
  return PROXY_KEYWORDS.some((keyword) => lower.includes(keyword));
}

/** 选择性清理 localStorage 中代理相关的 key，保留 UI 偏好等 */
function purgeLocalStorage(): void {
  const storage = getLocalStorage();
  if (!storage) return;

  const keysToRemove: string[] = [];

  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key) continue;

    // 保留白名单中的 key
    if (PRESERVED_KEY_PREFIXES.includes(key)) continue;

    // 删除匹配代理前缀的 key
    if (PURGE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      keysToRemove.push(key);
    }
  }

  for (const key of keysToRemove) {
    try {
      storage.removeItem(key);
    } catch {
      // 某些浏览器可能在隐私模式下抛出异常，跳过即可
    }
  }
}

/** 选择性清理 sessionStorage 中代理相关的 key */
function purgeSessionStorage(): void {
  const storage = getSessionStorage();
  if (!storage) return;

  const keysToRemove: string[] = [];

  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key) continue;

    if (PURGE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      keysToRemove.push(key);
    }
  }

  for (const key of keysToRemove) {
    try {
      storage.removeItem(key);
    } catch {
      // 忽略异常
    }
  }
}

async function deleteIndexedDbDatabases(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  if (!("databases" in indexedDB)) return;

  const databases = await indexedDB.databases();
  await Promise.all(
    databases
      .map((database) => database.name)
      .filter((name): name is string => Boolean(name))
      .filter(shouldDeleteNamedStore)
      .map(
        (name) =>
          new Promise<void>((resolve) => {
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = () => resolve();
            request.onerror = () => resolve();
            request.onblocked = () => resolve();
          })
      )
  );
}

async function deleteProxyCaches(): Promise<void> {
  if (typeof caches === "undefined") return;

  const names = await caches.keys();
  await Promise.all(
    names.filter(shouldDeleteNamedStore).map((name) => caches.delete(name))
  );
}

async function unregisterProxyWorkers(): Promise<void> {
  if (typeof navigator === "undefined") return;
  if (!("serviceWorker" in navigator)) return;

  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    registrations
      .filter((registration) =>
        registration.active?.scriptURL.endsWith("/sw.js")
      )
      .map((registration) => registration.unregister())
  );
}

export async function purgeProxyStorage(): Promise<void> {
  await unregisterProxyWorkers();
  await deleteProxyCaches();
  await deleteIndexedDbDatabases();

  // 选择性清理：只删除代理相关 key，保留 UI 偏好和其他应用数据。
  // Scramjet controller 和传输层会在本源保存状态，登出时清理对应前缀。
  purgeLocalStorage();
  purgeSessionStorage();
}

export async function purgeWhenUserChanges(userId: string): Promise<void> {
  const storage = getLocalStorage();
  if (!storage) return;

  const lastUserId = storage.getItem("neuvillette:last-user-id");
  if (lastUserId && lastUserId !== userId) {
    await purgeProxyStorage();
  }

  storage.setItem("neuvillette:last-user-id", userId);
}
