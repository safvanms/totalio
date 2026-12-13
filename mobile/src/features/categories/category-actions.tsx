import * as React from "react";
import { Alert, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Eye, MoreHorizontal, Pencil, Plus, Sigma, Trash2, type LucideIcon } from "lucide-react-native";
import { Dialog, Icon, Text } from "~/components/ui";
import { confirm } from "~/components/ui/confirm";
import { CategoryLabel } from "~/components/shared/common";
import { useDeleteCategory } from "~/hooks/use-data";
import { useTerms } from "~/hooks/use-terms";
import { useDialogs } from "~/stores/dialog-store";
import { pluralize, cn } from "~/lib/utils";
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

function ActionRow({ icon, label, onPress, destructive, disabled }: { icon: LucideIcon; label: string; onPress: () => void; destructive?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      disabled={disabled}
      onPress={onPress}
      className={cn("h-12 flex-row items-center gap-3 rounded-lg px-3 active:bg-accent", disabled && "opacity-50")}
    >
      <Icon as={icon} size={18} className={destructive ? "text-destructive" : "text-muted-foreground"} />
      <Text className={cn("text-[15px] font-medium", destructive && "text-destructive")}>{label}</Text>
    </Pressable>
  );
}

/** "⋯" menu on a category card (View, Edit, Add expenses / Edit formula, Delete). */
export function CategoryActions({ category, all }: { category: Category; all: Category[] }) {
  const [open, setOpen] = React.useState(false);
  const { openCategory, openQuickAdd } = useDialogs();
  const t = useTerms();
  const remove = useDeleteCategoryFlow();
  const after = (fn: () => void) => () => {
    setOpen(false);
    // Let the sheet close before the next one opens (two Modals at once misbehave on iOS).
    setTimeout(fn, 250);
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Actions for ${category.name}`}
        hitSlop={8}
        onPress={() => setOpen(true)}
        className="h-9 w-9 items-center justify-center rounded-lg active:bg-accent"
      >
        <Icon as={MoreHorizontal} size={18} className="text-muted-foreground" />
      </Pressable>
      <Dialog open={open} onOpenChange={setOpen} size="sm" title={<CategoryLabel category={category} showCode />}>
        <View className="gap-0.5 pb-2">
          <ActionRow icon={Eye} label="View details" onPress={after(() => openCategoryDetail(category.id))} />
          <ActionRow icon={Pencil} label={`Edit ${t.category}`} onPress={after(() => openCategory({ category }))} />
          {category.type === "NORMAL" ? (
            <ActionRow icon={Plus} label="Add expenses" onPress={after(() => openQuickAdd(category.id))} />
          ) : (
            <ActionRow icon={Sigma} label="Edit formula" onPress={after(() => openFormulaBuilder(category.id))} />
          )}
          <View className="my-1 h-px bg-border" />
          <ActionRow icon={Trash2} label="Delete" destructive disabled={remove.pending} onPress={after(() => void remove.run(category, all))} />
        </View>
      </Dialog>
    </>
  );
}
