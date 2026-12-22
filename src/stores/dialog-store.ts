"use client";

import { create } from "zustand";
import type { Budget, CashEntry, Category, Expense } from "@/lib/types";

/** Pre-filled values for a new budget (e.g. from a suggestion). */
export interface BudgetPreset {
  categoryId?: string | null;
  amount?: number;
}

/** Global dialogs that can be opened from anywhere (top bar, tables, cards). */
interface DialogState {
  expense: { open: boolean; expense?: Expense | null; categoryId?: string | null };
  quickAdd: { open: boolean; categoryId?: string | null };
  category: { open: boolean; category?: Category | null; type?: "NORMAL" | "CALCULATED"; onCreated?: (c: Category) => void };
  expenseDetail: { id: string | null };
  cash: { open: boolean; entry?: CashEntry | null };
  budget: { open: boolean; budget?: Budget | null; preset?: BudgetPreset | null };
  openBudget: (opts?: { budget?: Budget | null; preset?: BudgetPreset | null }) => void;
  closeBudget: () => void;
  openCash: (entry?: CashEntry | null) => void;
  closeCash: () => void;
  openExpense: (opts?: { expense?: Expense | null; categoryId?: string | null }) => void;
  closeExpense: () => void;
  openQuickAdd: (categoryId?: string | null) => void;
  closeQuickAdd: () => void;
  /** onCreated: opened from another form (e.g. Add expense), which then selects the new category. */
  openCategory: (opts?: { category?: Category | null; type?: "NORMAL" | "CALCULATED"; onCreated?: (c: Category) => void }) => void;
  closeCategory: () => void;
  showExpense: (id: string | null) => void;
}

export const useDialogs = create<DialogState>()((set) => ({
  expense: { open: false },
  quickAdd: { open: false },
  category: { open: false },
  expenseDetail: { id: null },
  cash: { open: false },
  budget: { open: false },
  openBudget: (opts) => set({ budget: { open: true, ...opts } }),
  closeBudget: () => set((s) => ({ budget: { ...s.budget, open: false } })),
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
