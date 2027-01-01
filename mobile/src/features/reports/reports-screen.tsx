import * as React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, Calculator, Crown, FileBarChart, Hash, Minus, TrendingDown, Wallet } from "lucide-react-native";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Icon, Segmented, Text } from "~/components/ui";
import { CardSkeleton, CategoryLabel, EmptyState, ErrorState, PageHeader, StatCard } from "~/components/shared/common";
import { DateRangeFilter } from "~/components/shared/date-range-filter";
import { Screen } from "~/components/layout/screen";
import { CompareBarChart, CumulativeAreaChart, PeriodBarChart, TrendLineChart } from "~/components/charts";
import { useCategories, useExpensePoints } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { periodWords } from "~/lib/period";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn } from "~/lib/utils";
import type { RangeState } from "~/stores/ui-store";
import { autoInterval, categoryStats, effectiveBounds, formulaBreakdown, summarize, timeSeries, type CategoryStat, type Interval } from "@/lib/analytics";
import { daysInRange, describeRange, rangeForPreset } from "@/lib/dates";
import { formulaToString } from "@/lib/formula";
import type { Category, DateRange, ExpensePoint } from "@/lib/types";
import { fmtPct, pctChange, previousPeriod } from "@/components/reports/report-utils";
import { ExportMenu } from "./export-menu";
import type { ExportTable } from "./export";

/* The website's src/components/reports/report-view.tsx, laid out as on a phone. */

type Tab = "overview" | "categories" | "monthly" | "yearly" | "calculated" | "compare";

const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "categories", label: "Categories" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
  { value: "calculated", label: "Grouped" },
  { value: "compare", label: "Compare" },
];

/** Change indicator. For spending, an increase is flagged (icon + sign + colour), never colour alone. */
function Delta({ value, className }: { value: number | null; className?: string }) {
  const up = value === null || value > 0;
  const tone = up ? "text-destructive" : value! < 0 ? "text-success" : "text-muted-foreground";
  return (
    <View className={cn("flex-row items-center gap-0.5", className)}>
      <Icon as={up ? ArrowUpRight : value! < 0 ? ArrowDownRight : Minus} size={14} className={tone} />
      <Text className={cn("text-xs font-medium tabular-nums", tone)}>{fmtPct(value)}</Text>
    </View>
  );
}

function SectionCard({ title, description, action, children, className }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader className="gap-3">
        <View className="flex-row items-start justify-between gap-3">
          <View className="min-w-0 flex-1">
            <CardTitle>{title}</CardTitle>
            {description ? <CardDescription className="mt-1">{description}</CardDescription> : null}
          </View>
        </View>
        {action}
      </CardHeader>
      <CardContent className="min-w-0">{children}</CardContent>
    </Card>
  );
}

/** Two cards a row (the website's grid-cols-2). */
function Pairs({ children, className }: { children: React.ReactNode[]; className?: string }) {
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < children.length; i += 2) rows.push(children.slice(i, i + 2));
  return (
    <View className={cn("gap-3", className)}>
      {rows.map((r, i) => (
        <View key={i} className="flex-row gap-3">
          {r}
        </View>
      ))}
    </View>
  );
}

/** The website's TabsList: a scrolling row of pills. */
function TabsBar({ tabs, value, onChange }: { tabs: { value: Tab; label: string }[]; value: Tab; onChange: (t: Tab) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4 mb-4" contentContainerClassName="px-4">
      <View className="flex-row rounded-lg bg-muted p-1" accessibilityRole="tablist">
        {tabs.map((t) => {
          const active = t.value === value;
          return (
            <Pressable
              key={t.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(t.value)}
              className={cn("h-9 items-center justify-center rounded-md px-3.5", active ? "bg-card shadow-sm" : "shadow-none")}
            >
              <Text className={cn("text-[14px] font-medium", active ? "text-foreground" : "text-muted-foreground")}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

interface PeriodRow {
  key: string;
  label: string;
  count: number;
  total: number;
  change: number | null;
  first: boolean;
}

function periodRows(points: ExpensePoint[], range: DateRange, interval: "month" | "year", weekStartsOn: 0 | 1): PeriodRow[] {
  return timeSeries(points, range, interval, weekStartsOn).map((p, i, arr) => ({
    key: p.key,
    label: interval === "year" ? p.key : p.label,
    count: p.count,
    total: p.total,
    change: i === 0 ? null : pctChange(p.total, arr[i - 1].total),
    first: i === 0,
  }));
}

function ShareBar({ share, color }: { share: number; color: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <View className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, share))}%`, backgroundColor: color }} />
      </View>
      <Text className="w-12 text-right text-xs text-muted-foreground tabular-nums">{share.toFixed(1)}%</Text>
    </View>
  );
}

export function ReportsScreen() {
  const { money, dateFormat, weekStartsOn } = useFormat();
  const terms = useTerms();
  // Tab labels in the plan's wording (Business: Ledgers, Groups).
  const tabs = TABS.map((x) => (x.value === "categories" ? { ...x, label: terms.Categories } : x.value === "calculated" ? { ...x, label: terms.business ? "Groups" : x.label } : x));
  const { state, range, setState } = useDateRange("reports");
  // The range in words ("this month", "last month"…) for empty charts and lists.
  const period = periodWords(state, range);
  const [tab, setTab] = React.useState<Tab>("overview");
  const [overInterval, setOverInterval] = React.useState<Interval | null>(null);
  const [bOverride, setBOverride] = React.useState<RangeState | null>(null);

  const cats = useCategories();
  const pts = useExpensePoints(range);
  const categories = React.useMemo(() => cats.data ?? [], [cats.data]);
  const points = React.useMemo(() => pts.data ?? [], [pts.data]);

  // Compare: Range B defaults to the previous period of equal length.
  const prev = previousPeriod(range);
  const stateB: RangeState = bOverride ?? (prev ? { preset: "custom", ...prev } : { preset: "year", from: null, to: null });
  const rangeB: DateRange = React.useMemo(
    () => (stateB.preset === "custom" ? { from: stateB.from, to: stateB.to } : rangeForPreset(stateB.preset, weekStartsOn)),
    [stateB.preset, stateB.from, stateB.to, weekStartsOn],
  );
  const ptsB = useExpensePoints(rangeB);
  const pointsB = React.useMemo(() => ptsB.data ?? [], [ptsB.data]);

  const labelA = describeRange(range, dateFormat);
  const labelB = describeRange(rangeB, dateFormat);

  const summary = React.useMemo(() => summarize(categories, points, range), [categories, points, range]);
  const stats = React.useMemo(() => categoryStats(categories, points), [categories, points]);
  const normalStats = React.useMemo(() => stats.filter((s) => s.category.type === "NORMAL").sort((a, b) => b.total - a.total), [stats]);
  const calculated = React.useMemo(() => categories.filter((c) => c.type === "CALCULATED"), [categories]);
  const codeOf = React.useMemo(() => new Map(categories.map((c) => [c.id, c.code])), [categories]);
  const nameOf = React.useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const bounds = effectiveBounds(range, points);
  const autoIv = autoInterval(bounds ? daysInRange(bounds.from, bounds.to) : 0);
  const iv = overInterval ?? autoIv;
  const overTime = React.useMemo(() => timeSeries(points, range, iv, weekStartsOn), [points, range, iv, weekStartsOn]);
  const monthly = React.useMemo(() => periodRows(points, range, "month", weekStartsOn), [points, range, weekStartsOn]);
  const yearly = React.useMemo(() => periodRows(points, range, "year", weekStartsOn), [points, range, weekStartsOn]);
  const monthlySeries = React.useMemo(() => timeSeries(points, range, "month", weekStartsOn), [points, range, weekStartsOn]);
  const yearlySeries = React.useMemo(() => timeSeries(points, range, "year", weekStartsOn), [points, range, weekStartsOn]);

  const calcReports = React.useMemo(() => calculated.map((c) => ({ category: c, ...formulaBreakdown(categories, c, points) })), [calculated, categories, points]);

  const statsB = React.useMemo(() => categoryStats(categories, pointsB), [categories, pointsB]);
  const totalB = React.useMemo(() => summarize(categories, pointsB, rangeB).totalExpenses, [categories, pointsB, rangeB]);
  const compareRows = React.useMemo(() => {
    const bMap = new Map<string, CategoryStat>(statsB.map((s) => [s.category.id, s]));
    return stats
      .map((s) => {
        const b = bMap.get(s.category.id);
        const a = s.error ? 0 : s.total;
        const bv = b && !b.error ? b.total : 0;
        return { category: s.category, a, b: bv, diff: a - bv, pct: pctChange(a, bv) };
      })
      .filter((r) => r.a !== 0 || r.b !== 0)
      .sort((x, y) => Number(x.category.type === "CALCULATED") - Number(y.category.type === "CALCULATED") || y.a + y.b - (x.a + x.b));
  }, [stats, statsB]);

  /* Export tables -------------------------------------------------- */

  const fmtFormula = (c: Category) => (c.formula?.length ? formulaToString(c.formula, (id) => codeOf.get(id) ?? "?") : "");

  const tablesFor = (t: Tab): ExportTable[] => {
    const sub = `Period: ${labelA}`;
    switch (t) {
      case "overview":
        return [
          {
            title: "Summary",
            subtitle: sub,
            columns: [
              { key: "metric", header: "Metric" },
              { key: "value", header: "Value" },
            ],
            rows: [
              { metric: "Total expenses", value: money(summary.totalExpenses) },
              { metric: "Expense entries", value: summary.entryCount },
              { metric: "Average expense", value: money(summary.averageExpense) },
              { metric: "Average daily expense", value: money(summary.averageDaily) },
              { metric: "Days in period", value: summary.days },
              { metric: `Highest spending ${terms.category}`, value: summary.highest ? `${summary.highest.category.name} (${money(summary.highest.total)})` : "-" },
              { metric: `Lowest spending ${terms.category}`, value: summary.lowest ? `${summary.lowest.category.name} (${money(summary.lowest.total)})` : "-" },
            ],
          },
          {
            title: "Expenses over time",
            subtitle: sub,
            columns: [
              { key: "period", header: "Period" },
              { key: "count", header: "Entries", numeric: true },
              { key: "total", header: "Total", money: true },
              { key: "cumulative", header: "Cumulative", money: true },
            ],
            rows: overTime.map((p) => ({ period: p.label, count: p.count, total: p.total, cumulative: p.cumulative })),
          },
        ];
      case "categories":
        return [
          {
            title: `${terms.Category}-wise expenses`,
            subtitle: sub,
            columns: [
              { key: "code", header: "Code" },
              { key: "name", header: terms.Category },
              { key: "count", header: "Entries", numeric: true },
              { key: "total", header: "Total", money: true },
              { key: "share", header: "Share %", numeric: true },
              { key: "avg", header: "Avg / entry", money: true },
            ],
            rows: normalStats.map((s) => ({
              code: s.category.code,
              name: s.category.name,
              count: s.count,
              total: s.total,
              share: Number(s.share.toFixed(2)),
              avg: s.count ? Math.round((s.total / s.count) * 100) / 100 : 0,
            })),
            footer: { code: "", name: "Total", count: summary.entryCount, total: summary.totalExpenses, share: summary.totalExpenses > 0 ? 100 : 0, avg: summary.averageExpense },
          },
        ];
      case "monthly":
      case "yearly": {
        const rows = t === "monthly" ? monthly : yearly;
        return [
          {
            title: t === "monthly" ? "Monthly expenses" : "Yearly expenses",
            subtitle: sub,
            columns: [
              { key: "period", header: t === "monthly" ? "Month" : "Year" },
              { key: "count", header: "Entries", numeric: true },
              { key: "total", header: "Total", money: true },
              { key: "change", header: "Change vs previous" },
            ],
            rows: rows.map((r) => ({ period: r.label, count: r.count, total: r.total, change: r.first ? "-" : fmtPct(r.change) })),
            footer: { period: "Total", count: summary.entryCount, total: summary.totalExpenses, change: "" },
          },
        ];
      }
      case "calculated":
        return calcReports.map((r) => ({
          title: `${r.category.code} ${r.category.name}`,
          subtitle: `Formula: ${fmtFormula(r.category) || "none"} · ${sub}`,
          columns: [
            { key: "code", header: "Code" },
            { key: "name", header: `Referenced ${terms.category}` },
            { key: "amount", header: "Amount", money: true },
            { key: "share", header: "Contribution %", numeric: true },
          ],
          rows: r.rows.map((b) => ({ code: b.category.code, name: b.category.name, amount: b.value ?? (b.error ? `Error: ${b.error}` : 0), share: Number(b.share.toFixed(2)) })),
          footer: { code: "", name: "Result", amount: r.result?.value ?? (r.result?.error ? `Error: ${r.result.error}` : 0), share: "" },
        }));
      case "compare":
        return [
          {
            title: "Period comparison",
            subtitle: `A: ${labelA} · B: ${labelB}`,
            columns: [
              { key: "code", header: "Code" },
              { key: "name", header: terms.Category },
              { key: "a", header: "Range A", money: true },
              { key: "b", header: "Range B", money: true },
              { key: "diff", header: "Difference", money: true },
              { key: "pct", header: "Change" },
            ],
            rows: compareRows.map((r) => ({
              code: r.category.code,
              name: r.category.type === "CALCULATED" ? `${r.category.name} (${terms.business ? "group" : "calculated"})` : r.category.name,
              a: r.a,
              b: r.b,
              diff: Math.round(r.diff * 100) / 100,
              pct: fmtPct(r.pct),
            })),
            footer: {
              code: "",
              name: "Total expenses",
              a: summary.totalExpenses,
              b: totalB,
              diff: Math.round((summary.totalExpenses - totalB) * 100) / 100,
              pct: fmtPct(pctChange(summary.totalExpenses, totalB)),
            },
          },
        ];
    }
  };

  const allTables = () => TABS.flatMap((t) => tablesFor(t.value));

  /* Render --------------------------------------------------------- */

  const header = (
    <PageHeader title="Reports & Analytics">
      <DateRangeFilter state={state} range={range} onChange={setState} />
      <View className="flex-row gap-2">
        <ExportMenu
          className="flex-1"
          getTables={() => tablesFor(tab)}
          filename={`totalio-${tab}-report`}
          heading={`${terms.appName} – ${tabs.find((t) => t.value === tab)?.label} report`}
          period={labelA}
          label="Export tab"
          disabled={!points.length && tab !== "compare"}
        />
        <ExportMenu className="flex-1" getTables={allTables} filename="totalio-full-report" heading="Totalio – Full report" period={labelA} label="Full report" variant="default" disabled={!categories.length} />
      </View>
    </PageHeader>
  );

  if (cats.error || pts.error) {
    return (
      <Screen period={period}>
        {header}
        <ErrorState
          error={cats.error ?? pts.error}
          onRetry={() => {
            void cats.refetch();
            void pts.refetch();
          }}
        />
      </Screen>
    );
  }

  if (cats.isLoading || pts.isLoading) {
    return (
      <Screen period={period}>
        {header}
        <View className="gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton className="h-[320px]" lines={6} />
        </View>
      </Screen>
    );
  }

  if (!categories.length) {
    return (
      <Screen period={period}>
        {header}
        <Card>
          <EmptyState
            icon={FileBarChart}
            title="No data to report yet"
            description="Create categories and add expenses to unlock reports."
            action={<Button onPress={() => router.push("/categories")}>Go to categories</Button>}
          />
        </Card>
      </Screen>
    );
  }

  const noData = points.length === 0;
  const noDataCard = (
    <Card>
      <EmptyState compact icon={BarChart3} title={`No expenses ${period}`} description="Choose a different date range to see this report." />
    </Card>
  );

  return (
    <Screen period={period}>
      {header}
      <TabsBar tabs={tabs} value={tab} onChange={setTab} />

      {/* Overview -------------------------------------------------- */}
      {tab === "overview" && (
        <View className="gap-4">
          <Pairs>
            {[
              <StatCard key="t" label="Total Expenses" icon={Wallet} value={money(summary.totalExpenses)} sub={`${summary.entryCount.toLocaleString()} entries`} />,
              <StatCard key="d" label="Average Daily" icon={CalendarDays} tone="sky" value={money(summary.averageDaily)} sub={`over ${summary.days} day${summary.days === 1 ? "" : "s"}`} />,
              <StatCard key="e" label="Expense Entries" icon={Hash} tone="violet" value={summary.entryCount.toLocaleString()} sub={`avg ${money(summary.averageExpense)} each`} />,
              <StatCard key="h" label={`Highest ${terms.Category}`} icon={Crown} tone="amber" value={summary.highest?.category.name ?? "—"} sub={summary.highest ? money(summary.highest.total) : "No spending"} />,
              <StatCard key="l" label={`Lowest ${terms.Category}`} icon={TrendingDown} tone="success" value={summary.lowest?.category.name ?? "—"} sub={summary.lowest ? money(summary.lowest.total) : "No spending"} />,
              <StatCard key="p" label="Days in Period" icon={CalendarDays} tone="rose" value={summary.days.toLocaleString()} sub={labelA} />,
            ]}
          </Pairs>
          {noData ? (
            noDataCard
          ) : (
            <>
              <SectionCard
                title="Total expenses over time"
                description="Spending per period"
                action={
                  <Segmented
                    size="sm"
                    value={iv}
                    onChange={setOverInterval}
                    options={[
                      { value: "day", label: "Daily" },
                      { value: "week", label: "Weekly" },
                      { value: "month", label: "Monthly" },
                      { value: "year", label: "Yearly" },
                    ]}
                  />
                }
              >
                <TrendLineChart data={overTime} />
              </SectionCard>
              <SectionCard title="Cumulative total" description="Running total across the period">
                <CumulativeAreaChart data={overTime} />
              </SectionCard>
            </>
          )}
        </View>
      )}

      {/* Categories ------------------------------------------------ */}
      {tab === "categories" &&
        (noData && !normalStats.some((s) => s.total) ? (
          noDataCard
        ) : (
          <SectionCard title={`${terms.Category}-wise expense report`} description={`${normalStats.length} ${terms.categories} · ${labelA}`}>
            <View>
              {normalStats.map((s, i) => (
                <Pressable key={s.category.id} onPress={() => router.push(`/categories/${s.category.id}`)} className={cn("py-3", i > 0 && "border-t border-border")}>
                  <View className="flex-row items-center justify-between gap-3">
                    <CategoryLabel category={s.category} showCode className="flex-1" />
                    <Text className="font-semibold tabular-nums">{money(s.total)}</Text>
                  </View>
                  <View className="mt-2">
                    <ShareBar share={s.share} color={s.category.color} />
                  </View>
                  <Text className="mt-1 text-xs text-muted-foreground">
                    {s.count} entr{s.count === 1 ? "y" : "ies"} · avg {money(s.count ? s.total / s.count : 0)}
                  </Text>
                </Pressable>
              ))}
              <View className="flex-row justify-between border-t border-border py-3">
                <Text className="font-semibold">Total</Text>
                <Text className="font-semibold tabular-nums">{money(summary.totalExpenses)}</Text>
              </View>
            </View>
          </SectionCard>
        ))}

      {/* Monthly / Yearly ----------------------------------------- */}
      {(tab === "monthly" || tab === "yearly") &&
        (noData ? (
          noDataCard
        ) : (
          <View className="gap-4">
            <SectionCard title={tab === "monthly" ? "Monthly expenses" : "Yearly expenses"} description={labelA}>
              <PeriodBarChart data={tab === "monthly" ? monthlySeries : yearlySeries} />
            </SectionCard>
            <SectionCard title={tab === "monthly" ? "By month" : "By year"} description="Change compares with the previous period">
              <View className="overflow-hidden rounded-lg border border-border">
                <View className="flex-row bg-muted px-3 py-2">
                  <Text className="flex-1 text-xs font-medium text-muted-foreground">{tab === "monthly" ? "Month" : "Year"}</Text>
                  <Text className="w-14 text-right text-xs font-medium text-muted-foreground">Entries</Text>
                  <Text className="w-28 text-right text-xs font-medium text-muted-foreground">Total</Text>
                  <Text className="w-[4.5rem] text-right text-xs font-medium text-muted-foreground">Change</Text>
                </View>
                {[...(tab === "monthly" ? monthly : yearly)].reverse().map((r) => (
                  <View key={r.key} className="flex-row items-center border-t border-border px-3 py-2.5">
                    <Text numberOfLines={1} className="flex-1 text-sm font-medium">
                      {r.label}
                    </Text>
                    <Text className="w-14 text-right text-sm tabular-nums">{r.count}</Text>
                    <Text numberOfLines={1} className="w-28 text-right text-sm tabular-nums">
                      {money(r.total)}
                    </Text>
                    <View className="w-[4.5rem] items-end">{r.first ? <Text className="text-xs text-muted-foreground">—</Text> : <Delta value={r.change} />}</View>
                  </View>
                ))}
                <View className="flex-row items-center border-t border-border bg-muted/50 px-3 py-2.5">
                  <Text className="flex-1 text-sm font-semibold">Total</Text>
                  <Text className="w-14 text-right text-sm font-semibold tabular-nums">{summary.entryCount}</Text>
                  <Text numberOfLines={1} className="w-28 text-right text-sm font-semibold tabular-nums">
                    {money(summary.totalExpenses)}
                  </Text>
                  <View className="w-[4.5rem]" />
                </View>
              </View>
            </SectionCard>
          </View>
        ))}

      {/* Calculated ------------------------------------------------ */}
      {tab === "calculated" &&
        (calcReports.length === 0 ? (
          <Card>
            <EmptyState
              compact
              icon={Calculator}
              title={`No ${terms.calculatedPlural}`}
              description={terms.business ? "Add ledgers together with a formula, e.g. Staff A + Staff B = Staff salaries." : "Combine categories with a formula, e.g. Train + Bus + Flight tickets."}
              action={<Button onPress={() => router.push("/formula-builder")}>Open formula builder</Button>}
            />
          </Card>
        ) : (
          <View className="gap-4">
            {calcReports.map((r) => (
              <SectionCard
                key={r.category.id}
                title={r.category.name}
                description={labelA}
                action={
                  <Button variant="ghost" size="sm" className="self-start" onPress={() => router.push(`/categories/${r.category.id}`)}>
                    Details
                  </Button>
                }
              >
                <View className="mb-4 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
                  <Text className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Formula</Text>
                  <Text className="mt-0.5 font-mono text-sm">{fmtFormula(r.category) ? formulaToString(r.category.formula, (id) => codeOf.get(id) ?? "?", { pretty: true }) : "No formula yet"}</Text>
                  {r.category.formula?.length ? <Text className="mt-0.5 text-xs text-muted-foreground">{formulaToString(r.category.formula, (id) => nameOf.get(id) ?? "?", { pretty: true })}</Text> : null}
                </View>
                <View>
                  {r.rows.map((b, i) => (
                    <View key={b.category.id} className={cn("flex-row items-center gap-3 py-2.5", i > 0 && "border-t border-border")}>
                      <CategoryLabel category={b.category} size="xs" className="flex-1" />
                      <Text className="w-12 text-right text-xs text-muted-foreground tabular-nums">{b.share.toFixed(1)}%</Text>
                      {b.error ? (
                        <Text numberOfLines={1} className="max-w-[40%] text-xs text-destructive">
                          {b.error}
                        </Text>
                      ) : (
                        <Text numberOfLines={1} className="w-28 text-right text-sm font-medium tabular-nums">
                          {money(b.value)}
                        </Text>
                      )}
                    </View>
                  ))}
                </View>
                <View className="mt-2 flex-row items-center justify-between gap-3 border-t border-border pt-3">
                  <Text className="text-sm font-semibold">{r.category.name}</Text>
                  {r.result?.error ? (
                    <Badge variant="destructive" className="max-w-[60%]">
                      {r.result.error}
                    </Badge>
                  ) : (
                    <Text className="text-lg font-semibold text-primary tabular-nums">{money(r.result?.value ?? 0)}</Text>
                  )}
                </View>
              </SectionCard>
            ))}
          </View>
        ))}

      {/* Compare --------------------------------------------------- */}
      {tab === "compare" && (
        <View className="gap-4">
          <Card className="gap-4 p-4">
            <View className="min-w-0 gap-2">
              <View className="flex-row items-center gap-1.5">
                <View className="h-2.5 w-2.5 rounded-full bg-primary" />
                <Text className="text-[14px] font-medium">
                  Range A <Text className="text-[14px] font-normal text-muted-foreground">(page filter)</Text>
                </Text>
              </View>
              <DateRangeFilter state={state} range={range} onChange={setState} />
            </View>
            <View className="min-w-0 gap-2">
              <View className="flex-row flex-wrap items-center gap-2">
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2.5 w-2.5 rounded-full bg-success" />
                  <Text className="text-[14px] font-medium">Range B</Text>
                </View>
                {bOverride && prev ? (
                  <Pressable onPress={() => setBOverride(null)} hitSlop={8}>
                    <Text className="text-xs font-medium text-primary">Reset to previous period</Text>
                  </Pressable>
                ) : null}
              </View>
              <DateRangeFilter state={stateB} range={rangeB} onChange={setBOverride} />
            </View>
          </Card>

          <Pairs>
            {[
              <StatCard key="a" label="Range A total" icon={Wallet} value={money(summary.totalExpenses)} sub={labelA} />,
              <StatCard key="b" label="Range B total" icon={Wallet} tone="success" value={ptsB.isLoading ? "…" : money(totalB)} sub={labelB} />,
              <StatCard key="d" label="Difference" icon={BarChart3} tone="violet" value={money(summary.totalExpenses - totalB)} sub="A minus B" />,
              <StatCard
                key="c"
                label="Change"
                icon={summary.totalExpenses >= totalB ? ArrowUpRight : ArrowDownRight}
                tone={summary.totalExpenses > totalB ? "rose" : "success"}
                value={fmtPct(pctChange(summary.totalExpenses, totalB))}
                sub={summary.totalExpenses > totalB ? "More spent in A" : summary.totalExpenses < totalB ? "Less spent in A" : "No change"}
              />,
            ]}
          </Pairs>

          {ptsB.error ? (
            <ErrorState error={ptsB.error} onRetry={() => void ptsB.refetch()} />
          ) : (
            <>
              <SectionCard title={`By ${terms.category}`} description={terms.business ? "Ledgers, A vs B" : "Normal categories, A vs B"}>
                <CompareBarChart labelA="Range A" labelB="Range B" rows={compareRows.filter((r) => r.category.type === "NORMAL").map((r) => ({ name: r.category.name, a: r.a, b: r.b }))} />
              </SectionCard>
              <SectionCard title="Comparison table" description="Positive change means more was spent in Range A">
                {compareRows.length === 0 ? (
                  <Text className="py-8 text-center text-sm text-muted-foreground">No expenses in either period.</Text>
                ) : (
                  <View className="overflow-hidden rounded-lg border border-border">
                    {compareRows.map((r, i) => (
                      <View key={r.category.id} className={cn("gap-2 px-3 py-2.5", i > 0 && "border-t border-border")}>
                        <View className="flex-row items-center justify-between gap-2">
                          <CategoryLabel category={r.category} size="xs" className="flex-1" />
                          <Delta value={r.pct} />
                        </View>
                        <View className="flex-row justify-between">
                          <Text className="text-xs text-muted-foreground tabular-nums">A {money(r.a)}</Text>
                          <Text className="text-xs text-muted-foreground tabular-nums">B {money(r.b)}</Text>
                          <Text className="text-xs font-medium tabular-nums">Δ {money(r.diff)}</Text>
                        </View>
                      </View>
                    ))}
                    <View className="gap-2 border-t border-border bg-muted/50 px-3 py-2.5">
                      <View className="flex-row items-center justify-between">
                        <Text className="text-sm font-semibold">Total expenses</Text>
                        <Delta value={pctChange(summary.totalExpenses, totalB)} />
                      </View>
                      <View className="flex-row justify-between">
                        <Text className="text-xs font-semibold tabular-nums">A {money(summary.totalExpenses)}</Text>
                        <Text className="text-xs font-semibold tabular-nums">B {money(totalB)}</Text>
                        <Text className="text-xs font-semibold tabular-nums">Δ {money(summary.totalExpenses - totalB)}</Text>
                      </View>
                    </View>
                  </View>
                )}
              </SectionCard>
            </>
          )}
        </View>
      )}
    </Screen>
  );
}
