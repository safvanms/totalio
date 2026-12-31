import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Banknote, CalendarDays, Clock, CloudOff, FolderOpen, Landmark, MessageSquareText, NotebookText, Pencil, ReceiptText, Trash2, type LucideIcon } from "lucide-react-native";
import { Button, Dialog, Icon, Separator, Skeleton, Text, confirm } from "~/components/ui";
import { useCategories, useDeleteExpenses, useExpense } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { isLocalId } from "~/lib/outbox";
import { useDialogs } from "~/stores/dialog-store";
import { sourceLabel } from "@/lib/sources";
import { useTheme } from "~/lib/theme";
import { getCategoryIcon } from "@/lib/constants";

/** One detail: an icon in a soft tile, a small label, then the value. */
function Item({ icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <View className="flex-row items-start gap-3">
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-muted">
        <Icon as={icon} size={18} className="text-muted-foreground" />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-[13px] text-muted-foreground">{label}</Text>
        {children}
      </View>
    </View>
  );
}

/** One expense: view, edit or delete it (the website's ExpenseDetailSheet). */
export function ExpenseDetailSheet() {
  const { expenseDetail, showExpense, openExpense } = useDialogs();
  const { data: expense, isLoading, error } = useExpense(expenseDetail.id);
  const { data: categories = [] } = useCategories();
  const del = useDeleteExpenses();
  const { money, date } = useFormat();
  const t = useTerms();
  const category = categories.find((c) => c.id === expense?.categoryId);
  const close = () => showExpense(null);
  const { colors } = useTheme();
  const tint = category?.color ?? colors.primary;
  const CategoryGlyph = (category ? getCategoryIcon(category.icon) : ReceiptText) as unknown as LucideIcon;
  const SourceGlyph = expense?.sourceType === "BANK" ? Landmark : Banknote;

  const remove = async () => {
    if (!expense) return;
    const ok = await confirm({
      title: "Delete this expense?",
      message: `"${expense.particular}" will be removed and all totals and formulas will update.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await del.mutateAsync([expense.id]).catch(() => {});
    close();
  };

  return (
    <Dialog
      open={!!expenseDetail.id}
      onOpenChange={(o) => !o && close()}
      size="lg"
      title="Expense details"
      bodyClassName="py-4"
      footer={
        expense ? (
          <View className="w-full flex-row gap-2">
            <Button variant="outline" icon={Trash2} className="flex-1" loading={del.isPending} onPress={remove}>
              Delete
            </Button>
            <Button
              icon={Pencil}
              className="flex-1"
              onPress={() => {
                close();
                openExpense({ expense });
              }}
            >
              Edit
            </Button>
          </View>
        ) : undefined
      }
    >
      {isLoading ? (
        <View className="gap-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-24" />
        </View>
      ) : error || !expense ? (
        <Text className="text-sm text-muted-foreground">This expense could not be found. It may have been deleted.</Text>
      ) : (
        <View className="gap-4">
          <View className="flex-row items-center gap-4">
            <Pressable
              accessibilityRole={category ? "link" : undefined}
              accessibilityLabel={category ? `Open ${category.name}` : undefined}
              disabled={!category}
              onPress={() => {
                if (!category) return;
                close();
                router.push(`/categories/${category.id}`);
              }}
              className="h-16 w-16 items-center justify-center rounded-2xl active:opacity-70"
              style={{ backgroundColor: `${tint}1f` }}
            >
              <CategoryGlyph color={tint} size={30} strokeWidth={1.8} />
            </Pressable>
            <View className="min-w-0 flex-1">
              <Text selectable numberOfLines={2} className="text-base font-medium text-muted-foreground">
                {expense.particular}
              </Text>
              <Text selectable numberOfLines={1} adjustsFontSizeToFit className="text-3xl font-bold tracking-tight">
                {money(expense.amount)}
              </Text>
            </View>
          </View>
          {isLocalId(expense.id) && (
            <View className="flex-row items-center gap-1.5 self-start rounded-full bg-warning/10 px-2.5 py-1">
              <Icon as={CloudOff} size={12} className="text-warning" />
              <Text className="text-xs text-warning">Waiting to sync</Text>
            </View>
          )}
          <Separator />
          <View className="gap-4">
            {category ? (
              <Item icon={FolderOpen} label={t.Category}>
                <Text className="text-[15px] font-medium">
                  {category.name}
                  <Text className="font-mono text-[13px] text-muted-foreground"> · {category.code}</Text>
                </Text>
              </Item>
            ) : null}
            <Item icon={CalendarDays} label="Date">
              <Text className="text-[15px] font-medium">{date(expense.expenseDate)}</Text>
            </Item>
            <Item icon={SourceGlyph} label="Paid from">
              <Text className="text-[15px] font-medium">{sourceLabel(expense)}</Text>
            </Item>
            <Item icon={MessageSquareText} label="Description">
              <Text selectable className="text-[15px] font-medium">
                {expense.description || "None"}
              </Text>
            </Item>
            <Item icon={NotebookText} label="Notes">
              <Text selectable className="text-[15px] font-medium">
                {expense.notes || "None"}
              </Text>
            </Item>
          </View>
          <Separator />
          <View className="flex-row items-center gap-1.5">
            <Icon as={Clock} size={14} className="text-muted-foreground" />
            <Text className="flex-1 text-xs text-muted-foreground">
              Created {new Date(expense.createdAt).toLocaleString()}
              {expense.updatedAt !== expense.createdAt ? ` • Updated ${new Date(expense.updatedAt).toLocaleString()}` : ""}
            </Text>
          </View>
        </View>
      )}
    </Dialog>
  );
}
