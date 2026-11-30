"use client";

import { create } from "zustand";

/**
 * Navigation UI state kept outside the app shell, so changes re-render only
 * the components that read it (not the whole page).
 */
interface NavState {
  /** Tab/link the user just tapped; shown as active before the page arrives. */
  pending: string | null;
  setPending: (href: string | null) => void;
  /** Phones: bottom bar shrunk while scrolling down. */
  compact: boolean;
  setCompact: (v: boolean) => void;
}

export const useNavStore = create<NavState>()((set) => ({
  pending: null,
  setPending: (pending) => set({ pending }),
  compact: false,
  setCompact: (compact) => set((s) => (s.compact === compact ? s : { compact })),
}));
