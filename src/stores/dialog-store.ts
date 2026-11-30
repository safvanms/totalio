"use client";

import { create } from "zustand";
import type { CashEntry, Category, Expense } from "@/lib/types";

/** Global dialogs that can be opened from anywhere (top bar, tables, cards). */
interface DialogState {
  expense: { open: boolean; expense?: Expense | null; categoryId?: string | null };
  quickAdd: { open: boolean; categoryId?: string | null };
  category: { open: boolean; category?: Category | null; type?: "NORMAL" | "CALCULATED" };
  expenseDetail: { id: string | null };
  cash: { open: boolean; entry?: CashEntry | null };
  openCash: (entry?: CashEntry | null) => void;
  closeCash: () => void;
  openExpense: (opts?: { expense?: Expense | null; categoryId?: string | null }) => void;
  closeExpense: () => void;
  openQuickAdd: (categoryId?: string | null) => void;
  closeQuickAdd: () => void;
  openCategory: (opts?: { category?: Category | null; type?: "NORMAL" | "CALCULATED" }) => void;
  closeCategory: () => void;
  showExpense: (id: string | null) => void;
}

export const useDialogs = create<DialogState>()((set) => ({
  expense: { open: false },
  quickAdd: { open: false },
  category: { open: false },
  expenseDetail: { id: null },
  cash: { open: false },
  openCash: (entry) => set({ cash: { open: true, entry } }),
  closeCash: () => set((s) => ({ cash: { ...s.cash, open: false } })),
  openExpense: (opts) => set({ expense: { open: true, ...opts } }),
  closeExpense: () => set((s) => ({ expense: { ...s.expense, open: false } })),
  openQuickAdd: (categoryId) => set({ quickAdd: { open: true, categoryId } }),
  closeQuickAdd: () => set((s) => ({ quickAdd: { ...s.quickAdd, open: false } })),
  openCategory: (opts) => set({ category: { open: true, ...opts } }),
  closeCategory: () => set((s) => ({ category: { ...s.category, open: false } })),
  showExpense: (id) => set({ expenseDetail: { id } }),
}));
