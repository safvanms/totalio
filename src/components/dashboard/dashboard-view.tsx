"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Crown,
  FlaskConical,
  Hash,
  Layers,
  Plus,
  Receipt,
  Shapes,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/select";
import { CardSkeleton, CategoryIcon, EmptyState, ErrorState, PageHeader, StatCard } from "@/components/shared/common";
import { EarlierEntriesHint } from "@/components/shared/earlier-entries";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import {
  CategoryDonut,
  CategoryShareBars,
  CumulativeAreaChart,
  PeriodBarChart,
  TopCategoriesChart,
  TrendLineChart,
  type CategorySlice,
} from "@/components/charts";
import { useCategories, useExpensePoints } from "@/hooks/use-data";
import { useDateRange } from "@/hooks/use-date-range";
import { useFormat, useSettings } from "@/hooks/use-settings";
import { autoInterval, categoryStats, effectiveBounds, summarize, timeSeries, type Interval } from "@/lib/analytics";
import { daysInRange, describeRange } from "@/lib/dates";
import { formulaToString } from "@/lib/formula";
import { cn, pluralize } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";
import { useAddExpenses } from "@/hooks/use-add-expenses";
import { CountUp } from "@/components/shared/count-up";
import { CashInHandCard, OverspentCard, useCashPosition } from "@/components/cash/cash-summary";
import { LoanSummaryCards } from "@/components/cash/loans";
import { BudgetSnapshot } from "@/components/budgets/budget-snapshot";
import { EmiReminders } from "@/components/emis/emi-ui";
import { SpendingHeatmap } from "./spending-heatmap";
import { useTerms } from "@/hooks/use-terms";
import { useUserGuide } from "@/hooks/use-user-guide";
import { useUser } from "@/components/auth/user-context";

/** Settings, with the "Try the demo" box highlighted. */
const DEMO_HIGHLIGHT_URL = "/settings?highlight=demo#demo";

function ChartCard({
  title,
  description,
  action,
  className,
  children,
  top = false,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  /** Keep the content at the top (lists). Charts are centred so a taller neighbour never leaves a gap under them. */
  top?: boolean;
}) {
  return (
    <Card className={cn("flex min-w-0 flex-col animate-fade-in", className)}>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription className="mt-1">{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent className={cn("flex min-w-0 flex-1 flex-col", !top && "justify-center")}>{children}</CardContent>
    </Card>
  );
}

export function DashboardView() {
  const settings = useSettings();
  const { money, date, dateFormat, weekStartsOn } = useFormat();
  const { state, range, setState } = useDateRange("dashboard");
  const cats = useCategories();
  const pts = useExpensePoints(range);
  const { openCategory, showExpense } = useDialogs();
  const addExpenses = useAddExpenses();
  // Cash in hand follows the selected range: for a past range (e.g. Previous
  // Month) it shows the money of the period that covered its last day.
  const cash = useCashPosition(range.to ?? undefined);
  const cashPos = cash.position;

  const [barInterval, setBarInterval] = useState<"month" | "year">("month");
  const [trendInterval, setTrendInterval] = useState<"day" | "week" | "month" | null>(null);

  const categories = useMemo(() => cats.data ?? [], [cats.data]);
  const points = useMemo(() => pts.data ?? [], [pts.data]);

  const summary = useMemo(() => summarize(categories, points, range), [categories, points, range]);
  const t = useTerms();
  const user = useUser();
  const guideUrl = useUserGuide();
  /** Never added an expense (only the starter categories): point them at the demo and the guide. */
  const brandNew = !user.isDemo && !user.viaAdmin && categories.every((c) => c.expenseCount === 0);
  const stats =useMemo(() => categoryStats(categories, points), [categories, points]);
  const slices: CategorySlice[] = useMemo(
    () =>
      stats
        .filter((s) => s.category.type === "NORMAL")
        .map((s) => ({ id: s.category.id, name: s.category.name, color: s.category.color, icon: s.category.icon, total: s.total })),
    [stats],
  );
  // The top-5 bar chart needs at least 5 categories (and spending in 2+ of them, so it's never one 100% bar).
  const showBars = slices.length >= 5 && slices.filter((s) => s.total > 0).length >= 2;
  const bounds = effectiveBounds(range, points);
  const spanDays = bounds ? daysInRange(bounds.from, bounds.to) : 0;
  const autoTrend = autoInterval(spanDays);
  const trendIv: Interval = trendInterval ?? (autoTrend === "year" ? "month" : autoTrend);

  const barSeries = useMemo(() => timeSeries(points, range, barInterval, weekStartsOn), [points, range, barInterval, weekStartsOn]);
  const trendSeries = useMemo(() => timeSeries(points, range, trendIv, weekStartsOn), [points, range, trendIv, weekStartsOn]);
  const cumulative = useMemo(() => timeSeries(points, range, autoTrend, weekStartsOn), [points, range, autoTrend, weekStartsOn]);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const calculated = stats.filter((s) => s.category.type === "CALCULATED");
  const recent = useMemo(() => [...points].sort((a, b) => (a.expenseDate < b.expenseDate ? 1 : -1)).slice(0, 6), [points]);
  const vis = settings.dashboard.visibleCharts;
  /** Visible half-width chart cards before "Recent Expenses". */
  const halfCards = [vis.heatmap, vis.bars && showBars, vis.donut, vis.top, vis.cumulative].filter(Boolean).length;
  const rangeLabel = describeRange(range, dateFormat);

  const header = (
    <PageHeader
      title="Dashboard"
      description={`Your spending at a glance · ${rangeLabel}`}
      // "Add expenses" is in the header (larger screens) and the floating button (phones).
    >
      <DateRangeFilter state={state} range={range} onChange={setState} />
    </PageHeader>
  );

  if (cats.error || pts.error) {
    return (
      <>
        {header}
        <ErrorState
          error={cats.error ?? pts.error}
          onRetry={() => {
            cats.refetch();
            pts.refetch();
          }}
        />
      </>
    );
  }

  const loading = cats.isLoading || pts.isLoading;

  if (!loading && categories.length === 0) {
    return (
      <>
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
                <Button onClick={() => openCategory({ type: "NORMAL" })}>
                  <Plus /> Create {t.category}
                </Button>
                <Button variant="outline" asChild>
                  <Link href={DEMO_HIGHLIGHT_URL}>Try the demo</Link>
                </Button>
              </>
            }
          />
        </Card>
      </>
    );
  }

  return (
    <>
      {header}

      {/* EMIs & bills due soon (✕ hides one until tomorrow) */}
      <EmiReminders className="mb-4 sm:mb-5" />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        <CashInHandCard position={cashPos} loading={cash.loading} className="col-span-2" asOf={cash.asOf} series={cash.series} compact />
        <OverspentCard position={cashPos} className="col-span-2" />
        <StatCard
          label="Total Expenses"
          icon={Wallet}
          tone="primary"
          loading={loading}
          value={<CountUp value={summary.totalExpenses} format={(n) => money(n)} />}
          sub={rangeLabel}
        />
        <StatCard
          label={`Total ${t.Categories}`}
          icon={Layers}
          tone="violet"
          loading={loading}
          value={<CountUp value={summary.totalCategories} />}
          sub={t.business ? `${summary.normalCategories} ledgers · ${summary.calculatedCategories} groups` : `${summary.normalCategories} normal · ${summary.calculatedCategories} calculated`}
        />
        <StatCard
          label="Expense Entries"
          icon={Hash}
          tone="sky"
          loading={loading}
          value={<CountUp value={summary.entryCount} />}
          sub={summary.days ? `over ${pluralize(summary.days, "day")}` : "No entries in range"}
        />
        <StatCard
          label="Highest Spending"
          icon={Crown}
          tone="amber"
          loading={loading}
          value={summary.highest ? summary.highest.category.name : "—"}
          sub={summary.highest ? <CountUp value={summary.highest.total} format={(n) => money(n)} /> : "No spending yet"}
        />
        <StatCard
          label="Average Expense"
          icon={TrendingUp}
          tone="success"
          loading={loading}
          value={<CountUp value={summary.averageExpense} format={(n) => money(n)} />}
          sub="per entry"
        />
        <StatCard
          label="Current Month"
          icon={CalendarClock}
          tone="rose"
          loading={loading}
          value={<CountUp value={summary.currentMonthTotal} format={(n) => money(n)} />}
          sub="this month, within the selected range"
        />
      </section>

      {/* One card per calculated category: its name, its total for the period, and the formula behind it. */}
      {settings.dashboard.showCalculatedOnDashboard && !loading && calculated.length > 0 && (
        <section aria-label={t.CalculatedPlural} className="mt-3 grid grid-cols-2 gap-3 sm:mt-5 sm:gap-5 [&>*:last-child:nth-child(odd)]:col-span-2">
          {calculated.map((s) => (
            <Link
              key={s.category.id}
              href={`/categories/${s.category.id}`}
              className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card className="flex h-full min-w-0 flex-col p-3 transition-shadow group-hover:shadow-elevated-hover xs:p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2 sm:gap-3">
                  <p className="min-w-0 truncate text-xs font-medium leading-snug text-muted-foreground sm:text-[13px]">{s.category.name}</p>
                  <CategoryIcon icon={s.category.icon} color={s.category.color} size="sm" />
                </div>
                <div className="mt-auto min-w-0 pt-2">
                  {s.error ? (
                    <p className="truncate text-sm font-medium text-destructive" title={s.error}>
                      {s.error}
                    </p>
                  ) : (
                    <div className="truncate text-lg font-semibold tracking-tight xs:text-xl sm:text-2xl">
                      <CountUp value={s.total} format={(n) => money(n)} />
                    </div>
                  )}
                  <p
                    className="mt-1 truncate font-mono text-[11px] text-muted-foreground sm:text-xs"
                    title={s.category.formula?.length ? formulaToString(s.category.formula, (id) => byId.get(id)?.name ?? "?", { pretty: true }) : undefined}
                  >
                    {s.category.formula?.length
                      ? formulaToString(s.category.formula, (id) => byId.get(id)?.name ?? "?", { pretty: true })
                      : "No formula yet"}
                  </p>
                </div>
              </Card>
            </Link>
          ))}
        </section>
      )}

      {/* Borrowing & lending: combined amounts still open (details on the Account page) */}
      {!loading && <LoanSummaryCards className="mt-3 sm:mt-5" />}

      {/* Budgets: this month's that need attention first (hidden until one exists) */}
      {!loading && <BudgetSnapshot className="mt-4 sm:mt-5 lg:mt-6" />}

      {!loading && points.length === 0 && <EarlierEntriesHint range={range} onShow={setState} className="mt-4 sm:mt-5 lg:mt-6" />}
      {!loading && points.length === 0 && (
        <Card className="mt-4 sm:mt-5 lg:mt-6">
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
                  <Button onClick={() => addExpenses()}>
                    <Plus /> Add expenses
                  </Button>
                  <Button variant="outline" asChild>
                    <Link href={DEMO_HIGHLIGHT_URL}>
                      <FlaskConical /> Try the demo
                    </Link>
                  </Button>
                  {guideUrl && (
                    <Button variant="ghost" asChild>
                      <a href={guideUrl} download>
                        <BookOpen /> User guide (PDF)
                      </a>
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button onClick={() => addExpenses()}>
                    <Plus /> Add expenses
                  </Button>
                  <Button variant="outline" onClick={() => setState({ preset: "all", from: null, to: null })}>
                    Show all time
                  </Button>
                </>
              )
            }
          />
        </Card>
      )}

      {/* Two columns on large screens; "dense" lets half-width cards pair up so no gaps are left. */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 sm:gap-5 lg:mt-6 lg:grid-flow-row-dense lg:grid-cols-2 lg:gap-6">
        {loading ? (
          <>
            <CardSkeleton className="h-[340px]" />
            <CardSkeleton className="h-[340px]" />
            <CardSkeleton className="h-[340px] lg:col-span-2" />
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
              <ChartCard
                title="Cash Balance"
                description={`Money left each day · ${describeRange({ from: cashPos.from, to: cashPos.to }, dateFormat)}`}
                className="lg:col-span-2"
              >
                <CumulativeAreaChart data={cash.series} dataKey="total" name="Cash left" />
              </ChartCard>
            )}
            {vis.monthly && (
              <ChartCard
                title={barInterval === "month" ? "Monthly Expenses" : "Yearly Expenses"}
                description={barInterval === "month" ? "Total spent each month" : "Total spent each year"}
                className="lg:col-span-2"
                action={
                  <Segmented
                    ariaLabel="Bar interval"
                    size="xs"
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
                className="lg:col-span-2"
                action={
                  <Segmented
                    ariaLabel="Trend interval"
                    size="xs"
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
              <ChartCard
                title="Cumulative Expenses"
                description="Running total across the selected period"
              >
                <CumulativeAreaChart data={cumulative} />
              </ChartCard>
            )}


            <ChartCard
              title="Recent Expenses"
              description="Latest entries in this period"
              top
              // Half-width cards pair up; if Recent would be left alone in its row, it takes the full row.
              className={cn(halfCards % 2 === 0 && "lg:col-span-2")}
              action={
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/expenses/history">
                    View all <ArrowRight />
                  </Link>
                </Button>
              }
            >
              {recent.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No expenses in this period.</p>
              ) : (
                <ul className="-mx-1 divide-y">
                  {recent.map((e) => {
                    const c = byId.get(e.categoryId);
                    return (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => showExpense(e.id)}
                          className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {c ? <CategoryIcon icon={c.icon} color={c.color} size="sm" /> : <Skeleton className="h-8 w-8" />}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{e.particular}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {c?.name ?? "Unknown"} · {date(e.expenseDate)}
                            </span>
                          </span>
                          <span className="tabular shrink-0 text-sm font-semibold">{money(e.amount)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ChartCard>
          </>
        )}
      </div>
    </>
  );
}
