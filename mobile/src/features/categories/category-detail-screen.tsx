import * as React from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Hash,
  Layers,
  Pencil,
  Plus,
  Receipt,
  Sigma,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react-native";
import { autoInterval, calculatedHistory, categoryValues, effectiveBounds, formulaBreakdown, totalOf, type Interval } from "@/lib/analytics";
import { daysInRange, describeRange } from "@/lib/dates";
import { formulaToString } from "@/lib/formula";
import { sourceLabel } from "@/lib/sources";
import type { Category, DateRange, Expense, ExpensePoint } from "@/lib/types";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Icon, Segmented, Skeleton, Text } from "~/components/ui";
import { HeroGradient } from "~/components/shared/hero-gradient";
import { confirm } from "~/components/ui/confirm";
import { CategoryIcon, CategoryLabel, EmptyState, ErrorState, StatCard } from "~/components/shared/common";
import { ActionMenu } from "~/components/shared/action-menu";
import { DateRangeFilter } from "~/components/shared/date-range-filter";
import { Screen } from "~/components/layout/screen";
import { useCategories, useDeleteExpenses, useExpensePoints, useExpenses, type ExpenseQuery } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { periodWords, usePeriodWords } from "~/lib/period";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn, formatPercent } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { TokenChip } from "~/features/formula/token-chip";
import { openCategoryDetail, openFormulaBuilder, useDeleteCategoryFlow } from "./category-actions";
import { Motion } from "~/components/ui/motion";

/** One category (the website's /categories/[id]): totals, entries or formula, history and breakdown. */
export function CategoryDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const { data: categories, isLoading, error, refetch } = useCategories();
  const { state: rangeState, range, setState: setRange } = useDateRange("category");
  // The range in words ("this month", "last month"…) for empty charts and lists.
  const period = periodWords(rangeState, range);
  const { data: points = [], isLoading: pointsLoading, isFetching: pointsFetching } = useExpensePoints(range);
  const { openCategory, openQuickAdd } = useDialogs();
  const t = useTerms();
  const remove = useDeleteCategoryFlow();

  const all = React.useMemo(() => categories ?? [], [categories]);
  const category = all.find((c) => c.id === id);

  if (isLoading) {
    return (
      <Screen period={period} tabs={false}>
        <View className="flex-row items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-xl" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </View>
        </View>
        <DetailStatsSkeleton />
      </Screen>
    );
  }
  if (error) {
    return (
      <Screen period={period} tabs={false}>
        <ErrorState error={error} onRetry={() => refetch()} />
      </Screen>
    );
  }
  if (!category) {
    return (
      <Screen period={period} tabs={false}>
        <Stack.Screen options={{ title: t.Category }} />
        <Card>
          <EmptyState
            title={`${t.Category} not found`}
            description="It may have been deleted."
            action={
              <Button variant="outline" icon={ArrowLeft} onPress={() => (router.canGoBack() ? router.back() : router.replace("/categories"))}>
                {`Back to ${t.categories}`}
              </Button>
            }
          />
        </Card>
      </Screen>
    );
  }

  const dependents = all.filter((c) => category.dependentIds.includes(c.id));

  return (
    <Screen period={period} tabs={false}>
      <Stack.Screen options={{ title: category.name }} />
      <View className="mb-6 gap-4">
        <View className="flex-row items-start gap-4">
          <CategoryIcon icon={category.icon} color={category.color} size="lg" />
          <View className="min-w-0 flex-1">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text accessibilityRole="header" className="text-2xl font-semibold tracking-tight">
                {category.name}
              </Text>
              {category.type === "CALCULATED" ? (
                <Badge icon={Calculator}>Grouped</Badge>
              ) : (
                <Badge variant="secondary">Normal</Badge>
              )}
            </View>
            <Text className="mt-1 text-sm text-muted-foreground">
              <Text className="font-mono text-sm text-muted-foreground">{category.code}</Text>
              {category.description ? ` · ${category.description}` : ""}
            </Text>
          </View>
          <ActionMenu
            label={`Actions for ${category.name}`}
            title={category.name}
            subtitle={category.code}
            leading={<CategoryIcon icon={category.icon} color={category.color} />}
            actions={[
              { icon: Pencil, label: `Edit ${t.category}`, onPress: () => openCategory({ category }) },
              {
                icon: Trash2,
                label: `Delete ${t.category}`,
                destructive: true,
                disabled: remove.pending,
                onPress: async () => {
                  if (!(await remove.run(category, all))) return;
                  if (router.canGoBack()) router.back();
                  else router.replace("/categories");
                },
              },
            ]}
            vertical
            className="-mr-2"
          />
        </View>
        <View className="flex-row flex-wrap gap-2">
          {category.type === "NORMAL" ? (
            <Button size="sm" icon={Plus} onPress={() => openQuickAdd(category.id)}>
              {`Add to this ${t.category}`}
            </Button>
          ) : (
            <Button size="sm" icon={Sigma} onPress={() => openFormulaBuilder(category.id)}>
              Edit formula
            </Button>
          )}
        </View>
      </View>

      <View className="mb-5 gap-2">
        <View className="flex-row items-center gap-2">
          <Text className="text-sm font-medium text-muted-foreground">Period</Text>
          {pointsFetching && !pointsLoading ? (
            <View className="flex-row items-center gap-1.5" accessibilityRole="progressbar">
              <ActivityIndicator size="small" />
              <Text className="text-xs text-muted-foreground">Updating…</Text>
            </View>
          ) : null}
        </View>
        <DateRangeFilter state={rangeState} range={range} onChange={setRange} />
      </View>

      {pointsLoading ? (
        <DetailStatsSkeleton />
      ) : (
        <View className={cn(pointsFetching && "opacity-60")}>
          {category.type === "NORMAL" ? (
            <NormalDetail category={category} all={all} points={points} range={range} />
          ) : (
            <CalculatedDetail category={category} all={all} points={points} range={range} />
          )}
        </View>
      )}

      {dependents.length > 0 && (
        <Card className="mt-5">
          <CardHeader>
            <CardTitle>Used in formulas</CardTitle>
            <CardDescription>{`These ${t.calculatedPlural} recalculate automatically when this ${t.category} changes.`}</CardDescription>
          </CardHeader>
          <CardContent className="flex-row flex-wrap gap-2">
            {dependents.map((d) => (
              <Pressable key={d.id} onPress={() => openCategoryDetail(d.id)} className="max-w-full rounded-xl border border-border px-3 py-2 active:bg-accent">
                <CategoryLabel category={d} size="xs" />
              </Pressable>
            ))}
          </CardContent>
        </Card>
      )}
    </Screen>
  );
}

function DetailStatsSkeleton() {
  return (
    <View className="mt-5 gap-3">
      <View className="flex-row gap-3">
        <Skeleton className="h-24 flex-1 rounded-xl" />
        <Skeleton className="h-24 flex-1 rounded-xl" />
      </View>
      <View className="flex-row gap-3">
        <Skeleton className="h-24 flex-1 rounded-xl" />
        <Skeleton className="h-24 flex-1 rounded-xl" />
      </View>
      <Skeleton className="h-64 rounded-xl" />
    </View>
  );
}

/* Normal category ---------------------------------------------------------- */

type SortState = { sort: NonNullable<ExpenseQuery["sort"]>; order: "asc" | "desc" };

function NormalDetail({ category, points, range }: { category: Category; all: Category[]; points: ExpensePoint[]; range: DateRange }) {
  const words = usePeriodWords();
  const { money, dateFormat } = useFormat();
  const { openQuickAdd } = useDialogs();
  const t = useTerms();
  const mine = React.useMemo(() => points.filter((p) => p.categoryId === category.id), [points, category.id]);
  const total = totalOf(mine);
  const grand = totalOf(points);
  const largest = mine.reduce<ExpensePoint | null>((m, p) => (!m || p.amount > m.amount ? p : m), null);
  const [page, setPage] = React.useState(1);
  const [sort, setSort] = React.useState<SortState>({ sort: "expenseDate", order: "desc" });
  React.useEffect(() => setPage(1), [range.from, range.to, sort.sort, sort.order]);
  const list = useExpenses({ categoryIds: [category.id], from: range.from, to: range.to, page, pageSize: 20, sort: sort.sort, order: sort.order });
  const toggleSort = (k: SortState["sort"]) => setSort((s) => ({ sort: k, order: s.sort === k && s.order === "desc" ? "asc" : "desc" }));

  return (
    <>
      <View className="gap-3">
        <View className="flex-row gap-3">
          <StatCard label="Total in period" value={money(total)} sub={describeRange(range, dateFormat)} icon={Wallet} />
          <StatCard label="Entries" value={mine.length.toLocaleString()} sub={`${category.expenseCount.toLocaleString()} all time`} icon={Hash} tone="violet" />
        </View>
        <View className="flex-row gap-3">
          <StatCard label="Average entry" value={money(mine.length ? total / mine.length : 0)} sub={largest ? `Largest: ${money(largest.amount)}` : "No entries"} icon={TrendingUp} tone="sky" />
          <StatCard label="Share of spending" value={formatPercent(grand ? (total / grand) * 100 : 0)} sub={`of ${money(grand)} total`} icon={Layers} tone="success" />
        </View>
      </View>

      <Card className="mt-5 overflow-hidden">
        <View className="flex-row items-center justify-between gap-3 border-b border-border px-4 py-3">
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-semibold">Expense entries</Text>
            <Text className="text-xs text-muted-foreground">Tap a row for details</Text>
          </View>
          <View className="flex-row gap-1">
            <SortChip label="Date" active={sort.sort === "expenseDate"} order={sort.order} onPress={() => toggleSort("expenseDate")} />
            <SortChip label="Amount" active={sort.sort === "amount"} order={sort.order} onPress={() => toggleSort("amount")} />
          </View>
        </View>
        {list.isLoading ? (
          <View className="gap-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </View>
        ) : list.error ? (
          <View className="p-4">
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          </View>
        ) : !list.data?.items.length ? (
          <EmptyState compact icon={Receipt} title={`No entries ${words}`} description="Add one below. Totals and formulas update immediately." />
        ) : (
          <>
            {list.data.items.map((e, i) => (
              <Motion key={e.id}><ExpenseRow expense={e} last={i === list.data!.items.length - 1} /></Motion>
            ))}
            <View className="flex-row items-center justify-between border-t border-border bg-muted/30 px-4 py-3">
              <Text className="text-sm font-semibold">Total</Text>
              <Text className="text-sm font-semibold">{money(list.data.sum)}</Text>
            </View>
            {list.data.pageCount > 1 && (
              <View className="flex-row items-center justify-between border-t border-border px-4 py-2.5">
                <Text className="text-xs text-muted-foreground">
                  {(list.data.page - 1) * list.data.pageSize + 1}–{Math.min(list.data.total, list.data.page * list.data.pageSize)} of {list.data.total.toLocaleString()}
                </Text>
                <View className="flex-row gap-1">
                  <Button variant="outline" size="icon-sm" icon={ChevronLeft} accessibilityLabel="Previous page" disabled={list.data.page <= 1} onPress={() => setPage((p) => p - 1)} />
                  <Button
                    variant="outline"
                    size="icon-sm"
                    icon={ChevronRight}
                    accessibilityLabel="Next page"
                    disabled={list.data.page >= list.data.pageCount}
                    onPress={() => setPage((p) => p + 1)}
                  />
                </View>
              </View>
            )}
          </>
        )}
        <View className="border-t border-border p-3">
          <Button variant="ghost" icon={Plus} className="w-full justify-start" onPress={() => openQuickAdd(category.id)}>
            {`Add expenses to this ${t.category}`}
          </Button>
        </View>
      </Card>
    </>
  );
}

function SortChip({ label, active, order, onPress }: { label: string; active: boolean; order: "asc" | "desc"; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sort by ${label.toLowerCase()}`}
      onPress={onPress}
      className={cn("h-8 flex-row items-center gap-1 rounded-md px-2", active ? "bg-primary/10" : "active:bg-accent")}
    >
      <Text className={cn("text-xs font-medium", active ? "text-primary" : "text-muted-foreground")}>{label}</Text>
      {active ? <Icon as={order === "desc" ? ArrowDown : ArrowUp} size={12} className="text-primary" /> : null}
    </Pressable>
  );
}

/** An entry in the category's list (the website's ExpenseTable row, without the category column). */
function ExpenseRow({ expense: e, last }: { expense: Expense; last: boolean }) {
  const { money, date } = useFormat();
  const showExpense = useDialogs((s) => s.showExpense);
  const del = useDeleteExpenses();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${e.particular}, ${money(e.amount)}`}
      onPress={() => showExpense(e.id)}
      className={cn("flex-row items-center gap-3 px-4 py-3 active:bg-accent/60", !last && "border-b border-border")}
    >
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-sm font-medium">
          {e.particular}
        </Text>
        <Text numberOfLines={1} className="text-xs text-muted-foreground">
          {date(e.expenseDate)} · {sourceLabel(e)}
          {e.description ? ` · ${e.description}` : ""}
        </Text>
      </View>
      <Text className="text-sm font-semibold">{money(e.amount)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${e.particular}`}
        hitSlop={6}
        onPress={async () => {
          const ok = await confirm({ title: "Delete expense?", message: `"${e.particular}" will be permanently removed.`, confirmLabel: "Delete", destructive: true });
          if (ok) del.mutate([e.id]);
        }}
        className="h-8 w-8 items-center justify-center rounded-md active:bg-destructive/10"
      >
        <Icon as={Trash2} size={16} className="text-muted-foreground" />
      </Pressable>
    </Pressable>
  );
}

/* Calculated category ------------------------------------------------------ */

function CalculatedDetail({ category, all, points, range }: { category: Category; all: Category[]; points: ExpensePoint[]; range: DateRange }) {
  const t = useTerms();
  const { money, dateFormat } = useFormat();
  const byId = React.useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
  const { rows, result } = React.useMemo(() => formulaBreakdown(all, category, points), [all, category, points]);
  const values = React.useMemo(() => categoryValues(all, points), [all, points]);
  const rowsSum = rows.reduce((s, r) => s + (r.value ?? 0), 0);
  const isPureSum = (category.formula ?? []).every((x) => x.kind === "category" || (x.kind === "operator" && x.op === "+"));
  const resultText = result?.value === null || result === undefined ? "—" : money(result.value);

  if (!category.formula?.length) {
    return (
      <Card>
        <EmptyState
          icon={Sigma}
          title="No formula yet"
          description={`Build a formula to combine other ${t.categories} into this one.`}
          action={
            <Button icon={Sigma} onPress={() => openFormulaBuilder(category.id)}>
              Open formula builder
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <View className="gap-5">
      <Card className="overflow-hidden">
        <HeroGradient radius={0} contentStyle={{ padding: 20 }}>
          <Text className="text-xs font-medium uppercase tracking-wide text-white/70">Grouped total · {describeRange(range, dateFormat)}</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} className="mt-1 text-3xl font-semibold tracking-tight text-white">
            {resultText}
          </Text>
          {result?.error ? <Text className="mt-2 rounded-lg bg-white/15 px-3 py-1.5 text-sm text-white">{result.error}</Text> : null}
          <Text className="mt-3 font-mono text-sm text-white/85">
            {category.name} = {formulaToString(category.formula, (id) => byId.get(id)?.code ?? "?", { pretty: true })}
          </Text>
        </HeroGradient>
        <View className="p-4">
          <Text className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Formula</Text>
          <View className="flex-row flex-wrap items-center gap-2">
            {category.formula.map((tk) => (
              <TokenChip
                key={tk.id}
                token={tk}
                category={tk.kind === "category" ? byId.get(tk.categoryId) : undefined}
                value={tk.kind === "category" ? values.get(tk.categoryId)?.value ?? null : undefined}
                formatValue={(n) => money(n)}
                onPress={tk.kind === "category" && byId.has(tk.categoryId) ? () => openCategoryDetail(tk.categoryId) : undefined}
              />
            ))}
          </View>
        </View>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>History</CardTitle>
          <CardDescription>The formula is evaluated separately for each period using only that period's expenses.</CardDescription>
        </CardHeader>
        <CardContent>
          <HistoryBars categories={all} category={category} points={points} range={range} />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Breakdown</CardTitle>
          <CardDescription>{`Referenced ${t.categories} in this period`}</CardDescription>
        </CardHeader>
        <View className="flex-row border-y border-border bg-muted/30 px-4 py-2">
          <Text className="flex-1 text-xs font-medium text-muted-foreground">{t.Category}</Text>
          <Text className="w-28 text-right text-xs font-medium text-muted-foreground">Amount</Text>
          <Text className="w-14 text-right text-xs font-medium text-muted-foreground">Share</Text>
        </View>
        {rows.map((r) => (
          <Pressable key={r.category.id} onPress={() => openCategoryDetail(r.category.id)} className="flex-row items-center border-b border-border px-4 py-2.5 active:bg-accent/60">
            <View className="min-w-0 flex-1">
              <CategoryLabel category={r.category} size="xs" />
            </View>
            <Text numberOfLines={1} className={cn("w-28 text-right text-sm font-medium", r.value === null && "text-destructive")}>
              {r.value === null ? "error" : money(r.value)}
            </Text>
            <Text className="w-14 text-right text-sm text-muted-foreground">{formatPercent(r.share, 0)}</Text>
          </Pressable>
        ))}
        <View className="flex-row items-center bg-muted/30 px-4 py-3">
          <Text className="flex-1 text-sm font-semibold">{isPureSum ? "Total" : "Result"}</Text>
          <Text className="text-sm font-semibold">{resultText}</Text>
        </View>
        {!isPureSum && (
          <Text className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
            The formula uses operators other than addition, so the result ({resultText}) differs from the simple sum of referenced totals ({money(rowsSum)}).
          </Text>
        )}
      </Card>
    </View>
  );
}

/** The website's CalculatedHistoryChart as a scrollable bar list: per-period or running total. */
function HistoryBars({ categories, category, points, range }: { categories: Category[]; category: Category; points: ExpensePoint[]; range: DateRange }) {
  const words = usePeriodWords();
  const { money, weekStartsOn } = useFormat();
  const bounds = effectiveBounds(range, points);
  const auto: Interval = bounds ? autoInterval(daysInRange(bounds.from, bounds.to)) : "month";
  const [picked, setPicked] = React.useState<Interval | null>(null);
  const interval = ((picked ?? auto) === "year" ? "month" : picked ?? auto) as Exclude<Interval, "year">;
  const [mode, setMode] = React.useState<"period" | "cumulative">("period");
  const data = React.useMemo(() => calculatedHistory(categories, category.id, points, range, interval, weekStartsOn), [categories, category.id, points, range, interval, weekStartsOn]);
  const rows = data.map((d) => ({ key: d.key, label: d.label, value: mode === "period" ? d.value : d.cumulative, error: d.error }));
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value ?? 0)));
  const errors = data.filter((d) => d.error && d.value === null).length;
  const hasData = rows.some((r) => (r.value ?? 0) !== 0);

  return (
    <View className="gap-4">
      <Segmented
        size="sm"
        value={mode}
        onChange={setMode}
        options={[
          { value: "period", label: "Per period" },
          { value: "cumulative", label: "Running total" },
        ]}
      />
      <Segmented
        size="sm"
        value={interval}
        onChange={(v) => setPicked(v)}
        options={[
          { value: "day", label: "Daily" },
          { value: "week", label: "Weekly" },
          { value: "month", label: "Monthly" },
        ]}
      />
      {!hasData ? (
        <Text className="py-8 text-center text-sm text-muted-foreground">{`No expenses ${words}.`}</Text>
      ) : (
        <View className="gap-2">
          {rows.slice(-60).map((r) => (
            <View key={r.key} className="flex-row items-center gap-2">
              <Text numberOfLines={1} className="w-20 text-[12px] text-muted-foreground">
                {r.label}
              </Text>
              <View className="h-4 flex-1 overflow-hidden rounded bg-muted/60">
                {r.value !== null ? (
                  <View
                    className="h-full rounded"
                    style={{ width: `${Math.max(r.value ? 2 : 0, (Math.abs(r.value) / max) * 100)}%`, backgroundColor: r.value < 0 ? "#ef4444" : category.color }}
                  />
                ) : null}
              </View>
              <Text numberOfLines={1} className={cn("w-24 text-right text-[12px] font-medium", r.value === null && "text-destructive")}>
                {r.value === null ? "error" : money(r.value, true)}
              </Text>
            </View>
          ))}
          {rows.length > 60 ? <Text className="text-[12px] text-muted-foreground">Showing the latest 60 periods.</Text> : null}
        </View>
      )}
      {errors > 0 ? <Text className="text-xs text-destructive">{errors} period{errors === 1 ? "" : "s"} couldn't be calculated (e.g. division by zero).</Text> : null}
    </View>
  );
}
