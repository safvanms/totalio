import { Alert } from "react-native";
import { router } from "expo-router";
import { Eye, Pencil, Plus, Sigma, Trash2 } from "lucide-react-native";
import { confirm } from "~/components/ui/confirm";
import { CategoryIcon } from "~/components/shared/common";
import { ActionMenu } from "~/components/shared/action-menu";
import { useDeleteCategory } from "~/hooks/use-data";
import { useTerms } from "~/hooks/use-terms";
import { useDialogs } from "~/stores/dialog-store";
import { pluralize } from "~/lib/utils";
import type { Category } from "@/lib/types";

export const openCategoryDetail = (id: string) => router.push({ pathname: "/categories/[id]", params: { id } });
export const openFormulaBuilder = (id?: string) => router.push(id ? { pathname: "/formula-builder", params: { id } } : "/formula-builder");

/**
 * The website's DeleteCategoryDialog: explains what goes with it, and blocks a
 * delete that would break another formula. Resolves true when deleted.
 */
export function useDeleteCategoryFlow() {
  const del = useDeleteCategory();
  const t = useTerms();
  return {
    pending: del.isPending,
    run: async (category: Category, all: Category[]): Promise<boolean> => {
      const dependents = all.filter((c) => category.dependentIds.includes(c.id));
      if (dependents.length) {
        Alert.alert(
          `Can't delete "${category.name}"`,
          `It is used in the formula of ${dependents.map((d) => d.name).join(", ")}. Remove it from those formulas first.`,
          [
            ...dependents.slice(0, 2).map((d) => ({ text: `Edit ${d.name}`, onPress: () => openFormulaBuilder(d.id) })),
            { text: "OK", style: "cancel" as const },
          ],
        );
        return false;
      }
      const ok = await confirm({
        title: `Delete "${category.name}"?`,
        message:
          category.type === "NORMAL" && category.expenseCount > 0
            ? `This also permanently deletes its ${pluralize(category.expenseCount, "expense entry", "expense entries")}. This can't be undone.`
            : "This can't be undone.",
        confirmLabel: `Delete ${t.category}`,
        destructive: true,
      });
      if (!ok) return false;
      try {
        await del.mutateAsync(category);
        return true;
      } catch {
        return false; // the hook shows the error
      }
    },
  };
}

/** "⋯" menu on a category card (View, Edit, Add expenses / Edit formula, Delete). */
export function CategoryActions({ category, all }: { category: Category; all: Category[] }) {
  const { openCategory, openQuickAdd } = useDialogs();
  const t = useTerms();
  const remove = useDeleteCategoryFlow();
  return (
    <ActionMenu
      label={`Actions for ${category.name}`}
      title={category.name}
      subtitle={category.code}
      leading={<CategoryIcon icon={category.icon} color={category.color} />}
      actions={[
        { icon: Eye, label: "View details", onPress: () => openCategoryDetail(category.id) },
        { icon: Pencil, label: `Edit ${t.category}`, onPress: () => openCategory({ category }) },
        category.type === "NORMAL"
          ? { icon: Plus, label: "Add expenses", onPress: () => openQuickAdd(category.id) }
          : { icon: Sigma, label: "Edit formula", onPress: () => openFormulaBuilder(category.id) },
        { icon: Trash2, label: "Delete", destructive: true, disabled: remove.pending, onPress: () => void remove.run(category, all) },
      ]}
    />
  );
}
