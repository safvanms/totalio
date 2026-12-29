/*
 * End-to-end encrypted accounts (Totalio Business) on the phone: the website's
 * vault (src/lib/vault/client.ts), with the same keys and the same encryption,
 * so an account opened with its passphrase reads the same data here, on another
 * phone or on the website.
 *
 * The unlocked data key is kept in the secure store (Keychain on iOS,
 * Keystore-encrypted on Android, readable only while the phone is unlocked and
 * never backed up) so the passphrase isn't asked every launch. Signing out or
 * "Lock" removes it. Decrypted data lives only in memory (see query-client.ts).
 */
import { api } from "~/lib/api";
import { KEEP_WHEN_ENCRYPTED, queryClient } from "~/lib/query-client";
import { secure } from "~/lib/storage";
import { useVaultStore, waitForKey, type VaultStatusDto } from "@/stores/vault-store";
import { authToken, fromB64, importDataKey, toB64, unlockWithPassphrase, unlockWithRecoveryKey, wrapWithPassphrase, type VaultMeta } from "@/lib/vault/crypto";
import { decryptAll, type PlainData, type RawVaultData } from "@/lib/vault/records";

export const VAULT_DATA_KEY = ["vault-data"] as const;
export const VAULT_STATUS_KEY = ["vault-status"] as const;

export const fetchVaultStatus = () => api<VaultStatusDto>("/api/vault");

/** Every row of the account, decrypted with the unlocked key (waits while locked). */
export async function loadPlainData(): Promise<PlainData> {
  const key = await waitForKey();
  const raw = await api<RawVaultData>("/api/vault/data", { timeoutMs: 90_000 });
  return decryptAll(key, raw);
}

/* The key on this phone ----------------------------------------------- */

const slot = (userId: string) => `totalio.vault.${userId.replace(/[^A-Za-z0-9._-]/g, "_")}`;
type Saved = { vaultId: string; raw: string };

async function saveKey(userId: string, vaultId: string, raw: Uint8Array) {
  try {
    await secure.set(slot(userId), JSON.stringify({ vaultId, raw: toB64(raw) } satisfies Saved));
  } catch {
    /* not saved: the passphrase is simply asked again next time */
  }
}

/** The saved key, if it belongs to this vault (a reset on the website makes a new vault with a new key). */
async function loadKey(userId: string, vaultId: string): Promise<CryptoKey | null> {
  try {
    const text = await secure.get(slot(userId));
    if (!text) return null;
    const v = JSON.parse(text) as Saved;
    if (v.vaultId !== vaultId || !v.raw) return null;
    return await importDataKey(fromB64(v.raw));
  } catch {
    return null;
  }
}

export async function forgetKey(userId: string | null | undefined) {
  if (!userId) return;
  await secure.remove(slot(userId)).catch(() => {});
}

/**
 * Loads the server's status into the store (before any data query runs) and
 * reopens the account with a key saved on this phone, if there is one.
 */
export async function startVaultSession(userId: string, status: VaultStatusDto) {
  // Another account's status (left from before a sign-in on this phone): never apply it to this one.
  if (status.userId && status.userId !== userId) return;
  const store = useVaultStore.getState();
  const sameVault = store.userId === userId && store.meta?.id === status.meta?.id && !!store.key;
  if (sameVault) {
    store.setStatus(status);
    return;
  }
  // Data read before the phone knew this account is encrypted came from the server as blank
  // sealed rows (no titles, zero amounts). Drop it, so after unlocking every screen reads it
  // again, decrypted, instead of showing the account as empty until the app is reopened.
  if (status.state === "encrypted" && store.mode !== "encrypted") {
    queryClient.removeQueries({ predicate: (q) => !KEEP_WHEN_ENCRYPTED.includes(String(q.queryKey[0])) });
  }
  store.init(userId, status);
  if (status.state !== "encrypted" || !status.meta) return;
  const key = await loadKey(userId, status.meta.id);
  const now = useVaultStore.getState();
  if (now.userId !== userId) return; // signed out meanwhile
  if (key) now.setKey(key);
  now.setRestoring(false);
}

/** Unlocked: keep the key in memory, and on this phone unless told not to. */
async function adoptKey(raw: Uint8Array, remember: boolean): Promise<CryptoKey> {
  const key = await importDataKey(raw);
  const { userId, meta } = useVaultStore.getState();
  if (userId && meta) {
    if (remember) await saveKey(userId, meta.id, raw);
    else await forgetKey(userId);
  }
  useVaultStore.getState().setKey(key);
  return key;
}

/** Throws "WRONG_SECRET" when the passphrase doesn't open the account. */
export async function unlock(meta: VaultMeta, passphrase: string, remember = true) {
  return adoptKey(await unlockWithPassphrase(meta, passphrase), remember);
}

/** Recovery key + a new passphrase (the old passphrase stops working everywhere). */
export async function recover(meta: VaultMeta, recoveryKey: string, newPassphrase: string) {
  const raw = await unlockWithRecoveryKey(meta, recoveryKey);
  const status = await api<VaultStatusDto>("/api/vault", {
    method: "POST",
    json: { action: "rewrap", authToken: await authToken(raw), ...(await wrapWithPassphrase(raw, newPassphrase)) },
  });
  useVaultStore.getState().setStatus(status);
  return adoptKey(raw, true);
}

/** Lock now: the passphrase is needed again on this phone. */
export async function lockNow() {
  await forgetKey(useVaultStore.getState().userId);
  useVaultStore.getState().setKey(null);
}

/** Signing out: forget the key and the account. */
export async function endVaultSession() {
  await forgetKey(useVaultStore.getState().userId);
  useVaultStore.setState({ userId: null, mode: "off", meta: null, pending: 0, downgrade: false, key: null, restoring: false });
}
