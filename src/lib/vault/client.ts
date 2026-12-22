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
  budgetSecret,
  sealBudget,
  sealCash,
  sealCategory,
  sealExpense,
  sealLoan,
  emiSecret,
  partySecret,
  partyEntrySecret,
  sealEmi,
  sealParty,
  sealPartyEntry,
  savingSecret,
  sealSaving,
  invoiceSecret,
  sealInvoice,
  type PlainData,
  type RawVaultData,
} from "./records";

type Kind = "categories" | "expenses" | "cash" | "loans" | "budgets" | "emis" | "parties" | "partyEntries" | "savings" | "invoices";
const emptyBody = <T>(): Record<Kind, T[]> => ({ categories: [], expenses: [], cash: [], loans: [], budgets: [], emis: [], parties: [], partyEntries: [], savings: [], invoices: [] });
const allEntries = (raw: RawVaultData) => (raw.parties ?? []).flatMap((p) => p.entries);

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
      budgets: (raw.budgets ?? []).filter((r) => !r.enc),
      emis: (raw.emis ?? []).filter((r) => !r.enc),
      parties: (raw.parties ?? []).filter((r) => !r.enc),
      partyEntries: allEntries(raw).filter((r) => !r.enc),
      savings: (raw.savings ?? []).filter((r) => !r.enc),
      invoices: (raw.invoices ?? []).filter((r) => !r.enc),
    };
    const left = Object.values(plain).reduce((n, l) => n + l.length, 0);
    if (!left) break;
    if (round === 0) total = left;
    else total = done + left;
    onProgress?.(done, total);

    const queue: { kind: Kind; item: () => Promise<Item> }[] = [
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
      ...plain.budgets.map((b) => ({
        kind: "budgets" as const,
        item: async () => {
          const s = budgetSecret(b);
          return { id: b.id, updatedAt: b.updatedAt, enc: await sealChecked(key, "budget", b.id, s, () => sealBudget(key, b.id, s)) };
        },
      })),
      ...plain.emis.map((e) => ({
        kind: "emis" as const,
        item: async () => {
          const s = emiSecret(e);
          return { id: e.id, updatedAt: e.updatedAt, enc: await sealChecked(key, "emi", e.id, s, () => sealEmi(key, e.id, s)) };
        },
      })),
      ...plain.parties.map((p) => ({
        kind: "parties" as const,
        item: async () => {
          const s = partySecret(p);
          return { id: p.id, updatedAt: p.updatedAt, enc: await sealChecked(key, "party", p.id, s, () => sealParty(key, p.id, s)) };
        },
      })),
      ...plain.partyEntries.map((e) => ({
        kind: "partyEntries" as const,
        item: async () => {
          const s = partyEntrySecret(e);
          return { id: e.id, updatedAt: e.updatedAt, enc: await sealChecked(key, "partyEntry", e.id, s, () => sealPartyEntry(key, e.id, s)) };
        },
      })),
      ...plain.savings.map((v) => ({
        kind: "savings" as const,
        item: async () => {
          const s = savingSecret(v);
          return { id: v.id, updatedAt: v.updatedAt, enc: await sealChecked(key, "saving", v.id, s, () => sealSaving(key, v.id, s)) };
        },
      })),
      ...plain.invoices.map((v) => ({
        kind: "invoices" as const,
        item: async () => {
          const s = invoiceSecret(v);
          return { id: v.id, updatedAt: v.updatedAt, enc: await sealChecked(key, "invoice", v.id, s, () => sealInvoice(key, v.id, s)) };
        },
      })),
    ];

    let changed = 0;
    for (let i = 0; i < queue.length; i += BATCH) {
      const part = queue.slice(i, i + BATCH);
      const body = emptyBody<Item>();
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

/* Back to plain text (the account moved to the General plan) ---------------
 * Each sealed row is decrypted here and its readable values sent back with the
 * sealed value they came from; the server only swaps a row that still holds it.
 * Once nothing sealed is left the server removes the vault. */

let decrypting: { promise: Promise<void>; listeners: Set<(done: number, total: number) => void> } | null = null;

export function decryptAllData(onProgress?: (done: number, total: number) => void): Promise<void> {
  if (!decrypting) {
    const listeners = new Set<(done: number, total: number) => void>();
    const promise = runDecryption((d, t) => listeners.forEach((l) => l(d, t))).finally(() => {
      decrypting = null;
    });
    decrypting = { promise, listeners };
  }
  if (onProgress) decrypting.listeners.add(onProgress);
  return decrypting.promise;
}

async function runDecryption(onProgress?: (done: number, total: number) => void) {
  const key = await waitForKey();
  let done = 0;
  let total = 0;
  let stalls = 0;
  let finished = false;
  for (let round = 0; round < 8 && !finished; round++) {
    const raw = await api<RawVaultData>("/api/vault/data");
    const sealed = {
      categories: raw.categories.filter((r) => r.enc),
      expenses: raw.expenses.filter((r) => r.enc),
      cash: raw.cash.filter((r) => r.enc),
      loans: raw.loans.filter((r) => r.enc),
      budgets: (raw.budgets ?? []).filter((r) => r.enc),
      emis: (raw.emis ?? []).filter((r) => r.enc),
      parties: (raw.parties ?? []).filter((r) => r.enc),
      partyEntries: allEntries(raw).filter((r) => r.enc),
      savings: (raw.savings ?? []).filter((r) => r.enc),
      invoices: (raw.invoices ?? []).filter((r) => r.enc),
    };
    const left = Object.values(sealed).reduce((n, l) => n + l.length, 0);
    total = done + left;
    onProgress?.(done, total);

    const queue: { kind: Kind; item: () => Promise<object> }[] = [
      ...sealed.categories.map((c) => ({
        kind: "categories" as const,
        item: async () => ({ id: c.id, enc: c.enc, ...(await decryptRecord<ReturnType<typeof categorySecret>>(key, "category", c.id, c.enc!)) }),
      })),
      ...sealed.expenses.map((e) => ({
        kind: "expenses" as const,
        item: async () => ({ id: e.id, enc: e.enc, ...expenseSecret(await decryptRecord<ReturnType<typeof expenseSecret>>(key, "expense", e.id, e.enc!)) }),
      })),
      ...sealed.cash.map((c) => ({
        kind: "cash" as const,
        item: async () => ({ id: c.id, enc: c.enc, ...cashSecret(await decryptRecord<ReturnType<typeof cashSecret>>(key, "cash", c.id, c.enc!)) }),
      })),
      ...sealed.loans.map((l) => ({
        kind: "loans" as const,
        item: async () => ({ id: l.id, enc: l.enc, ...loanSecret(await decryptRecord<ReturnType<typeof loanSecret>>(key, "loan", l.id, l.enc!)) }),
      })),
      ...sealed.budgets.map((b) => ({
        kind: "budgets" as const,
        item: async () => ({ id: b.id, enc: b.enc, ...budgetSecret(await decryptRecord<ReturnType<typeof budgetSecret>>(key, "budget", b.id, b.enc!)) }),
      })),
      ...sealed.emis.map((e) => ({
        kind: "emis" as const,
        item: async () => ({ id: e.id, enc: e.enc, ...emiSecret(await decryptRecord<ReturnType<typeof emiSecret>>(key, "emi", e.id, e.enc!)) }),
      })),
      ...sealed.parties.map((p) => ({
        kind: "parties" as const,
        item: async () => ({ id: p.id, enc: p.enc, ...partySecret(await decryptRecord<ReturnType<typeof partySecret>>(key, "party", p.id, p.enc!)) }),
      })),
      ...sealed.partyEntries.map((e) => ({
        kind: "partyEntries" as const,
        item: async () => ({ id: e.id, enc: e.enc, ...partyEntrySecret(await decryptRecord<ReturnType<typeof partyEntrySecret>>(key, "partyEntry", e.id, e.enc!)) }),
      })),
      ...sealed.savings.map((v) => ({
        kind: "savings" as const,
        item: async () => ({ id: v.id, enc: v.enc, ...savingSecret(await decryptRecord<ReturnType<typeof savingSecret>>(key, "saving", v.id, v.enc!)) }),
      })),
      ...sealed.invoices.map((v) => ({
        kind: "invoices" as const,
        item: async () => ({ id: v.id, enc: v.enc, data: invoiceSecret(await decryptRecord<ReturnType<typeof invoiceSecret>>(key, "invoice", v.id, v.enc!)) }),
      })),
    ];

    let changed = 0;
    // An empty account still makes one call, so the server can remove the vault.
    for (let i = 0; i === 0 || i < queue.length; i += BATCH) {
      const body = emptyBody<object>();
      for (const q of queue.slice(i, i + BATCH)) body[q.kind].push(await q.item());
      const r = await api<{ decrypted: number; remaining: number; done: boolean }>("/api/vault/decrypt", { method: "POST", json: body });
      changed += r.decrypted;
      done += r.decrypted;
      onProgress?.(done, Math.max(total, done));
      if (r.done) finished = true;
    }
    if (!finished && !changed && ++stalls >= 2) throw new Error("Couldn't finish turning off encryption. Please reload the page and try again.");
  }
  if (!finished) throw new Error("Couldn't finish turning off encryption. Please reload the page and try again.");
  // Plain account again: the key is no longer needed on this device.
  const { userId } = useVaultStore.getState();
  await forgetKey(userId ?? undefined);
  useVaultStore.getState().setKey(null);
  useVaultStore.getState().setStatus(await fetchVaultStatus());
}
