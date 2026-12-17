"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, PiggyBank, Plus, Trash2, CalendarDays, Repeat, BellRing, ListFilter, Wallet, ChartColumn, Lightbulb, Gauge, Activity, History, TrendingUp, TrendingDown, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from "@/components/ui/primitives";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/overlays";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CardSkeleton, CategoryIcon, EmptyState, ErrorState, PageHeader } from "@/components/shared/common";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useDeleteBudget, useSaveBudget } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import { useDialogs } from "@/stores/dialog-store";
import { addMonths, monthLabel, monthOf, type BudgetAnalysis, type BudgetOverview, type BudgetStatus, type Insight, type MonthKey } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { errorMessage } from "@/lib/api-client";
import { budgetHeadline, fmtPct, STATUS, StatusChip, TONE, TipIcon, useBudgetOverview } from "./budget-ui";
import { HistoryChart, MonthlyOverviewChart, OverviewChart } from "./budget-charts";
import { TodayCard, todayItems } from "./budget-today";
import { BudgetIconTile, budgetHue, DotBar, HealthGauge, Ring, StayOnTrack } from "./budget-visuals";

type Filter = "all" | "attention" | BudgetStatus;
type Sort = "attention" | "used" | "left" | "amount" | "name";

const ATTENTION: BudgetStatus[] = ["over", "risk", "warning"];

export function BudgetView() {
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const currentMonth = monthOf(todayKey());
  const month = picked ?? currentMonth;
  const { overview, loading, error, refetch, earliest } = useBudgetOverview(month);
  const openBudget = useDialogs((s) => s.openBudget);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<BudgetAnalysis | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const del = useDeleteBudget();
  const { money } = useFormat();

  const minMonth = earliest.slice(0, 7);
  const all = useMemo(() => (overview ? [...(overview.overall ? [overview.overall] : []), ...overview.items] : []), [overview]);
  const detail = all.find((a) => a.budget.id === detailId) ?? null;
  const isCurrent = month === currentMonth;

  // Arriving from the dashboard's "See all" (/budgets#today): scroll to today's card once it's there.
  const [fromLink, setFromLink] = useState(false);
  const ready = !!overview && !loading;
  useEffect(() => {
    if (!ready || typeof window === "undefined" || window.location.hash !== "#today") return;
    const el = document.getElementById("today");
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    setFromLink(true);
    const t = window.setTimeout(() => setFromLink(false), 2400);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return () => window.clearTimeout(t);
  }, [ready]);

  // Arriving from a dashboard budget row (/budgets?budget=<id>): open that budget's details.
  useEffect(() => {
    if (!ready || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("budget");
    if (!id) return;
    if (all.some((a) => a.budget.id === id)) setDetailId(id);
    params.delete("budget");
    const rest = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
  }, [ready, all]);

  const header = (
    <PageHeader
      title="Budgets"
      description="How much you have left this month, which budgets need attention, and what to do about it."
      actions={
        <>
          <MonthNav month={month} min={minMonth} max={currentMonth} onChange={(m) => setPicked(m === currentMonth ? null : m)} />
          <Button onClick={() => openBudget()} className="hidden md:inline-flex">
            <Plus /> Add budget
          </Button>
        </>
      }
    />
  );

  if (error) return (<>{header}<ErrorState error={error} onRetry={refetch} /></>);
  if (loading || !overview) return (<>{header}<BudgetSkeleton /></>);

  if (!all.length) {
    return (
      <>
        {header}
        <Card>
          <EmptyState
            icon={PiggyBank}
            title="No budgets yet"
            description="Pick a category and a monthly amount. Totalio tracks your pace each day, warns you before you overspend, and compares every month with the ones before."
            action={
              <Button onClick={() => openBudget()}>
                <Plus /> Set your first budget
              </Button>
            }
          />
        </Card>
        {overview.suggestions.length > 0 && <SuggestionsCard overview={overview} className="mt-5" />}
      </>
    );
  }

  return (
    <>
      {header}

      {/* 1. Where you stand */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3 lg:gap-6">
        <SummaryCard overview={overview} month={month} isCurrent={isCurrent} onOpenOverall={overview.overall ? () => setDetailId(overview.overall!.budget.id) : undefined} className="lg:col-span-2" />
        <StatusPanel overview={overview} filter={filter} onFilter={setFilter} />
      </div>

      {/* Today: what each budget allows today */}
      {isCurrent && <TodayCard overview={overview} highlight={fromLink} className="mt-4 sm:mt-5 lg:mt-6" />}

      {/* 2. Every budget, side by side */}
      <BudgetList
        items={overview.items}
        filter={filter}
        onFilter={setFilter}
        isCurrent={isCurrent}
        onOpen={setDetailId}
        onDelete={setDeleting}
        onAdd={() => openBudget()}
        className="mt-4 sm:mt-5 lg:mt-6"
      />
      {isCurrent && todayItems(overview).length > 0 && <StayOnTrack left={todayItems(overview).reduce((s, a) => s + a.leftToday, 0)} className="mt-3 sm:mt-4" />}

      {/* 3. What to do */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 sm:gap-5 lg:mt-6 lg:grid-cols-3 lg:gap-6">
        <AdviceCard overview={overview} onOpen={setDetailId} className={overview.suggestions.length ? "lg:col-span-2" : "lg:col-span-3"} />
        {overview.suggestions.length > 0 && <SuggestionsCard overview={overview} />}
      </div>

      {/* 4. Month by month */}
      <Card className="mt-4 min-w-0 sm:mt-5 lg:mt-6">
        <CardHeader>
          <CardTitle>Budgeted vs spent</CardTitle>
          <CardDescription>Your category budgets added up, month by month{isCurrent ? " (this month so far)" : ""}</CardDescription>
        </CardHeader>
        <CardContent>
          <OverviewChart data={overview.trend} />
        </CardContent>
      </Card>

      <BudgetDetailSheet a={detail} onClose={() => setDetailId(null)} onDelete={(a) => setDeleting(a)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this budget?"
        description={deleting ? `The ${money(deleting.budget.amount)} monthly budget for ${deleting.name} will be removed. Your expenses stay as they are.` : ""}
        loading={del.isPending}
        onConfirm={async () => {
          if (!deleting) return;
          await del.mutateAsync(deleting.budget.id);
          toast.success("Budget deleted");
          if (detailId === deleting.budget.id) setDetailId(null);
          setDeleting(null);
        }}
      />
    </>
  );
}

/* Month switcher ------------------------------------------------------------ */

function MonthNav({ month, min, max, onChange }: { month: MonthKey; min: MonthKey; max: MonthKey; onChange: (m: MonthKey) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border bg-card p-0.5 shadow-sm">
      <Button variant="ghost" size="icon-sm" aria-label="Previous month" disabled={month <= min} onClick={() => onChange(addMonths(month, -1))}>
        <ChevronLeft />
      </Button>
      <span className="min-w-[7.5rem] text-center text-sm font-medium tabular" aria-live="polite">
        {monthLabel(month, true)}
        {month === max && <span className="ml-1 text-xs font-normal text-muted-foreground">· now</span>}
      </span>
      <Button variant="ghost" size="icon-sm" aria-label="Next month" disabled={month >= max} onClick={() => onChange(addMonths(month, 1))}>
        <ChevronRight />
      </Button>
    </div>
  );
}

/* Summary ------------------------------------------------------------------- */

function SummaryCard({ overview, month, isCurrent, onOpenOverall, className }: { overview: BudgetOverview; month: MonthKey; isCurrent: boolean; onOpenOverall?: () => void; className?: string }) {
  const { money } = useFormat();
  const h = budgetHeadline(overview);
  const over = h.remaining < 0;
  const projectedOver = isCurrent && !over && h.projected > h.limit;
  const fill = Number.isFinite(h.usedPct) ? Math.min(100, Math.max(0, h.usedPct)) : 100;
  const level = spendLevel(h.usedPct, over, projectedOver);

  return (
    <Card className={cn("flex min-w-0 flex-col gap-4 p-4 sm:p-6", className)}>
      {/* Total budget */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">
            Total budget · {monthLabel(month, true)}
            {h.head && <span className="text-xs"> (overall)</span>}
          </p>
          <p className="tabular mt-1 truncate text-3xl font-semibold tracking-tight sm:text-4xl">{money(h.limit)}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400 text-white shadow-sm dark:bg-amber-500">
            <Wallet className="h-5 w-5" />
          </span>
          {onOpenOverall && (
            <Button variant="ghost" size="sm" className="-mr-2 h-7 px-2 text-xs text-primary hover:text-primary" onClick={onOpenOverall}>
              Details <ChevronRight />
            </Button>
          )}
        </div>
      </div>

      {/* Spent / Remaining */}
      <div className="grid grid-cols-2 gap-3">
        <SummaryTile label="Spent" value={money(h.spent)} tone={level} />
        <SummaryTile label={over ? "Overspent" : "Remaining"} value={money(Math.abs(h.remaining))} tone={level} />
      </div>

      {/* Progress */}
      <div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-sky-100 dark:bg-sky-400/15" role="progressbar" aria-label="Share of the budget spent" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fill)}>
          <div
            className={cn("h-full rounded-full transition-[width] duration-700 ease-out", over ? "bg-gradient-to-r from-amber-400 via-orange-500 to-red-600" : "bg-gradient-to-r from-green-500 via-amber-400 to-orange-500")}
            // Stretch the gradient over the whole track so the colour says how far along you are.
            style={{ width: `${fill}%`, backgroundSize: fill > 0 ? `${(100 / fill) * 100}% 100%` : undefined }}
          />
        </div>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          <span className={cn("tabular font-semibold", over ? "text-destructive" : "text-foreground")}>{fmtPct(h.usedPct)}</span> of budget spent
        </p>
        {isCurrent && (
          <p className={cn("mt-1 text-center text-xs", over ? "text-destructive" : projectedOver ? "text-warning" : "text-muted-foreground")}>
            {over
              ? "You've spent more than this month's budget"
              : projectedOver
                ? `At this pace you'll spend ${money(h.projected)}, ${money(h.projected - h.limit)} more than the budget`
                : `You can spend ${money(h.safeDaily)} a day for the ${h.daysLeft} ${h.daysLeft === 1 ? "day" : "days"} left`}
          </p>
        )}
      </div>
    </Card>
  );
}

/** How the month is going: green under half used, yellow from half, orange from 85% (or on pace to overspend), red when over. */
type SpendLevel = "good" | "fair" | "high" | "over";
function spendLevel(usedPct: number, over: boolean, projectedOver: boolean): SpendLevel {
  if (over) return "over";
  if (usedPct >= 85 || projectedOver) return "high";
  if (usedPct >= 50) return "fair";
  return "good";
}

const TILE: Record<SpendLevel, { box: string; label: string; blob: string }> = {
  good: { box: "bg-emerald-100 dark:bg-emerald-500/15", label: "text-emerald-700 dark:text-emerald-300", blob: "bg-emerald-200/70 dark:bg-emerald-400/15" },
  fair: { box: "bg-yellow-100 dark:bg-yellow-400/15", label: "text-yellow-700 dark:text-yellow-300", blob: "bg-yellow-200/80 dark:bg-yellow-300/15" },
  high: { box: "bg-orange-100 dark:bg-orange-500/15", label: "text-orange-600 dark:text-orange-300", blob: "bg-orange-200/70 dark:bg-orange-400/15" },
  over: { box: "bg-red-100 dark:bg-red-500/15", label: "text-red-600 dark:text-red-300", blob: "bg-red-200/70 dark:bg-red-400/15" },
};

function SummaryTile({ label, value, tone }: { label: string; value: string; tone: SpendLevel }) {
  const t = TILE[tone];
  return (
    <div className={cn("relative min-w-0 overflow-hidden rounded-2xl p-3.5 sm:p-4", t.box)}>
      {/* Decorative circles, as in the design */}
      <span aria-hidden className={cn("pointer-events-none absolute -bottom-10 -right-8 h-28 w-28 rounded-full", t.blob)} />
      <span aria-hidden className={cn("pointer-events-none absolute -bottom-4 -right-2 h-16 w-16 rounded-full opacity-70", t.blob)} />
      <p className={cn("relative text-sm font-semibold", t.label)}>{label}</p>
      <p className="tabular relative mt-1.5 truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl" title={value}>
        {value}
      </p>
    </div>
  );
}

/** Counts per status; each row filters the list below. */
function StatusPanel({ overview, filter, onFilter }: { overview: BudgetOverview; filter: Filter; onFilter: (f: Filter) => void }) {
  const c = overview.counts;
  const rows = (["over", "risk", "warning", "ok", "upcoming"] as const).filter((s) => c[s] > 0);
  return (
    <Card className="flex min-w-0 flex-col p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Status of your budgets</h2>

      {/* Health score as a half speedometer */}
      <HealthGauge score={overview.health} className="mt-3" />

      <ul className="mt-3 space-y-1">
        {rows.map((s) => {
          const S = STATUS[s];
          const active = filter === s;
          return (
            <li key={s}>
              <button
                type="button"
                onClick={() => onFilter(active ? "all" : s)}
                aria-pressed={active}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active && "bg-muted ring-1 ring-border",
                )}
              >
                <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", S.chip)}>
                  <S.icon className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate">{S.label}</span>
                <span className="tabular font-semibold">{c[s]}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-auto pt-3 text-[11px] text-muted-foreground">Tap a status to show only those budgets.</p>
    </Card>
  );
}

/* Budget list ------------------------------------------------------------------- */

const STATUS_ORDER: Record<BudgetStatus, number> = { over: 0, risk: 1, warning: 2, ok: 3, upcoming: 4 };

function sortItems(items: BudgetAnalysis[], sort: Sort) {
  const by: Record<Sort, (x: BudgetAnalysis, y: BudgetAnalysis) => number> = {
    attention: (x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || y.usedPct - x.usedPct,
    used: (x, y) => y.usedPct - x.usedPct,
    left: (x, y) => x.remaining - y.remaining,
    amount: (x, y) => y.limit - x.limit,
    name: (x, y) => x.name.localeCompare(y.name),
  };
  return [...items].sort((x, y) => by[sort](x, y) || x.name.localeCompare(y.name));
}

function BudgetList({
  items,
  filter,
  onFilter,
  isCurrent,
  onOpen,
  onDelete,
  onAdd,
  className,
}: {
  items: BudgetAnalysis[];
  filter: Filter;
  onFilter: (f: Filter) => void;
  isCurrent: boolean;
  onOpen: (id: string) => void;
  onDelete: (a: BudgetAnalysis) => void;
  onAdd: () => void;
  className?: string;
}) {
  const [sort, setSort] = useState<Sort>("attention");
  const t = useTerms();
  const attention = items.filter((a) => ATTENTION.includes(a.status)).length;
  const shown = sortItems(
    items.filter((a) => (filter === "all" ? true : filter === "attention" ? ATTENTION.includes(a.status) : a.status === filter)),
    sort,
  );
  const filterLabel = filter === "all" || filter === "attention" ? null : STATUS[filter].label;

  return (
    <section aria-label={`${t.Category} budgets`} className={cn("min-w-0", className)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">
            {t.Category} budgets <span className="tabular text-sm font-normal text-muted-foreground">{items.length}</span>
          </h2>
          <p className="text-xs text-muted-foreground">{isCurrent ? "This month so far. Tap a budget for its charts and advice." : "Tap a budget for its charts and advice."}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {filterLabel ? (
            <button type="button" onClick={() => onFilter("all")} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-muted px-2.5 text-xs font-medium hover:bg-muted/70">
              {filterLabel} <span aria-hidden>✕</span>
              <span className="sr-only">Clear filter</span>
            </button>
          ) : (
            <div role="radiogroup" aria-label="Show" className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
              {(
                [
                  { v: "all", label: "All" },
                  { v: "attention", label: `Needs attention${attention ? ` (${attention})` : ""}` },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  type="button"
                  role="radio"
                  aria-checked={filter === o.v}
                  onClick={() => onFilter(o.v)}
                  className={cn("h-8 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-all hover:text-foreground sm:h-7", filter === o.v && "bg-card text-foreground shadow-sm dark:bg-white/[0.12]")}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
          <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
            <SelectTrigger className="h-9 w-auto min-w-[10.5rem] flex-1 bg-card text-xs sm:h-8 sm:flex-none" aria-label="Sort budgets">
              <ListFilter className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="attention">Needs attention first</SelectItem>
              <SelectItem value="used">Most used (%)</SelectItem>
              <SelectItem value="left">Least left</SelectItem>
              <SelectItem value="amount">Biggest budget</SelectItem>
              <SelectItem value="name">Name (A–Z)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {shown.length ? (
        <ul className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((a) => (
            <BudgetCard key={a.budget.id} a={a} onOpen={() => onOpen(a.budget.id)} />
          ))}
        </ul>
      ) : (
        <Card>
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            {items.length ? "No budgets match this filter." : `No ${t.category} budgets yet.`}{" "}
            {items.length > 0 && (
              <button type="button" onClick={() => onFilter("all")} className="font-medium text-primary hover:underline">
                Show all
              </button>
            )}
          </p>
        </Card>
      )}

      <button
        type="button"
        onClick={onAdd}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.03] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:mt-4"
      >
        <Plus className="h-4 w-4" /> Add a budget
      </button>
    </section>
  );
}

/** One budget: icon, name and status, what's left (today), the share used as a ring and a bar, and budget / spent / left. */
function BudgetCard({ a, onOpen }: { a: BudgetAnalysis; onOpen: () => void }) {
  const { money, date } = useFormat();
  const hue = budgetHue(a);
  // The ring and bar take the icon's colour; red once overspent.
  const fillColor = a.status === "over" ? "hsl(var(--destructive))" : hue.c;
  const upcoming = a.status === "upcoming";
  const today = a.isCurrent && !upcoming && a.daysLeft > 0;
  const big = today ? a.leftToday : a.remaining;
  const over = big < 0;
  const sub = [a.prorated ? `${a.proratePct}% of the month` : null, a.carry > 0 ? `+${money(a.carry, true)} rolled over` : null].filter(Boolean).join(" · ");

  return (
    <li className="min-w-0">
      <article className={cn("relative flex h-full min-w-0 flex-col rounded-3xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5", a.status === "over" && "border-destructive/30")}>
        <div className="flex items-start gap-3">
          <BudgetIconTile a={a} className="h-14 w-14 sm:h-16 sm:w-16" iconClassName="h-7 w-7 sm:h-8 sm:w-8" />
          <div className="min-w-0 flex-1 pt-0.5">
            <button
              type="button"
              onClick={onOpen}
              className="block max-w-full truncate text-left text-lg font-semibold leading-tight after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
              title={a.name}
            >
              {a.name}
            </button>
            <StatusChip status={a.status} className="mt-1.5" />
          </div>
          <Ring pct={a.usedPct} color={fillColor} track={upcoming ? "hsl(var(--muted))" : hue.a(0.14)} stroke={9} className="h-[4.5rem] w-[4.5rem] sm:h-20 sm:w-20" label={`${fmtPct(a.usedPct)} of the month's budget used`}>
            <span className={cn("tabular text-base font-bold sm:text-lg", a.status === "over" && "text-destructive")}>{fmtPct(a.usedPct)}</span>
          </Ring>
          <ChevronRight className="h-5 w-5 shrink-0 self-center text-muted-foreground" aria-hidden />
        </div>

        <p className="mt-3 min-w-0 truncate">
          {upcoming ? (
            <span className="text-base text-muted-foreground">Starts {date(a.budget.startDate)}</span>
          ) : (
            <>
              <span className={cn("tabular text-2xl font-bold tracking-tight sm:text-3xl", over && "text-destructive")}>{money(Math.abs(big))}</span>
              <span className="text-sm text-muted-foreground sm:text-base">{over ? (today ? " overspent today" : " overspent") : today ? " left today" : " left"}</span>
            </>
          )}
        </p>

        <DotBar pct={a.usedPct} color={fillColor} track={upcoming ? "hsl(var(--muted))" : hue.a(0.14)} dot={false} className="mt-3" label={`${a.name}: share of budget used`} />

        <dl className="mt-4 grid grid-cols-3 divide-x text-center">
          <div className="min-w-0 px-1.5" title={sub || undefined}>
            <dd className="tabular truncate text-sm font-semibold sm:text-base">
              {money(a.budget.amount)}
              <span className="font-normal text-muted-foreground"> / month</span>
            </dd>
            <dt className="truncate text-xs text-muted-foreground">{sub ? `Budget · ${sub}` : "Budget"}</dt>
          </div>
          <div className="min-w-0 px-1.5">
            <dd className="tabular truncate text-sm font-semibold sm:text-base">{money(a.spent)}</dd>
            <dt className="text-xs text-muted-foreground">Spent</dt>
          </div>
          <div className="min-w-0 px-1.5">
            <dd className={cn("tabular truncate text-sm font-semibold sm:text-base", a.remaining < 0 && "text-destructive")}>{money(Math.abs(a.remaining))}</dd>
            <dt className="text-xs text-muted-foreground">{a.remaining < 0 ? "Overspent" : "Left"}</dt>
          </div>
        </dl>
      </article>
    </li>
  );
}

/* Advice ---------------------------------------------------------------------- */

const TONE_RANK = { critical: 0, warning: 1, info: 2, good: 3 } as const;

function AdviceCard({ overview, onOpen, className }: { overview: BudgetOverview; onOpen: (id: string) => void; className?: string }) {
  const all = [...(overview.overall ? [overview.overall] : []), ...overview.items];
  // The most important tip from each budget, worst first; plus page-wide notices.
  const tips = all
    .flatMap((a) => a.insights.filter((i) => i.tone !== "info" || i.action).slice(0, 1).map((i) => ({ a, i })))
    .sort((x, y) => TONE_RANK[x.i.tone] - TONE_RANK[y.i.tone]);
  const shown = tips.slice(0, 4);
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TipIcon className="h-4 w-4 text-primary" /> What to do
        </CardTitle>
        <CardDescription>The most useful advice from each budget, most urgent first</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {overview.notices.map((n) => (
          <InsightRow key={n.id} insight={n} />
        ))}
        {shown.map(({ a, i }) => (
          <InsightRow key={`${a.budget.id}-${i.id}`} insight={i} budget={a} onOpen={() => onOpen(a.budget.id)} />
        ))}
        {!shown.length && !overview.notices.length && <p className="text-sm text-muted-foreground">All quiet. Advice appears here as the month goes on.</p>}
        {tips.length > shown.length && <p className="text-xs text-muted-foreground">Open a budget to see all of its advice.</p>}
      </CardContent>
    </Card>
  );
}

function InsightRow({ insight, budget, onOpen, compact }: { insight: Insight; budget?: BudgetAnalysis; onOpen?: () => void; compact?: boolean }) {
  const T = TONE[insight.tone];
  const save = useSaveBudget();
  const { money } = useFormat();
  const apply = async () => {
    if (!budget || !insight.action) return;
    const b = budget.budget;
    try {
      await save.mutateAsync({ id: b.id, categoryId: b.categoryId, amount: insight.action.amount, startDate: b.startDate, alertAt: b.alertAt, rollover: b.rollover, note: b.note });
      toast.success(`${budget.name} budget is now ${money(insight.action.amount)} a month`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <div className={cn("flex gap-3 rounded-xl border p-3", T.bg, T.border)}>
      <T.icon className={cn("mt-0.5 h-4 w-4 shrink-0", T.text)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
          {budget && !compact && (
            <button type="button" onClick={onOpen} className="inline-flex min-w-0 items-center gap-1.5 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {budget.category ? <CategoryIcon icon={budget.category.icon} color={budget.category.color} size="xs" /> : <PiggyBank className="h-4 w-4 text-primary" />}
              <span className="truncate">{budget.name}</span>
              <span className="text-muted-foreground">·</span>
            </button>
          )}
          <span>{insight.title}</span>
        </p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{insight.text}</p>
        {insight.action && budget && insight.action.amount !== budget.budget.amount && (
          <Button size="sm" variant="outline" className="mt-2 h-8" loading={save.isPending} onClick={apply}>
            {insight.action.kind === "lower" ? "Lower" : "Update"} budget to {money(insight.action.amount)}
          </Button>
        )}
      </div>
    </div>
  );
}


/* Detail drawer ------------------------------------------------------------------- */

function BudgetDetailSheet({ a, onClose, onDelete }: { a: BudgetAnalysis | null; onClose: () => void; onDelete: (a: BudgetAnalysis) => void }) {
  const { money, date } = useFormat();
  const openBudget = useDialogs((s) => s.openBudget);
  const t = useTerms();
  const hue = budgetHue(a ?? ({ category: null } as BudgetAnalysis));
  return (
    <Sheet open={!!a} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="sm:w-[min(100vw-3rem,560px)]">
        {a && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="relative flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-5 pb-6 pt-6 scrollbar-thin sm:px-6">
              {/* Soft glow in the budget's colour */}
              <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full blur-3xl" style={{ backgroundColor: hue.a(0.22) }} />

              {/* Icon, name, month · amount, status, edit, delete */}
              <div className="relative pr-8">
                <BudgetIconTile a={a} className="h-20 w-20 rounded-3xl sm:h-24 sm:w-24" iconClassName="h-10 w-10 sm:h-12 sm:w-12" />
                <SheetTitle className="mt-4 truncate text-2xl font-bold tracking-tight sm:text-3xl">{a.name}</SheetTitle>
                <SheetDescription className="mt-1 text-base">
                  {monthLabel(a.month, true)} • {money(a.budget.amount)} / month
                </SheetDescription>
                <div className="mt-4 flex flex-nowrap items-center gap-2">
                  <StatusChip status={a.status} className="shrink-0 gap-1.5 whitespace-nowrap px-3 py-2 text-sm [&>svg]:h-4 [&>svg]:w-4" />
                  <Button size="sm" variant="outline" className="h-9 shrink-0 rounded-full px-3.5 shadow-sm" onClick={() => openBudget({ budget: a.budget })}>
                    <Pencil /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="h-9 shrink-0 rounded-full bg-destructive/10 px-3.5 text-destructive hover:bg-destructive/15 hover:text-destructive" onClick={() => onDelete(a)}>
                    <Trash2 /> Delete
                  </Button>
                </div>
              </div>

              {/* Used ring | spent, left */}
              <div className="relative flex items-center gap-5 sm:gap-8">
                <Ring pct={a.usedPct} color={a.status === "over" ? "hsl(var(--destructive))" : hue.c} track={hue.a(0.16)} stroke={11} className="h-36 w-36 sm:h-44 sm:w-44" label={`${fmtPct(a.usedPct)} of the budget used`}>
                  <span className={cn("tabular text-3xl font-bold sm:text-4xl", a.status === "over" && "text-destructive")}>{fmtPct(a.usedPct)}</span>
                  <span className="text-sm text-muted-foreground sm:text-base">Used</span>
                </Ring>
                <span aria-hidden className="h-32 w-px shrink-0 bg-border" />
                <div className="min-w-0 flex-1">
                  <p className="tabular truncate text-2xl font-bold tracking-tight sm:text-3xl">{money(a.spent)}</p>
                  <p className="text-sm text-muted-foreground sm:text-base">Spent</p>
                  <div className="my-3 h-px bg-border" />
                  <p className={cn("tabular truncate text-2xl font-bold tracking-tight sm:text-3xl", a.remaining < 0 && "text-destructive")}>{money(Math.abs(a.remaining))}</p>
                  <p className="text-sm text-muted-foreground sm:text-base">{a.remaining < 0 ? "Overspent" : "Left"}</p>
                </div>
              </div>

              {/* Left today */}
              {a.isCurrent && a.status !== "upcoming" && a.daysLeft > 0 && (
                <div className={cn("relative flex items-center gap-4 rounded-2xl px-5 py-4", a.leftToday < 0 ? "bg-destructive/[0.08]" : "bg-primary/[0.08]")}>
                  <CalendarDays className={cn("h-8 w-8 shrink-0", a.leftToday < 0 ? "text-destructive" : "text-primary")} strokeWidth={1.8} aria-hidden />
                  <p className="min-w-0 truncate">
                    <span className={cn("tabular text-2xl font-bold tracking-tight", a.leftToday < 0 && "text-destructive")}>{money(Math.abs(a.leftToday))}</span>
                    <span className="text-lg text-muted-foreground"> {a.leftToday < 0 ? "Overspent today" : "Left today"}</span>
                  </p>
                </div>
              )}

              {/* Monthly overview */}
              <section className="relative">
                <h3 className="mb-3 flex items-center gap-2 text-lg font-bold">
                  <ChartColumn className="h-5 w-5 text-primary" strokeWidth={2.4} aria-hidden /> Monthly Overview
                </h3>
                <MonthlyOverviewChart series={a.series} limit={a.limit} />
              </section>

              <StatusNote a={a} />

              <MoreNumbers a={a} />

              <section>
                <h3 className="mb-3 text-sm font-semibold">Advice</h3>
                <div className="space-y-2.5">
                  {a.insights.map((i) => (
                    <InsightRow key={i.id} insight={i} budget={a} compact />
                  ))}
                </div>
              </section>

              <section>
                <h3 className="mb-1 text-sm font-semibold">Month by month</h3>
                <p className="mb-3 text-xs text-muted-foreground">Earlier months compared with this budget{a.history.some((h) => h.beforeStart) ? " (faded bars: before the budget started)" : ""}.</p>
                <HistoryChart history={a.history} current={{ label: a.isCurrent ? `${monthLabel(a.month)}*` : monthLabel(a.month), spent: a.spent, limit: a.limit, over: a.status === "over" }} />
                {a.isCurrent && <p className="mt-1 text-[11px] text-muted-foreground">* this month so far</p>}
                {a.history.length > 0 && (
                  <table className="mt-3 w-full text-xs">
                    <caption className="sr-only">Spending per month against the budget</caption>
                    <thead className="text-muted-foreground">
                      <tr>
                        <th className="py-1 text-left font-medium">Month</th>
                        <th className="py-1 text-right font-medium">Budget</th>
                        <th className="py-1 text-right font-medium">Spent</th>
                        <th className="py-1 text-right font-medium">Difference</th>
                      </tr>
                    </thead>
                    <tbody className="tabular">
                      {[...a.history].reverse().map((h) => (
                        <tr key={h.month} className="border-t">
                          <td className="py-1.5">{monthLabel(h.month, true)}</td>
                          <td className="py-1.5 text-right">{money(h.limit)}</td>
                          <td className="py-1.5 text-right">{money(h.spent)}</td>
                          <td className={cn("py-1.5 text-right font-medium", h.over ? "text-destructive" : "text-success")}>
                            {h.over ? "+" : "−"}
                            {money(Math.abs(h.spent - h.limit))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              {a.topExpenses.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold">Biggest expenses this month</h3>
                  <ul className="divide-y rounded-xl border">
                    {a.topExpenses.map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className="min-w-0">
                          <span className="block truncate">{e.particular}</span>
                          <span className="block text-xs text-muted-foreground">{date(e.expenseDate)}</span>
                        </span>
                        <span className="tabular shrink-0 font-medium">{money(e.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="space-y-1.5 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
                <p className="flex items-center gap-2">
                  <CalendarDays className="h-3.5 w-3.5" /> Started {date(a.budget.startDate)}
                </p>
                <p className="flex items-center gap-2">
                  <BellRing className="h-3.5 w-3.5" /> Warns at {a.budget.alertAt}% used
                </p>
                <p className="flex items-center gap-2">
                  <Repeat className="h-3.5 w-3.5" /> {a.budget.rollover ? "Unused money rolls over to next month" : "No rollover: each month starts fresh"}
                </p>
                {!a.category && <p>Counts every expense in every {t.category}.</p>}
                {a.budget.note && <p className="whitespace-pre-wrap text-foreground/80">{a.budget.note}</p>}
              </section>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** "You're on track! Only 31% of your food & drinks budget is used this month." and its other states. */
function StatusNote({ a }: { a: BudgetAnalysis }) {
  const { money, date } = useFormat();
  const what = a.category ? `your ${a.name.toLowerCase()} budget` : "your overall budget";
  const when = a.isCurrent ? "this month" : `in ${monthLabel(a.month, true)}`;
  const note: { title: string; text: string; tone: string; icon: string } =
    a.status === "over"
      ? { title: "You've overspent", text: `You've spent ${money(-a.remaining)} more than ${what} ${when}.`, tone: "bg-destructive/[0.07]", icon: "text-destructive" }
      : a.status === "risk"
        ? { title: "At risk of overspending", text: `At this pace you'll spend ${money(a.projected)}, ${money(a.projected - a.limit)} more than ${what}.`, tone: "bg-warning/[0.09]", icon: "text-warning" }
        : a.status === "warning"
          ? { title: "Nearly used", text: `${fmtPct(a.usedPct)} of ${what} is used ${when}, ${money(a.remaining)} left.`, tone: "bg-warning/[0.09]", icon: "text-warning" }
          : a.status === "upcoming"
            ? { title: "Starts soon", text: `This budget starts on ${date(a.budget.startDate)}.`, tone: "bg-muted", icon: "text-muted-foreground" }
            : { title: a.isCurrent ? "You're on track!" : "Within budget", text: `Only ${fmtPct(a.usedPct)} of ${what} is used ${when}.`, tone: "bg-primary/[0.08]", icon: "text-primary" };
  return (
    <div className={cn("flex items-center gap-4 rounded-2xl px-5 py-4", note.tone)} role="status">
      <Lightbulb className={cn("h-8 w-8 shrink-0", note.icon)} strokeWidth={1.8} aria-hidden />
      <div className="min-w-0">
        <p className="font-bold">{note.title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{note.text}</p>
      </div>
    </div>
  );
}

/**
 * The numbers not already shown above (spent, left and today's share are in the
 * ring and the "Left today" banner): one row each, with an icon.
 */
function MoreNumbers({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  const hue = budgetHue(a);
  const rows: { icon: LucideIcon; label: string; sub: string; value: string; tone?: string }[] = [];
  if (a.prorated || a.carry > 0)
    rows.push({
      icon: Wallet,
      label: "Budget this month",
      sub: a.prorated ? `${a.activeDays} of ${a.totalDays} days (${a.proratePct}%)${a.carry > 0 ? `, incl. ${money(a.carry)} rolled over` : ""}` : `incl. ${money(a.carry)} rolled over`,
      value: money(a.limit),
    });
  if (a.isCurrent && a.status !== "upcoming") {
    const over = a.projected > a.limit;
    rows.push({ icon: Gauge, label: "Projected by month end", sub: over ? `${money(a.projected - a.limit)} more than the budget` : "Within budget at this pace", value: money(a.projected), tone: over ? "text-warning" : "text-success" });
  }
  rows.push({ icon: Activity, label: "Daily average", sub: `Over ${a.elapsedDays} ${a.elapsedDays === 1 ? "day" : "days"}`, value: money(a.dailyAvg) });
  if (a.usual) rows.push({ icon: History, label: "Usual month", sub: "Recent months, weighted", value: money(a.usual) });
  if (a.trendPct !== null) {
    const up = a.trendPct > 0;
    rows.push({
      icon: up ? TrendingUp : TrendingDown,
      label: "Trend",
      sub: up ? "Spending more each month" : a.trendPct < 0 ? "Spending less each month" : "Steady",
      value: `${up ? "+" : ""}${Math.round(a.trendPct)}% / month`,
      tone: a.trendPct >= 8 ? "text-warning" : a.trendPct <= -8 ? "text-success" : undefined,
    });
  }
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold">More numbers</h3>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {rows.map((r) => (
          <li key={r.label} className="flex min-w-0 items-center gap-3 px-3.5 py-3">
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: hue.a(0.12), color: hue.c }}>
              <r.icon className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{r.label}</p>
              <p className="truncate text-xs text-muted-foreground">{r.sub}</p>
            </div>
            <p className={cn("tabular shrink-0 text-right text-[15px] font-semibold", r.tone)}>{r.value}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* Suggestions ----------------------------------------------------------------------- */

function SuggestionsCard({ overview, className }: { overview: BudgetOverview; className?: string }) {
  const { money } = useFormat();
  const openBudget = useDialogs((s) => s.openBudget);
  const t = useTerms();
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle>Suggested budgets</CardTitle>
        <CardDescription>
          {t.Categories} you spend on regularly without a budget
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {overview.suggestions.map((s) => (
            <li key={s.category.id} className="flex items-center gap-3 rounded-xl border p-2.5">
              <CategoryIcon icon={s.category.icon} color={s.category.color} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{s.category.name}</span>
                <span className="block truncate text-xs text-muted-foreground">usually {money(s.usual)} a month</span>
              </span>
              <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => openBudget({ preset: { categoryId: s.category.id, amount: s.suggested } })}>
                <Plus /> {money(s.suggested, true)}
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/* Loading --------------------------------------------------------------------------- */

function BudgetSkeleton() {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3 lg:gap-6">
        <Card className="p-5 lg:col-span-2">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="mt-3 h-9 w-1/2" />
          <Skeleton className="mt-4 h-3.5 w-full rounded-full" />
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        </Card>
        <CardSkeleton lines={4} />
      </div>
      <Card className="mt-5 divide-y">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 p-4">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="ml-auto h-2.5 w-1/3 rounded-full" />
          </div>
        ))}
      </Card>
    </>
  );
}

