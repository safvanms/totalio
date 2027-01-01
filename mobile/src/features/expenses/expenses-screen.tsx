import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { ArrowUpRight, Receipt, Shapes } from "lucide-react-native";
import { Button, Card, Icon, Skeleton, Text, confirm } from "~/components/ui";
import { CategoryIcon, EmptyState, ErrorState, PageHeader } from "~/components/shared/common";
import { DateRangeFilter } from "~/components/shared/date-range-filter";
import { Screen } from "~/components/layout/screen";
import { useCategories, useDeleteExpenses, useExpensePoints, useExpenses } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { periodWords } from "~/lib/period";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn, formatPercent, pluralize } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { baseTotals, countByCategory, totalOf } from "@/lib/analytics";
import { describeRange } from "@/lib/dates";
import type { Expense } from "@/lib/types";
import { ExpenseList } from "./expense-list";
import { InlineAddRow } from "./inline-add-row";
import { CategorySelect, EarlierEntriesHint, ExpensesNav, LoadingDots, Pagination } from "./parts";

/** Expenses by category (the website's /expenses on a phone): pick a category, see its totals and entries, add more inline. */
export function ExpensesScreen() {
  const { data: categories, isLoading, error, refetch } = useCategories();
  const { state: rangeState, range, setState: setRange } = useDateRange("expenses");
  // The range in words ("this month", "last month"…) for empty charts and lists.
  const period = periodWords(rangeState, range);
  const pointsQ = useExpensePoints(range);
  const points = React.useMemo(() => pointsQ.data ?? [], [pointsQ.data]);
  const totalsLoading = pointsQ.isPlaceholderData || pointsQ.isLoading;
  const { money, dateFormat } = useFormat();
  const { openCategory } = useDialogs();
  const del = useDeleteExpenses();
  const t = useTerms();

  const normal = React.useMemo(() => (categories ?? []).filter((c) => c.type === "NORMAL"), [categories]);
  const byId = React.useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories]);
  const totals = React.useMemo(() => baseTotals(points), [points]);
  const counts = React.useMemo(() => countByCategory(points), [points]);
  const grand = totalOf(points);

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    if (normal.length && (!selectedId || !normal.some((c) => c.id === selectedId))) setSelectedId(normal[0].id);
  }, [normal, selectedId]);
  React.useEffect(() => setPage(1), [selectedId, range.from, range.to]);

  const selected = selectedId ? byId.get(selectedId) : undefined;
  const list = useExpenses({ categoryIds: selectedId ? [selectedId] : [], from: range.from, to: range.to, page, pageSize: 25, sort: "expenseDate", order: "desc" });

  const onDelete = async (e: Expense) => {
    const ok = await confirm({
      title: "Delete expense?",
      message: `"${e.particular}" will be permanently removed. Totals and formulas update immediately.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok) await del.mutateAsync([e.id]).catch(() => {});
  };

  const header = (
    <PageHeader title="Expenses">
      <View className="gap-3">
        <ExpensesNav />
        <DateRangeFilter state={rangeState} range={range} onChange={setRange} />
      </View>
    </PageHeader>
  );

  if (isLoading) {
    return (
      <Screen period={period}>
        {header}
        <View className="gap-4">
          <Card className="overflow-hidden">
            <View className="flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
              <View className="gap-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-20" />
              </View>
              <Skeleton className="h-7 w-24 rounded-lg" />
            </View>
            <View className="p-3">
              <Skeleton className="h-11" />
            </View>
          </Card>
          <Card className="overflow-hidden">
            <View className="flex-row items-center justify-between gap-3 border-b border-border p-4">
              <View className="flex-row items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-xl" />
                <View className="gap-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-40" />
                </View>
              </View>
              <Skeleton className="h-14 w-28 rounded-xl" />
            </View>
            <View className="gap-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </View>
          </Card>
        </View>
      </Screen>
    );
  }
  if (error) {
    return (
      <Screen period={period}>
        {header}
        <ErrorState error={error} onRetry={() => refetch()} />
      </Screen>
    );
  }

  if (!normal.length) {
    return (
      <Screen period={period}>
        {header}
        <Card>
          <EmptyState
            icon={Shapes}
            title={`No ${t.business ? "ledgers" : "expense categories"} yet`}
            description={t.business ? "Create a ledger such as Rent or Staff salaries, then start adding entries to it." : "Create a category such as Train Tickets, then start adding expenses to it."}
            action={<Button onPress={() => openCategory({ type: "NORMAL" })}>{`Create ${t.category}`}</Button>}
          />
        </Card>
      </Screen>
    );
  }

  const selTotal = selected ? totals.get(selected.id) ?? 0 : 0;

  return (
    <Screen period={period}>
      {header}
      {!totalsLoading && points.length === 0 && <EarlierEntriesHint range={range} onShow={setRange} className="mb-4" />}
      <View className="gap-4">
        {/* Category totals */}
        <Card className="overflow-hidden">
          <View className="flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
            <View className="min-w-0 flex-1">
              <Text className="text-sm font-semibold">{t.Category} totals</Text>
              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                {describeRange(range, dateFormat)}
              </Text>
            </View>
            <View className="rounded-lg border border-primary/20 bg-primary/10 px-2.5 py-1">
              {totalsLoading ? <LoadingDots /> : <Text className="text-sm font-bold text-primary">{money(grand)}</Text>}
            </View>
          </View>
          <View className="p-3">
            <CategorySelect categories={normal} value={selectedId} onChange={setSelectedId} />
          </View>
        </Card>

        {selected && (
          <Card className="overflow-hidden">
            <View className="flex-row items-start justify-between gap-3 border-b border-border p-4">
              <View className="min-w-0 flex-1 flex-row items-start gap-3">
                <CategoryIcon icon={selected.icon} color={selected.color} size="md" />
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="font-semibold">
                    <Text className="font-mono text-xs text-muted-foreground">{selected.code} </Text>
                    {selected.name}
                  </Text>
                  {totalsLoading ? (
                    <LoadingDots />
                  ) : (
                    <Text className="text-xs text-muted-foreground">
                      {pluralize(counts.get(selected.id) ?? 0, "entry", "entries")} · {formatPercent(grand ? (selTotal / grand) * 100 : 0)} of spending
                    </Text>
                  )}
                  <Pressable accessibilityRole="link" hitSlop={6} onPress={() => router.push(`/categories/${selected.id}`)} className="mt-1.5 flex-row items-center gap-1 self-start">
                    <Text className="text-xs font-medium text-primary">Details</Text>
                    <Icon as={ArrowUpRight} size={14} className="text-primary" />
                  </Pressable>
                </View>
              </View>
              {/* The category total, highlighted */}
              <View className="rounded-xl border px-3 py-1.5 shadow-sm" style={{ borderColor: `${selected.color}55`, backgroundColor: `${selected.color}14` }}>
                <View className="flex-row items-center justify-end gap-1.5">
                  <View className="h-2 w-2 rounded-full" style={{ backgroundColor: selected.color }} />
                  <Text className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total</Text>
                </View>
                <View className="min-h-7 items-end justify-center">{totalsLoading ? <LoadingDots /> : <Text className="text-lg font-bold leading-tight">{money(selTotal)}</Text>}</View>
              </View>
            </View>

            {list.isLoading ? (
              <View className="gap-2 p-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </View>
            ) : list.error ? (
              <View className="p-4">
                <ErrorState error={list.error} onRetry={() => list.refetch()} />
              </View>
            ) : !list.data?.items.length ? (
              <EmptyState compact icon={Receipt} title={`No expenses ${period}`} description="Add the first one below, or change the date range." />
            ) : (
              <View className={cn(list.isFetching && "opacity-70")}>
                <ExpenseList
                  items={list.data.items}
                  categoriesById={byId}
                  onDelete={onDelete}
                  showCategory={false}
                  footerTotal={list.data.sum}
                  footerLoading={list.isPlaceholderData}
                  footerLabel={list.data.pageCount > 1 ? `Total (${list.data.total} entries)` : "Total"}
                />
                {list.data.pageCount > 1 && <Pagination page={list.data.page} pageCount={list.data.pageCount} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
              </View>
            )}
            <InlineAddRow categoryId={selected.id} />
          </Card>
        )}
      </View>
    </Screen>
  );
}
