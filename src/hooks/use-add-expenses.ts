"use client";

import { useCallback } from "react";
import { useCategories } from "@/hooks/use-data";
import { useDialogs } from "@/stores/dialog-store";

/**
 * The one "Add expenses" action: opens the multi-row dialog (with "add from a bill": full amount or each item).
 * With no category yet, the single Add expense form opens instead, as it walks through making one.
 * Until the categories have loaded it does nothing: it can't tell yet which of the two to open.
 */
export function useAddExpenses() {
  const { data: categories = [], isPending } = useCategories();
  const hasNormal = categories.some((c) => c.type === "NORMAL");
  const openQuickAdd = useDialogs((s) => s.openQuickAdd);
  const openExpense = useDialogs((s) => s.openExpense);
  return useCallback(
    (categoryId?: string | null) => {
      if (isPending) return;
      if (hasNormal) openQuickAdd(categoryId ?? null);
      else openExpense({ categoryId: categoryId ?? null });
    },
    [isPending, hasNormal, openQuickAdd, openExpense],
  );
}
