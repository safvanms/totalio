"use client";

import { useCallback } from "react";
import { useCategories } from "@/hooks/use-data";
import { useDialogs } from "@/stores/dialog-store";

/**
 * The one "Add expenses" action: opens the multi-row dialog (with "add from a bill": full amount or each item).
 * With no category yet, the single Add expense form opens instead, as it walks through making one.
 */
export function useAddExpenses() {
  const { data: categories = [] } = useCategories();
  const hasNormal = categories.some((c) => c.type === "NORMAL");
  const openQuickAdd = useDialogs((s) => s.openQuickAdd);
  const openExpense = useDialogs((s) => s.openExpense);
  return useCallback(
    (categoryId?: string | null) => (hasNormal ? openQuickAdd(categoryId ?? null) : openExpense({ categoryId: categoryId ?? null })),
    [hasNormal, openQuickAdd, openExpense],
  );
}
