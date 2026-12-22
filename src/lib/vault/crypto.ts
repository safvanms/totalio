/*
 * End-to-end encryption for Totalio Business (runs in the browser; also in tests).
 *
 *  - Every account has one random 256-bit data key (DEK). All encrypted fields use it (AES-256-GCM).
 *  - The DEK is never sent anywhere in readable form. The server only stores two locked copies:
 *      passWrapped     = AES-GCM(DEK) with a key derived from the passphrase (PBKDF2-SHA256, 600k rounds)
 *      recoveryWrapped = AES-GCM(DEK) with a key derived from the one-time recovery key
 *  - authHash lets the server check that a browser really holds the DEK (to change the passphrase)
 *    without learning anything that unlocks data: it's SHA-256 of an HKDF output of the DEK.
 *  - Each encrypted value is bound to its row ("expense:<id>"), so ciphertexts can't be swapped between rows.
 */

export const PASS_ITERATIONS = 600_000;
const RECOVERY_ITERATIONS = 100_000; // the recovery key itself is 160 random bits
export const MIN_PASSPHRASE = 10;
const PREFIX = "v1.";

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("This browser can't encrypt data. Please use an up-to-date browser over https.");
  return s;
};
const enc = new TextEncoder();
const dec = new TextDecoder();

/* base64 ------------------------------------------------------------- */

export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
/** The Web Crypto typings want ArrayBuffer-backed views. */
const buf = (b: Uint8Array) => b as Uint8Array<ArrayBuffer>;

/* keys --------------------------------------------------------------- */

async function pbkdf2(secret: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", enc.encode(secret.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: buf(salt), iterations }, base, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function seal(key: CryptoKey, data: Uint8Array, aad?: string): Promise<string> {
  const iv = random(12);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: "AES-GCM", iv: buf(iv), ...(aad ? { additionalData: enc.encode(aad) } : {}) }, key, buf(data)),
  );
  return `${toB64(iv)}.${toB64(ct)}`;
}

async function open(key: CryptoKey, sealed: string, aad?: string): Promise<Uint8Array> {
  const [iv, ct] = sealed.split(".");
  if (!iv || !ct) throw new Error("Damaged encrypted value");
  return new Uint8Array(
    await subtle().decrypt({ name: "AES-GCM", iv: buf(fromB64(iv)), ...(aad ? { additionalData: enc.encode(aad) } : {}) }, key, buf(fromB64(ct))),
  );
}

/** The usable data key. Not extractable: even code running on the page can't read its bytes. */
export function importDataKey(raw: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey("raw", buf(raw), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Proof of holding the data key (the server stores only its SHA-256). */
export async function authToken(raw: Uint8Array): Promise<string> {
  const base = await subtle().importKey("raw", buf(raw), "HKDF", false, ["deriveBits"]);
  const bits = await subtle().deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: enc.encode("totalio-vault-auth-v1") },
    base,
    256,
  );
  return toB64(new Uint8Array(bits));
}

/* recovery key ------------------------------------------------------- */

const B32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

/** 32 characters in 8 groups, e.g. "K7QM-2XPA-…" (160 bits). */
export function newRecoveryKey(): string {
  const bytes = random(32);
  const chars = Array.from(bytes, (b) => B32[b % 32]).join("");
  return chars.match(/.{4}/g)!.join("-");
}
export function normalizeRecoveryKey(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
export const isRecoveryKeyShape = (input: string) => /^[A-HJ-NP-Z2-9]{32}$/.test(normalizeRecoveryKey(input));

/* vault -------------------------------------------------------------- */

/** What the server keeps (all of it useless without the passphrase or recovery key). */
export interface VaultMeta {
  id?: string;
  kdfSalt: string;
  kdfIterations: number;
  passWrapped: string;
  recoverySalt: string;
  recoveryWrapped: string;
}

export interface NewVault {
  meta: VaultMeta & { authToken: string };
  recoveryKey: string;
  raw: Uint8Array;
}

export async function createVault(passphrase: string, iterations = PASS_ITERATIONS): Promise<NewVault> {
  const raw = random(32);
  const recoveryKey = newRecoveryKey();
  const kdfSalt = random(16);
  const recoverySalt = random(16);
  const [passKey, recKey] = await Promise.all([
    pbkdf2(passphrase, kdfSalt, iterations),
    pbkdf2(normalizeRecoveryKey(recoveryKey), recoverySalt, RECOVERY_ITERATIONS),
  ]);
  return {
    raw,
    recoveryKey,
    meta: {
      kdfSalt: toB64(kdfSalt),
      kdfIterations: iterations,
      passWrapped: await seal(passKey, raw, "totalio-dek"),
      recoverySalt: toB64(recoverySalt),
      recoveryWrapped: await seal(recKey, raw, "totalio-dek"),
      authToken: await authToken(raw),
    },
  };
}

/** Throws "WRONG_SECRET" when the passphrase doesn't open the vault. */
export async function unlockWithPassphrase(meta: VaultMeta, passphrase: string): Promise<Uint8Array> {
  const key = await pbkdf2(passphrase, fromB64(meta.kdfSalt), meta.kdfIterations);
  try {
    return await open(key, meta.passWrapped, "totalio-dek");
  } catch {
    throw new Error("WRONG_SECRET");
  }
}

export async function unlockWithRecoveryKey(meta: VaultMeta, recoveryKey: string): Promise<Uint8Array> {
  const key = await pbkdf2(normalizeRecoveryKey(recoveryKey), fromB64(meta.recoverySalt), RECOVERY_ITERATIONS);
  try {
    return await open(key, meta.recoveryWrapped, "totalio-dek");
  } catch {
    throw new Error("WRONG_SECRET");
  }
}

/** A new passphrase for the same data key (nothing else changes). */
export async function wrapWithPassphrase(raw: Uint8Array, passphrase: string, iterations = PASS_ITERATIONS) {
  const kdfSalt = random(16);
  const key = await pbkdf2(passphrase, kdfSalt, iterations);
  return { kdfSalt: toB64(kdfSalt), kdfIterations: iterations, passWrapped: await seal(key, raw, "totalio-dek") };
}

/** A new recovery key for the same data key (the old one stops working). */
export async function wrapWithNewRecoveryKey(raw: Uint8Array) {
  const recoveryKey = newRecoveryKey();
  const recoverySalt = random(16);
  const key = await pbkdf2(normalizeRecoveryKey(recoveryKey), recoverySalt, RECOVERY_ITERATIONS);
  return { recoveryKey, recoverySalt: toB64(recoverySalt), recoveryWrapped: await seal(key, raw, "totalio-dek") };
}

/* fields ------------------------------------------------------------- */

export type RecordKind = "expense" | "category" | "cash" | "loan" | "budget" | "emi" | "party" | "partyEntry" | "saving" | "invoice";
const aadFor = (kind: RecordKind, id: string) => `totalio:${kind}:${id}`;

export const isSealed = (v: unknown): v is string => typeof v === "string" && v.startsWith(PREFIX);

export async function encryptRecord(key: CryptoKey, kind: RecordKind, id: string, value: object): Promise<string> {
  return PREFIX + (await seal(key, enc.encode(JSON.stringify(value)), aadFor(kind, id)));
}

export async function decryptRecord<T>(key: CryptoKey, kind: RecordKind, id: string, sealed: string): Promise<T> {
  if (!isSealed(sealed)) throw new Error("Not an encrypted value");
  return JSON.parse(dec.decode(await open(key, sealed.slice(PREFIX.length), aadFor(kind, id)))) as T;
}

/** Client-made row ids (the id is part of what each ciphertext is bound to, so it's chosen before saving). */
export function newRecordId(): string {
  return `e${Array.from(random(12), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
