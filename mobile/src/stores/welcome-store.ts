import { create } from "zustand";

/** Right after a successful sign-in: when the loader was asked for (null = not showing). */
export const useWelcome = create<{ since: number | null; arm: () => void; done: () => void }>((set) => ({
  since: null,
  arm: () => set({ since: Date.now() }),
  done: () => set({ since: null }),
}));
