import * as React from "react";
import { Pressable, View } from "react-native";
import { CloudOff, Eye, MoreHorizontal, Pencil, Trash2, type LucideIcon } from "lucide-react-native";
import { Checkbox, Dialog, Icon, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { useFormat } from "~/hooks/use-settings";
import { isLocalId } from "~/lib/outbox";
import { cn } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import type { Category, Expense } from "@/lib/types";
import { LoadingDots } from "./parts";

/** "View details / Edit / Delete" for one row (the website's RowActions dropdown, as a sheet). */
export function RowActionsSheet({ expense, onClose, onDelete }: { expense: Expense | null; onClose: () => void; onDelete: (e: Expense) => void }) {
  const { openExpense, showExpense } = useDialogs();
  const item = (icon: LucideIcon, label: string, run: () => void, destructive = false) => (
    <Pressable
      accessibilityRole="menuitem"
      onPress={() => {
        onClose();
        run();
      }}
      className="h-12 flex-row items-center gap-3 rounded-lg px-2 active:bg-accent"
    >
      <Icon as={icon} size={18} className={destructive ? "text-destructive" : "text-muted-foreground"} />
      <Text className={cn("text-[15px]", destructive && "text-destructive")}>{label}</Text>
    </Pressable>
  );
  return (
    <Dialog open={!!expense} onOpenChange={(o) => !o && onClose()} size="sm" title={expense?.particular} bodyClassName="gap-0 pb-6">
      {expense && (
        <>
          {item(Eye, "View details", () => showExpense(expense.id))}
          {item(Pencil, "Edit", () => openExpense({ expense }))}
          <View className="my-1 h-px bg-border" />
          {item(Trash2, "Delete", () => onDelete(expense), true)}
        </>
      )}
    </Dialog>
  );
}

/** One expense as a phone row: icon, particular, category · date, amount, actions (the website's card list). */
export const ExpenseRow = React.memo(function ExpenseRow({
  expense: e,
  category: c,
  showCategory,
  selected,
  onToggle,
  onActions,
  first,
}: {
  expense: Expense;
  category: Category | undefined;
  showCategory: boolean;
  selected?: boolean;
  onToggle?: (id: string) => void;
  onActions: (e: Expense) => void;
  first?: boolean;
}) {
  const { money, date } = useFormat();
  const showExpense = useDialogs((s) => s.showExpense);
  const pending = isLocalId(e.id);
  return (
    <View className={cn("flex-row items-center gap-3 px-4 py-3", !first && "border-t border-border", selected && "bg-primary/5")}>
      {onToggle && <Checkbox checked={!!selected} onCheckedChange={() => onToggle(e.id)} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${e.particular}, ${money(e.amount)}, ${date(e.expenseDate)}`}
        onPress={() => showExpense(e.id)}
        onLongPress={onToggle ? () => onToggle(e.id) : () => onActions(e)}
        className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-70"
      >
        {c && <CategoryIcon icon={c.icon} color={c.color} size="sm" />}
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-sm font-medium">
            {e.particular}
          </Text>
          <View className="flex-row items-center gap-1">
            {pending && <Icon as={CloudOff} size={11} className="text-warning" accessibilityLabel="Waiting to sync" />}
            <Text numberOfLines={1} className="shrink text-xs text-muted-foreground">
              {showCategory && c ? `${c.name} · ` : ""}
              {date(e.expenseDate)}
            </Text>
          </View>
        </View>
        <Text numberOfLines={1} className="max-w-[45%] text-right text-sm font-semibold">
          {money(e.amount)}
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Actions for ${e.particular}`} hitSlop={6} onPress={() => onActions(e)} className="h-9 w-9 items-center justify-center rounded-lg active:bg-accent">
        <Icon as={MoreHorizontal} size={18} className="text-muted-foreground" />
      </Pressable>
    </View>
  );
});

/** The bottom "Total" row under a list. */
export function TotalRow({ label, total, loading }: { label: string; total: number; loading?: boolean }) {
  const { money } = useFormat();
  return (
    <View className="flex-row items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-3">
      <Text className="text-sm font-semibold">{label}</Text>
      {loading ? (
        <LoadingDots />
      ) : (
        <Text numberOfLines={1} className="shrink text-base font-semibold">
          {money(total)}
        </Text>
      )}
    </View>
  );
}

/** A short list (a page of a category's expenses) rendered in place, with its actions sheet. */
export function ExpenseList({
  items,
  categoriesById,
  onDelete,
  showCategory = true,
  footerTotal,
  footerLoading,
  footerLabel = "Total",
}: {
  items: Expense[];
  categoriesById: Map<string, Category>;
  onDelete: (e: Expense) => void;
  showCategory?: boolean;
  footerTotal?: number;
  footerLoading?: boolean;
  footerLabel?: string;
}) {
  const [actionsFor, setActionsFor] = React.useState<Expense | null>(null);
  return (
    <View>
      {items.map((e, i) => (
        <ExpenseRow key={e.id} expense={e} category={categoriesById.get(e.categoryId)} showCategory={showCategory} onActions={setActionsFor} first={i === 0} />
      ))}
      {footerTotal !== undefined && <TotalRow label={footerLabel} total={footerTotal} loading={footerLoading} />}
      <RowActionsSheet expense={actionsFor} onClose={() => setActionsFor(null)} onDelete={onDelete} />
    </View>
  );
}
