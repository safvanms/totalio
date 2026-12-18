import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, CalendarClock, Crown, FlaskConical, Hash, Layers, Plus, Receipt, Shapes, TrendingUp, Wallet } from "lucide-react-native";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Segmented, Skeleton, Text } from "~/components/ui";
import { CardSkeleton, CategoryIcon, EmptyState, ErrorState, PageHeader, StatCard } from "~/components/shared/common";
import { DateRangeFilter } from "~/components/shared/date-range-filter";
import { Screen } from "~/components/layout/screen";
import {
  CategoryDonut,
  CategoryShareBars,
  CountUp,
  CumulativeAreaChart,
  PeriodBarChart,
  TopCategoriesChart,
  TrendLineChart,
  type CategorySlice,
} from "~/components/charts";
import { useCategories, useExpensePoints } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { useFormat, useSettings } from "~/hooks/use-settings";
import { useAddExpenses } from "~/hooks/use-add-expenses";
import { useTerms } from "~/hooks/use-terms";
import { api } from "~/lib/api";
import { API_URL } from "~/lib/config";
import { cn, pluralize } from "~/lib/utils";
import { useUser } from "~/stores/auth-store";
import { useDialogs } from "~/stores/dialog-store";
import { autoInterval, categoryStats, effectiveBounds, summarize, timeSeries, type Interval } from "@/lib/analytics";
import { daysInRange, describeRange } from "@/lib/dates";
import { formulaToString } from "@/lib/formula";
import { BudgetSnapshot } from "./budget-snapshot";
import { SpendingHeatmap } from "./spending-heatmap";
import { CashInHandCard, OverspentCard, useCashPosition } from "./cash-card";
import { EarlierEntriesHint } from "./earlier-entries";
import { LoanSummaryCards } from "./loan-cards";
import { EmiReminders } from "~/features/emis/emi-ui";

/* The website's src/components/dashboard/dashboard-view.tsx, laid out as on a phone. */

/** Settings, with the "Try the demo" box highlighted. */
const openDemo = () => router.push({ pathname: "/settings", params: { highlight: "demo" } });

function ChartCard({ title, description, action, className, children }: { title: string; description?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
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

/** Two cards a row (the website's grid-cols-2); a lone last card takes the full row. */
function Pairs({ children, className }: { children: React.ReactNode[]; className?: string }) {
  const items = children.filter(Boolean);
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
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

function useUserGuide() {
  const { data } = useQuery({ queryKey: ["user-guide"], queryFn: () => api<{ url: string } | null>("/api/user-guide/info"), staleTime: 3_600_000 });
  return data?.url ? (data.url.startsWith("http") ? data.url : `${API_URL}${data.url}`) : null;
}

export function DashboardScreen() {
  const settings = useSettings();
  const { money, date, dateFormat, weekStartsOn } = useFormat();
  const { state, range, setState } = useDateRange("dashboard");
  const cats = useCategories();
  const pts = useExpensePoints(range);
  const { openCategory, showExpense } = useDialogs();
  const addExpenses = useAddExpenses();
  // Cash in hand follows the selected range: for a past range it shows the period that covered its last day.
  const cash = useCashPosition(range.to ?? undefined);
  const cashPos = cash.position;

  const [barInterval, setBarInterval] = React.useState<"month" | "year">("month");
  const [trendInterval, setTrendInterval] = React.useState<"day" | "week" | "month" | null>(null);

  const categories = React.useMemo(() => cats.data ?? [], [cats.data]);
  const points = React.useMemo(() => pts.data ?? [], [pts.data]);
  const summary = React.useMemo(() => summarize(categories, points, range), [categories, points, range]);
  const t = useTerms();
  const user = useUser();
  const guideUrl = useUserGuide();
  /** Never added an expense (only the starter categories): point them at the demo and the guide. */
  const brandNew = !user.isDemo && !user.viaAdmin && categories.every((c) => c.expenseCount === 0);
  const stats = React.useMemo(() => categoryStats(categories, points), [categories, points]);
  const slices: CategorySlice[] = React.useMemo(
    () => stats.filter((s) => s.category.type === "NORMAL").map((s) => ({ id: s.category.id, name: s.category.name, color: s.category.color, icon: s.category.icon, total: s.total })),
    [stats],
  );
  // The top-5 bar chart needs at least 5 categories (and spending in 2+ of them).
  const showBars = slices.length >= 5 && slices.filter((s) => s.total > 0).length >= 2;
  const bounds = effectiveBounds(range, points);
  const spanDays = bounds ? daysInRange(bounds.from, bounds.to) : 0;
  const autoTrend = autoInterval(spanDays);
  const trendIv: Interval = trendInterval ?? (autoTrend === "year" ? "month" : autoTrend);

  const barSeries = React.useMemo(() => timeSeries(points, range, barInterval, weekStartsOn), [points, range, barInterval, weekStartsOn]);
  const trendSeries = React.useMemo(() => timeSeries(points, range, trendIv, weekStartsOn), [points, range, trendIv, weekStartsOn]);
  const cumulative = React.useMemo(() => timeSeries(points, range, autoTrend, weekStartsOn), [points, range, autoTrend, weekStartsOn]);

  const byId = React.useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const calculated = stats.filter((s) => s.category.type === "CALCULATED");
  const recent = React.useMemo(() => [...points].sort((a, b) => (a.expenseDate < b.expenseDate ? 1 : -1)).slice(0, 6), [points]);
  const vis = settings.dashboard.visibleCharts;
  const rangeLabel = describeRange(range, dateFormat);

  const header = (
    <PageHeader title="Dashboard" description={`Your spending at a glance · ${rangeLabel}`}>
      <DateRangeFilter state={state} range={range} onChange={setState} />
    </PageHeader>
  );

  if (cats.error || pts.error) {
    return (
      <Screen>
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

  const loading = cats.isLoading || pts.isLoading;

  if (!loading && categories.length === 0) {
    return (
      <Screen>
        {header}
        <Card>
          <EmptyState
            icon={Shapes}
            title="Welcome to Totalio"
            description={
              t.business
                ? "Start by creating ledgers like Rent, Electricity or Staff salaries, then add your entries. Charts and insights appear automatically."
                : "Start by creating categories like Train Tickets or Food, then add your expenses. Charts and insights appear automatically."
            }
            action={
              <>
                <Button icon={Plus} onPress={() => openCategory({ type: "NORMAL" })}>
                  {`Create ${t.category}`}
                </Button>
                <Button variant="outline" onPress={openDemo}>
                  Try the demo
                </Button>
              </>
            }
          />
        </Card>
      </Screen>
    );
  }

  const valueText = "mt-1 text-xl font-semibold tracking-tight";

  return (
    <Screen>
      {header}

      {/* EMIs & bills due soon (✕ hides one until tomorrow) */}
      <EmiReminders className="mb-4" />

      {/* Summary */}
      <View className="gap-3" accessibilityLabel="Summary">
        <CashInHandCard position={cashPos} loading={cash.loading} asOf={cash.asOf} series={cash.series} />
        <OverspentCard position={cashPos} />
        <Pairs>
          {[
            <StatCard key="total" label="Total Expenses" icon={Wallet} tone="primary" loading={loading} value={<CountUp value={summary.totalExpenses} format={(n) => money(n)} className={valueText} />} sub={rangeLabel} />,
            <StatCard
              key="cats"
              label={`Total ${t.Categories}`}
              icon={Layers}
              tone="violet"
              loading={loading}
              value={<CountUp value={summary.totalCategories} className={valueText} />}
              sub={t.business ? `${summary.normalCategories} ledgers · ${summary.calculatedCategories} groups` : `${summary.normalCategories} normal · ${summary.calculatedCategories} calculated`}
            />,
            <StatCard
              key="entries"
              label="Expense Entries"
              icon={Hash}
              tone="sky"
              loading={loading}
              value={<CountUp value={summary.entryCount} className={valueText} />}
              sub={summary.days ? `over ${pluralize(summary.days, "day")}` : "No entries in range"}
            />,
            <StatCard
              key="highest"
              label="Highest Spending"
              icon={Crown}
              tone="amber"
              loading={loading}
              value={summary.highest ? summary.highest.category.name : "—"}
              sub={summary.highest ? <CountUp value={summary.highest.total} format={(n) => money(n)} className="mt-0.5 text-[11px] text-muted-foreground" /> : "No spending yet"}
            />,
            <StatCard key="avg" label="Average Expense" icon={TrendingUp} tone="success" loading={loading} value={<CountUp value={summary.averageExpense} format={(n) => money(n)} className={valueText} />} sub="per entry" />,
            <StatCard
              key="month"
              label="Current Month"
              icon={CalendarClock}
              tone="rose"
              loading={loading}
              value={<CountUp value={summary.currentMonthTotal} format={(n) => money(n)} className={valueText} />}
              sub="this month, within the selected range"
            />,
          ]}
        </Pairs>
      </View>

      {/* One card per calculated category: its total for the period and the formula behind it. */}
      {settings.dashboard.showCalculatedOnDashboard && !loading && calculated.length > 0 && (
        <Pairs className="mt-3">
          {calculated.map((s) => {
            const formula = s.category.formula?.length ? formulaToString(s.category.formula, (id) => byId.get(id)?.name ?? "?", { pretty: true }) : "No formula yet";
            return (
              <Pressable key={s.category.id} className="min-w-0 flex-1" onPress={() => router.push(`/categories/${s.category.id}`)} accessibilityRole="button">
                <Card className="h-full min-w-0 p-3.5">
                  <View className="flex-row items-start justify-between gap-2">
                    <Text numberOfLines={1} className="min-w-0 flex-1 text-xs font-medium leading-snug text-muted-foreground">
                      {s.category.name}
                    </Text>
                    <CategoryIcon icon={s.category.icon} color={s.category.color} size="sm" />
                  </View>
                  <View className="mt-auto min-w-0 pt-2">
                    {s.error ? (
                      <Text numberOfLines={1} className="text-sm font-medium text-destructive">
                        {s.error}
                      </Text>
                    ) : (
                      <CountUp value={s.total} format={(n) => money(n)} className="text-xl font-semibold tracking-tight" />
                    )}
                    <Text numberOfLines={1} className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {formula}
                    </Text>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </Pairs>
      )}

      {/* Borrowing & lending: combined amounts still open */}
      {!loading && <LoanSummaryCards className="mt-3" />}

      {/* Budgets: this month's that need attention first (hidden until one exists) */}
      {!loading && <BudgetSnapshot className="mt-4" />}

      {!loading && points.length === 0 && <EarlierEntriesHint range={range} onShow={setState} className="mt-4" />}
      {!loading && points.length === 0 && (
        <Card className="mt-4">
          <EmptyState
            compact
            icon={Receipt}
            title={brandNew ? "No expenses yet" : "No expenses in this period"}
            description={
              brandNew
                ? "Add your first expense to see your charts come alive. Not sure where to start? Take a quick demo with sample data; your own account isn't touched."
                : "Try a wider date range, or add an expense to see your charts come alive."
            }
            action={
              brandNew ? (
                <>
                  <Button icon={Plus} onPress={() => addExpenses()}>
                    Add expenses
                  </Button>
                  <Button variant="outline" icon={FlaskConical} onPress={openDemo}>
                    Try the demo
                  </Button>
                  {guideUrl ? (
                    <Button variant="ghost" icon={BookOpen} onPress={() => void WebBrowser.openBrowserAsync(guideUrl)}>
                      User guide (PDF)
                    </Button>
                  ) : null}
                </>
              ) : (
                <>
                  <Button icon={Plus} onPress={() => addExpenses()}>
                    Add expenses
                  </Button>
                  <Button variant="outline" onPress={() => setState({ preset: "all", from: null, to: null })}>
                    Show all time
                  </Button>
                </>
              )
            }
          />
        </Card>
      )}

      <View className="mt-4 gap-4">
        {loading ? (
          <>
            <CardSkeleton className="h-[340px]" />
            <CardSkeleton className="h-[340px]" />
            <CardSkeleton className="h-[340px]" />
          </>
        ) : (
          <>
            {vis.heatmap && <SpendingHeatmap />}
            {vis.bars && showBars && (
              <ChartCard title={`Expenses by ${t.Category}`} description={`Top 4 ${t.categories} and the rest as Others`}>
                <CategoryShareBars slices={slices} total={summary.totalExpenses} />
              </ChartCard>
            )}
            {vis.donut && (
              <ChartCard title={`${t.Category} Share`} description={`Share of spending per ${t.category}`}>
                <CategoryDonut slices={slices} total={summary.totalExpenses} />
              </ChartCard>
            )}
            {cashPos.state === "active" && cash.series.length > 1 && (
              <ChartCard title="Cash Balance" description={`Money left each day · ${describeRange({ from: cashPos.from, to: cashPos.to }, dateFormat)}`}>
                <CumulativeAreaChart data={cash.series} dataKey="total" name="Cash left" />
              </ChartCard>
            )}
            {vis.monthly && (
              <ChartCard
                title={barInterval === "month" ? "Monthly Expenses" : "Yearly Expenses"}
                description={barInterval === "month" ? "Total spent each month" : "Total spent each year"}
                action={
                  <Segmented
                    size="sm"
                    value={barInterval}
                    onChange={setBarInterval}
                    options={[
                      { value: "month", label: "Monthly" },
                      { value: "year", label: "Yearly" },
                    ]}
                  />
                }
              >
                <PeriodBarChart data={barSeries} />
              </ChartCard>
            )}
            {vis.trend && (
              <ChartCard
                title="Spending Trend"
                description="How your spending moves over time"
                action={
                  <Segmented
                    size="sm"
                    value={trendIv as "day" | "week" | "month"}
                    onChange={setTrendInterval}
                    options={[
                      { value: "day", label: "Daily" },
                      { value: "week", label: "Weekly" },
                      { value: "month", label: "Monthly" },
                    ]}
                  />
                }
              >
                <TrendLineChart data={trendSeries} />
              </ChartCard>
            )}
            {vis.top && (
              <ChartCard title={`Top Spending ${t.Categories}`} description="Ranked by amount spent">
                <TopCategoriesChart slices={slices} total={summary.totalExpenses} />
              </ChartCard>
            )}
            {vis.cumulative && (
              <ChartCard title="Cumulative Expenses" description="Running total across the selected period">
                <CumulativeAreaChart data={cumulative} />
              </ChartCard>
            )}

            <Card className="min-w-0">
              <CardHeader className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <CardTitle>Recent Expenses</CardTitle>
                  <CardDescription className="mt-1">Latest entries in this period</CardDescription>
                </View>
                <Button variant="ghost" size="sm" iconRight={ArrowRight} onPress={() => router.push("/expenses/history")}>
                  View all
                </Button>
              </CardHeader>
              <CardContent>
                {recent.length === 0 ? (
                  <Text className="py-8 text-center text-sm text-muted-foreground">No expenses in this period.</Text>
                ) : (
                  <View>
                    {recent.map((e, i) => {
                      const c = byId.get(e.categoryId);
                      return (
                        <Pressable
                          key={e.id}
                          onPress={() => showExpense(e.id)}
                          accessibilityRole="button"
                          className={cn("flex-row items-center gap-3 rounded-lg px-1 py-2.5 active:bg-muted/50", i > 0 && "border-t border-border")}
                        >
                          {c ? <CategoryIcon icon={c.icon} color={c.color} size="sm" /> : <Skeleton className="h-8 w-8" />}
                          <View className="min-w-0 flex-1">
                            <Text numberOfLines={1} className="text-sm font-medium">
                              {e.particular}
                            </Text>
                            <Text numberOfLines={1} className="text-xs text-muted-foreground">
                              {c?.name ?? "Unknown"} · {date(e.expenseDate)}
                            </Text>
                          </View>
                          <Text className="text-sm font-semibold tabular-nums">{money(e.amount)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </View>
    </Screen>
  );
}
