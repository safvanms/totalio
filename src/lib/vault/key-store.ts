/*
 * Keeps the unlocked data key on this device so the passphrase isn't asked on
 * every visit. The key is stored as a non-extractable CryptoKey in IndexedDB:
 * the browser can use it to encrypt/decrypt, but its bytes can't be read back,
 * not even by scripts on the page. Signing out or "Lock" removes it.
 */

const DB = "totalio-vault";
const STORE = "keys";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(d.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    d.close();
  }
}

interface Saved {
  vaultId: string;
  key: CryptoKey;
}

export async function saveKey(userId: string, vaultId: string, key: CryptoKey) {
  try {
    await run("readwrite", (s) => s.put({ vaultId, key } satisfies Saved, userId));
  } catch {
    /* private mode etc.: the passphrase is simply asked again next time */
  }
}

/** The saved key, if it belongs to this vault (a reset makes a new vault with a new key). */
export async function loadKey(userId: string, vaultId: string): Promise<CryptoKey | null> {
  try {
    const v = (await run("readonly", (s) => s.get(userId))) as Saved | undefined;
    return v && v.vaultId === vaultId && v.key ? v.key : null;
  } catch {
    return null;
  }
}

export async function forgetKey(userId?: string) {
  try {
    if (userId) await run("readwrite", (s) => s.delete(userId));
    else await run("readwrite", (s) => s.clear());
  } catch {
    /* nothing saved */
  }
}
