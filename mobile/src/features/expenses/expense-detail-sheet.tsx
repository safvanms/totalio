import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { CalendarDays, CloudOff, Pencil, Trash2 } from "lucide-react-native";
import { Button, Dialog, Icon, Separator, Skeleton, Text, confirm } from "~/components/ui";
import { CategoryLabel } from "~/components/shared/common";
import { useCategories, useDeleteExpenses, useExpense } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { isLocalId } from "~/lib/outbox";
import { useDialogs } from "~/stores/dialog-store";
import { sourceLabel } from "@/lib/sources";
import { SourceIcon } from "./parts";

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</Text>
      {children}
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
      description="View, edit or delete this entry."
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
        <View className="gap-5">
          <View>
            <Text selectable className="text-lg font-semibold">
              {expense.particular}
            </Text>
            <Text selectable className="mt-1 text-3xl font-semibold tracking-tight">
              {money(expense.amount)}
            </Text>
            {isLocalId(expense.id) && (
              <View className="mt-2 flex-row items-center gap-1.5 self-start rounded-full bg-warning/10 px-2.5 py-1">
                <Icon as={CloudOff} size={12} className="text-warning" />
                <Text className="text-xs text-warning">Waiting to sync</Text>
              </View>
            )}
          </View>
          <View className="gap-4">
            <Item label={t.Category}>
              {category ? (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => {
                    close();
                    router.push(`/categories/${category.id}`);
                  }}
                  className="self-start rounded-lg active:opacity-70"
                >
                  <CategoryLabel category={category} showCode />
                </Pressable>
              ) : (
                <Text className="text-sm">—</Text>
              )}
            </Item>
            <Item label="Date">
              <View className="flex-row items-center gap-2">
                <Icon as={CalendarDays} size={16} className="text-muted-foreground" />
                <Text className="text-sm">{date(expense.expenseDate)}</Text>
              </View>
            </Item>
            <Item label="Paid from">
              <View className="flex-row items-center gap-2">
                <SourceIcon source={expense} className="text-muted-foreground" />
                <Text className="text-sm">{sourceLabel(expense)}</Text>
              </View>
            </Item>
            <Item label="Description">
              {expense.description ? (
                <Text selectable className="text-sm text-foreground/90">
                  {expense.description}
                </Text>
              ) : (
                <Text className="text-sm text-muted-foreground">None</Text>
              )}
            </Item>
            <Item label="Notes">
              {expense.notes ? (
                <Text selectable className="text-sm text-foreground/90">
                  {expense.notes}
                </Text>
              ) : (
                <Text className="text-sm text-muted-foreground">None</Text>
              )}
            </Item>
          </View>
          <Separator />
          <Text className="text-xs text-muted-foreground">
            Created {new Date(expense.createdAt).toLocaleString()}
            {expense.updatedAt !== expense.createdAt ? ` · Updated ${new Date(expense.updatedAt).toLocaleString()}` : ""}
          </Text>
        </View>
      )}
    </Dialog>
  );
}
