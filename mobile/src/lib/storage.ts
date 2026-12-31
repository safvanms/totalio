import Storage from "expo-sqlite/kv-store";
import * as SecureStore from "expo-secure-store";

/*
 * Two stores:
 *  - secure: the session token (Keychain on iOS, Keystore-encrypted on Android),
 *    readable only while the device is unlocked and never included in backups.
 *  - kv: everything else that may sit in plain app storage (cached query data,
 *    the offline outbox, preferences). Synchronous reads, backed by SQLite.
 */
const SECURE_OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const secure = {
  get: (key: string) => SecureStore.getItemAsync(key, SECURE_OPTS),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value, SECURE_OPTS),
  remove: (key: string) => SecureStore.deleteItemAsync(key, SECURE_OPTS),
};

export const kv = {
  get: (key: string): string | null => Storage.getItemSync(key),
  set: (key: string, value: string) => Storage.setItemSync(key, value),
  remove: (key: string) => {
    Storage.removeItemSync(key);
  },
  getJSON<T>(key: string, fallback: T): T {
    const raw = Storage.getItemSync(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },
  setJSON: (key: string, value: unknown) => Storage.setItemSync(key, JSON.stringify(value)),
  /** Removes every key except those listed and their "key.sub" children (used on sign-out). */
  clearExcept(keep: string[]) {
    const kept = (k: string) => keep.some((p) => k === p || k.startsWith(`${p}.`));
    for (const k of Storage.getAllKeysSync()) if (!kept(k)) Storage.removeItemSync(k);
  },
};

export const KEYS = {
  token: "totalio.session",
  /** The user's own token, kept aside while in the demo account */
  ownToken: "totalio.session.own",
  user: "totalio.user",
  queryCache: "totalio.query-cache",
  outbox: "totalio.outbox",
  prefs: "totalio.prefs",
  pushToken: "totalio.push-token",
  /** The last logo version seen, so the right logo shows at launch before the config loads */
  logoVersion: "totalio.logo-version",
  /** When the background task last refreshed the saved data (ms) */
  backgroundRefreshAt: "totalio.bg-refresh-at",
} as const;
