import { useCallback } from "react";
import { useCategories } from "./use-data";
import { useDialogs } from "~/stores/dialog-store";

/** Same as the website: multi-row quick add, or the single form until a normal category exists. */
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
