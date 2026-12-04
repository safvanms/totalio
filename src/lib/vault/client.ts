/*
 * Browser-side vault actions: set up, unlock, change passphrase, recovery,
 * first encryption of existing data, and loading the decrypted data.
 */
import { api } from "@/lib/api-client";
import { useVaultStore, waitForKey, type VaultStatusDto } from "@/stores/vault-store";
import {
  authToken,
  createVault,
  decryptRecord,
  importDataKey,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  wrapWithNewRecoveryKey,
  wrapWithPassphrase,
  type NewVault,
  type RecordKind,
  type VaultMeta,
} from "./crypto";
import { saveKey, forgetKey } from "./key-store";
import {
  cashSecret,
  categorySecret,
  decryptAll,
  expenseSecret,
  loanSecret,
  sealCash,
  sealCategory,
  sealExpense,
  sealLoan,
  type PlainData,
  type RawVaultData,
} from "./records";

export const VAULT_DATA_KEY = ["vault-data"] as const;

export const fetchVaultStatus = () => api<VaultStatusDto>("/api/vault");

/** Every row of the account, decrypted with the unlocked key (waits while locked). */
export async function loadPlainData(): Promise<PlainData> {
  const key = await waitForKey();
  const raw = await api<RawVaultData>("/api/vault/data");
  return decryptAll(key, raw);
}

/** Unlocked: keep the key in memory, and on this device unless told not to. */
async function adoptKey(raw: Uint8Array, remember = true): Promise<CryptoKey> {
  const key = await importDataKey(raw);
  const { userId, meta } = useVaultStore.getState();
  if (remember && userId && meta) await saveKey(userId, meta.id, key);
  useVaultStore.getState().setKey(key);
  return key;
}

/* Set up --------------------------------------------------------------- */

/** Step 1: make the keys in the browser (nothing is sent yet). */
export const prepareVault = (passphrase: string) => createVault(passphrase);

/** Step 2, after the recovery key was saved: store the locked copies and unlock. */
export async function commitVault(v: NewVault) {
  const status = await api<VaultStatusDto>("/api/vault", { method: "POST", json: { action: "create", ...v.meta } });
  useVaultStore.getState().setStatus(status);
  await adoptKey(v.raw);
  return status;
}

/* Unlock --------------------------------------------------------------- */

export async function unlock(meta: VaultMeta, passphrase: string, remember = true) {
  return adoptKey(await unlockWithPassphrase(meta, passphrase), remember);
}

/** Recovery key + a new passphrase (the old passphrase stops working). */
export async function recover(meta: VaultMeta, recoveryKey: string, newPassphrase: string) {
  const raw = await unlockWithRecoveryKey(meta, recoveryKey);
  const status = await api<VaultStatusDto>("/api/vault", {
    method: "POST",
    json: { action: "rewrap", authToken: await authToken(raw), ...(await wrapWithPassphrase(raw, newPassphrase)) },
  });
  useVaultStore.getState().setStatus(status);
  return adoptKey(raw);
}

export async function changePassphrase(meta: VaultMeta, current: string, next: string) {
  const raw = await unlockWithPassphrase(meta, current);
  const status = await api<VaultStatusDto>("/api/vault", {
    method: "POST",
    json: { action: "rewrap", authToken: await authToken(raw), ...(await wrapWithPassphrase(raw, next)) },
  });
  useVaultStore.getState().setStatus(status);
}

/** A new recovery key (the old one stops working). Returns it to show once. */
export async function replaceRecoveryKey(meta: VaultMeta, passphrase: string): Promise<string> {
  const raw = await unlockWithPassphrase(meta, passphrase);
  const { recoveryKey, ...wrapped } = await wrapWithNewRecoveryKey(raw);
  const status = await api<VaultStatusDto>("/api/vault", { method: "POST", json: { action: "rewrap", authToken: await authToken(raw), ...wrapped } });
  useVaultStore.getState().setStatus(status);
  return recoveryKey;
}

export async function lockNow() {
  const { userId } = useVaultStore.getState();
  await forgetKey(userId ?? undefined);
  useVaultStore.getState().setKey(null);
}

/** Lost both secrets: deletes all data and the vault. */
export async function resetEncryption() {
  const status = await api<VaultStatusDto>("/api/vault", { method: "POST", json: { action: "reset", confirm: "DELETE" } });
  await lockNow();
  useVaultStore.getState().setStatus(status);
  return status;
}

/* First encryption of existing data --------------------------------------
 * Every plain row is sealed in the browser, opened again to check it reads back
 * exactly the same, and only then sent. The server swaps a row only if it is
 * still plain and unchanged, so nothing can be lost or overwritten; rows edited
 * meanwhile are picked up in the next round. */

type Item = { id: string; enc: string; updatedAt: string };
const BATCH = 250;

async function sealChecked<T extends object>(key: CryptoKey, kind: RecordKind, id: string, secret: T, seal: () => Promise<string>): Promise<string> {
  const enc = await seal();
  const back = await decryptRecord<T>(key, kind, id, enc);
  if (JSON.stringify(back) !== JSON.stringify(secret)) throw new Error("Encryption check failed. Nothing was changed; please try again.");
  return enc;
}

/** One run at a time per tab (a second caller just follows the running one). */
let running: { promise: Promise<number>; listeners: Set<(done: number, total: number) => void> } | null = null;

export function encryptExistingData(onProgress?: (done: number, total: number) => void): Promise<number> {
  if (!running) {
    const listeners = new Set<(done: number, total: number) => void>();
    const promise = runEncryption((d, t) => listeners.forEach((l) => l(d, t))).finally(() => {
      running = null;
    });
    running = { promise, listeners };
  }
  if (onProgress) running.listeners.add(onProgress);
  return running.promise;
}

async function runEncryption(onProgress?: (done: number, total: number) => void): Promise<number> {
  const key = await waitForKey();
  let done = 0;
  let total = 0;
  let stalls = 0;
  for (let round = 0; round < 8; round++) {
    const raw = await api<RawVaultData>("/api/vault/data");
    const plain = {
      categories: raw.categories.filter((r) => !r.enc),
      expenses: raw.expenses.filter((r) => !r.enc),
      cash: raw.cash.filter((r) => !r.enc),
      loans: raw.loans.filter((r) => !r.enc),
    };
    const left = plain.categories.length + plain.expenses.length + plain.cash.length + plain.loans.length;
    if (!left) break;
    if (round === 0) total = left;
    else total = done + left;
    onProgress?.(done, total);

    const queue: { kind: "categories" | "expenses" | "cash" | "loans"; item: () => Promise<Item> }[] = [
      ...plain.categories.map((c) => ({
        kind: "categories" as const,
        item: async () => {
          const s = categorySecret(c);
          return { id: c.id, updatedAt: c.updatedAt, enc: await sealChecked(key, "category", c.id, s, () => sealCategory(key, c.id, s)) };
        },
      })),
      ...plain.expenses.map((e) => ({
        kind: "expenses" as const,
        item: async () => {
          const s = expenseSecret(e);
          return { id: e.id, updatedAt: e.updatedAt, enc: await sealChecked(key, "expense", e.id, s, () => sealExpense(key, e.id, s)) };
        },
      })),
      ...plain.cash.map((c) => ({
        kind: "cash" as const,
        item: async () => {
          const s = cashSecret(c);
          return { id: c.id, updatedAt: c.updatedAt, enc: await sealChecked(key, "cash", c.id, s, () => sealCash(key, c.id, s)) };
        },
      })),
      ...plain.loans.map((l) => ({
        kind: "loans" as const,
        item: async () => {
          const s = loanSecret(l);
          return { id: l.id, updatedAt: l.updatedAt, enc: await sealChecked(key, "loan", l.id, s, () => sealLoan(key, l.id, s)) };
        },
      })),
    ];

    let changed = 0;
    for (let i = 0; i < queue.length; i += BATCH) {
      const part = queue.slice(i, i + BATCH);
      const body: Record<string, Item[]> = { categories: [], expenses: [], cash: [], loans: [] };
      for (const q of part) body[q.kind].push(await q.item());
      const r = await api<{ encrypted: number; remaining: number }>("/api/vault/migrate", { method: "POST", json: body });
      changed += r.encrypted;
      done += r.encrypted;
      onProgress?.(done, total);
    }
    // Rows edited meanwhile are re-read next round; two rounds without progress means something is wrong.
    if (!changed && ++stalls >= 2) throw new Error("Couldn't encrypt the remaining entries. Please reload the page and try again.");
  }
  const status = await fetchVaultStatus();
  useVaultStore.getState().setStatus(status);
  return done;
}
