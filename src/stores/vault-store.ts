"use client";

import { create } from "zustand";
import type { VaultMeta } from "@/lib/vault/crypto";

/** off = plain account · setup = Business, encryption not set up yet · encrypted = data is sealed */
export type VaultMode = "off" | "setup" | "encrypted";

export interface VaultStatusDto {
  /** The account it belongs to (missing from servers before this was added) */
  userId?: string;
  state: VaultMode;
  meta: (VaultMeta & { id: string; createdAt: string }) | null;
  pending: number;
  /** Moved to the General plan: decrypt everything, then the account is plain again */
  downgrade: boolean;
}

interface VaultStore {
  userId: string | null;
  mode: VaultMode;
  meta: VaultStatusDto["meta"];
  /** Plain rows still waiting to be encrypted */
  pending: number;
  downgrade: boolean;
  /** The unlocked data key (null = locked) */
  key: CryptoKey | null;
  /** Still looking for a key saved on this device */
  restoring: boolean;
  init: (userId: string, s: VaultStatusDto) => void;
  setStatus: (s: VaultStatusDto) => void;
  setKey: (key: CryptoKey | null) => void;
  setRestoring: (v: boolean) => void;
}

export const useVaultStore = create<VaultStore>((set) => ({
  userId: null,
  mode: "off",
  meta: null,
  pending: 0,
  downgrade: false,
  key: null,
  restoring: false,
  init: (userId, s) => set({ userId, mode: s.state, meta: s.meta, pending: s.pending, downgrade: !!s.downgrade, key: null, restoring: s.state === "encrypted" }),
  setStatus: (s) => set({ mode: s.state, meta: s.meta, pending: s.pending, downgrade: !!s.downgrade }),
  setKey: (key) => set({ key }),
  setRestoring: (restoring) => set({ restoring }),
}));

/** Data reads/writes must go through encryption (the account has a vault). */
export const vaultOn = () => useVaultStore.getState().mode === "encrypted";

/** Resolves once the account is unlocked (queries started while locked simply wait). */
export function waitForKey(): Promise<CryptoKey> {
  const now = useVaultStore.getState().key;
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const stop = useVaultStore.subscribe((s) => {
      if (s.key) {
        stop();
        resolve(s.key);
      }
    });
  });
}

/** The key, or an error if the account is locked (for actions the user starts). */
export function requireKey(): CryptoKey {
  const key = useVaultStore.getState().key;
  if (!key) throw new Error("Unlock your encrypted data first.");
  return key;
}
