"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Gauge, MoreHorizontal, Pencil, PiggyBank, Plus, Target, Trash2, Wallet, CalendarDays, Repeat, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from "@/components/ui/primitives";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/overlays";
import { CardSkeleton, CategoryIcon, EmptyState, ErrorState, PageHeader, StatCard } from "@/components/shared/common";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useDeleteBudget, useSaveBudget } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import { useDialogs } from "@/stores/dialog-store";
import { addMonths, monthLabel, monthOf, type BudgetAnalysis, type BudgetOverview, type Insight, type MonthKey } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { errorMessage } from "@/lib/api-client";
import { BudgetBar, fmtPct, STATUS, StatusChip, TONE, TipIcon, useBudgetOverview } from "./budget-ui";
import { HealthGauge, HistoryChart, MiniHistory, OverviewChart, PaceChart } from "./budget-charts";

export function BudgetView() {
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const currentMonth = monthOf(todayKey());
  const month = picked ?? currentMonth;
  const { overview, loading, error, refetch, earliest } = useBudgetOverview(month);
  const openBudget = useDialogs((s) => s.openBudget);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<BudgetAnalysis | null>(null);
  const del = useDeleteBudget();
  const { money } = useFormat();

  const minMonth = earliest.slice(0, 7);
  const all = useMemo(() => (overview ? [...(overview.overall ? [overview.overall] : []), ...overview.items] : []), [overview]);
  const detail = all.find((a) => a.budget.id === detailId) ?? null;
  const isCurrent = month === currentMonth;

  const header = (
    <PageHeader
      title="Budgets"
      description="Set a monthly limit per category, keep an eye on your pace, and get advice based on how you actually spend."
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
      <SummaryRow overview={overview} month={month} isCurrent={isCurrent} />

      <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-3 lg:gap-6">
        <AdviceCard overview={overview} onOpen={setDetailId} className="lg:col-span-2" />
        <HealthCard overview={overview} />
      </div>

      {overview.overall && (
        <section aria-label="Overall budget" className="mt-4 sm:mt-5 lg:mt-6">
          <BudgetCard a={overview.overall} wide onOpen={() => setDetailId(overview.overall!.budget.id)} onDelete={() => setDeleting(overview.overall)} />
        </section>
      )}

      <section aria-label="Category budgets" className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 sm:grid-cols-2 sm:gap-5 lg:mt-6 xl:grid-cols-3 lg:gap-6">
        {overview.items.map((a) => (
          <BudgetCard key={a.budget.id} a={a} onOpen={() => setDetailId(a.budget.id)} onDelete={() => setDeleting(a)} />
        ))}
        <button
          type="button"
          onClick={() => openBudget()}
          className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.03] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-5 w-5" /> Add another budget
        </button>
      </section>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 sm:gap-5 lg:mt-6 lg:grid-cols-3 lg:gap-6">
        <Card className={cn("min-w-0", overview.suggestions.length ? "lg:col-span-2" : "lg:col-span-3")}>
          <CardHeader>
            <CardTitle>Budgeted vs spent</CardTitle>
            <CardDescription>Your category budgets added up, month by month{isCurrent ? " (this month so far)" : ""}</CardDescription>
          </CardHeader>
          <CardContent>
            <OverviewChart data={overview.trend} />
          </CardContent>
        </Card>
        {overview.suggestions.length > 0 && <SuggestionsCard overview={overview} />}
      </div>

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

function SummaryRow({ overview, month, isCurrent }: { overview: BudgetOverview; month: MonthKey; isCurrent: boolean }) {
  const { money } = useFormat();
  const t = overview.totals;
  const over = t.remaining < 0;
  // The overall budget, when set, is the headline; otherwise the category budgets added up.
  const head = overview.overall && overview.overall.status !== "upcoming" ? overview.overall : null;
  const limit = head ? head.limit : t.limit;
  const spent = head ? head.spent : t.spent;
  const remaining = head ? head.remaining : t.remaining;
  const usedPct = head ? head.usedPct : t.usedPct;
  const pace = isCurrent && head ? (head.expected / Math.max(1, head.limit)) * 100 : null;
  const status = head ? head.status : over ? "over" : usedPct >= 90 ? "warning" : "ok";

  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
      <Card className="col-span-2 flex min-w-0 flex-col justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-muted-foreground">
              {head ? "Overall budget" : "Total of your budgets"} · {monthLabel(month, true)}
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight sm:text-[28px]">
              <span className="tabular">{money(spent)}</span>
              <span className="text-base font-normal text-muted-foreground"> of {money(limit)}</span>
            </p>
          </div>
          <StatusChip status={status} />
        </div>
        <BudgetBar usedPct={usedPct} pacePct={pace} status={status} size="lg" label="Share of the budget used" />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>
            <span className={cn("font-semibold", remaining < 0 ? "text-destructive" : "text-foreground")}>{fmtPct(usedPct)}</span> used
          </span>
          <span>{remaining < 0 ? <span className="font-semibold text-destructive">{money(-remaining)} over</span> : <><span className="font-semibold text-foreground">{money(remaining)}</span> left</>}</span>
        </div>
      </Card>
      <StatCard
        label={isCurrent ? "Safe to spend per day" : "Left over"}
        value={isCurrent ? money(head ? head.safeDaily : t.safeDaily) : money(Math.max(0, remaining))}
        sub={isCurrent ? `for the remaining ${t.daysLeft} ${t.daysLeft === 1 ? "day" : "days"}` : remaining < 0 ? `Overspent ${money(-remaining)}` : "unspent this month"}
        icon={Wallet}
        tone={remaining < 0 ? "rose" : "success"}
      />
      <StatCard
        label={isCurrent ? "Projected month end" : "Budgets kept"}
        value={isCurrent ? money(head ? head.projected : t.projected) : `${overview.counts.ok + overview.counts.warning} of ${overview.items.length - overview.counts.upcoming}`}
        sub={isCurrent ? ((head ? head.projected : t.projected) > limit ? `${money((head ? head.projected : t.projected) - limit)} over at this pace` : "within budget at this pace") : "categories within budget"}
        icon={Target}
        tone={isCurrent && (head ? head.projected : t.projected) > limit ? "amber" : "violet"}
      />
    </section>
  );
}

function HealthCard({ overview }: { overview: BudgetOverview }) {
  const c = overview.counts;
  const rows = (["over", "risk", "warning", "ok"] as const).filter((s) => c[s] > 0);
  return (
    <Card className="flex min-w-0 flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-primary" /> Budget health
        </CardTitle>
        <CardDescription>How your budgets are doing this month</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center gap-4">
        {overview.health === null ? (
          <p className="text-sm text-muted-foreground">Your budgets start later; the score appears once they do.</p>
        ) : (
          <HealthGauge score={overview.health} />
        )}
        <ul className="grid grid-cols-2 gap-2 text-xs">
          {rows.map((s) => {
            const S = STATUS[s];
            return (
              <li key={s} className={cn("flex items-center gap-1.5 rounded-lg px-2 py-1.5", S.chip)}>
                <S.icon className="h-3.5 w-3.5 shrink-0" />
                <span className="font-semibold tabular">{c[s]}</span>
                <span className="truncate">{S.label.toLowerCase()}</span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

/* Advice ---------------------------------------------------------------------- */

const TONE_RANK = { critical: 0, warning: 1, info: 2, good: 3 } as const;

function AdviceCard({ overview, onOpen, className }: { overview: BudgetOverview; onOpen: (id: string) => void; className?: string }) {
  const all = [...(overview.overall ? [overview.overall] : []), ...overview.items];
  // The most important tip from each budget, worst first; plus page-wide notices.
  const tips = all
    .flatMap((a) => a.insights.filter((i) => i.tone !== "info" || i.action).slice(0, 2).map((i) => ({ a, i })))
    .sort((x, y) => TONE_RANK[x.i.tone] - TONE_RANK[y.i.tone]);
  const shown = tips.slice(0, 5);
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TipIcon className="h-4 w-4 text-primary" /> Smart advice
        </CardTitle>
        <CardDescription>Worked out from this month&apos;s pace and your earlier months</CardDescription>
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

/* Budget card ------------------------------------------------------------------- */

function BudgetCard({ a, onOpen, onDelete, wide }: { a: BudgetAnalysis; onOpen: () => void; onDelete: () => void; wide?: boolean }) {
  const { money } = useFormat();
  const openBudget = useDialogs((s) => s.openBudget);
  const S = STATUS[a.status];
  const pace = a.isCurrent && a.activeDays ? (a.elapsedDays / a.activeDays) * 100 : null;
  const tip = a.insights[0];
  const mini = [
    ...a.history.slice(-5).map((h) => ({ label: h.label, spent: h.spent, limit: h.limit, over: h.over })),
    { label: monthLabel(a.month), spent: a.spent, limit: a.limit, over: a.status === "over", current: true },
  ];
  return (
    <Card className={cn("group flex min-w-0 flex-col gap-3 p-4 transition-shadow hover:shadow-elevated-hover sm:p-5", wide && "border-primary/25 bg-gradient-to-br from-primary/[0.05] to-transparent")}>
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={onOpen} className="flex min-w-0 items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {a.category ? (
            <CategoryIcon icon={a.category.icon} color={a.category.color} size="md" />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <PiggyBank className="h-[18px] w-[18px]" />
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate font-semibold" title={a.name}>
              {a.name}
            </span>
            <span className="block text-xs text-muted-foreground">
              {money(a.budget.amount)} / month
              {a.prorated && ` · ${a.proratePct}% this month`}
              {a.carry > 0 && ` · +${money(a.carry, true)} rolled over`}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          <StatusChip status={a.status} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${a.name}`} className="text-muted-foreground">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => openBudget({ budget: a.budget })}>
                <Pencil /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <p className="min-w-0 truncate">
            <span className="tabular text-xl font-semibold tracking-tight">{money(a.spent)}</span>
            <span className="text-sm text-muted-foreground"> of {money(a.limit)}</span>
          </p>
          <span className={cn("tabular text-sm font-semibold", S.text)}>{fmtPct(a.usedPct)}</span>
        </div>
        <BudgetBar className="mt-2" usedPct={a.usedPct} pacePct={pace} status={a.status} label={`${a.name}: share of budget used`} />
        <p className="mt-2 text-xs text-muted-foreground">
          {a.status === "upcoming" ? (
            "Hasn't started yet"
          ) : a.remaining < 0 ? (
            <span className="font-medium text-destructive">{money(-a.remaining)} over budget</span>
          ) : a.isCurrent ? (
            <>
              <span className="font-medium text-foreground">{money(a.remaining)}</span> left · {money(a.safeDaily)}/day for {a.daysLeft} {a.daysLeft === 1 ? "day" : "days"}
            </>
          ) : (
            <>
              <span className="font-medium text-foreground">{money(a.remaining)}</span> left over
            </>
          )}
        </p>
      </div>

      {mini.length > 1 && <MiniHistory items={mini} />}

      {tip && (
        <p className={cn("line-clamp-2 rounded-lg px-2.5 py-2 text-xs leading-relaxed", TONE[tip.tone].bg)}>
          <span className={cn("font-semibold", TONE[tip.tone].text)}>{tip.title}.</span> <span className="text-muted-foreground">{tip.text}</span>
        </p>
      )}

      <Button variant="ghost" size="sm" className="mt-auto -mb-1 self-start px-2 text-primary hover:text-primary" onClick={onOpen}>
        Details and charts <ChevronRight />
      </Button>
    </Card>
  );
}

/* Detail drawer ------------------------------------------------------------------- */

function BudgetDetailSheet({ a, onClose, onDelete }: { a: BudgetAnalysis | null; onClose: () => void; onDelete: (a: BudgetAnalysis) => void }) {
  const { money, date } = useFormat();
  const openBudget = useDialogs((s) => s.openBudget);
  const t = useTerms();
  return (
    <Sheet open={!!a} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="sm:w-[min(100vw-3rem,560px)]">
        {a && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="border-b px-5 pb-4 pt-5 pr-12">
              <div className="flex items-center gap-3">
                {a.category ? (
                  <CategoryIcon icon={a.category.icon} color={a.category.color} size="lg" />
                ) : (
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <PiggyBank className="h-5 w-5" />
                  </span>
                )}
                <div className="min-w-0">
                  <SheetTitle className="truncate">{a.name}</SheetTitle>
                  <SheetDescription>
                    {monthLabel(a.month, true)} · {money(a.budget.amount)} a month
                  </SheetDescription>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <StatusChip status={a.status} />
                <Button size="sm" variant="outline" className="h-8" onClick={() => openBudget({ budget: a.budget })}>
                  <Pencil /> Edit
                </Button>
                <Button size="sm" variant="ghost" className="h-8 text-destructive hover:text-destructive" onClick={() => onDelete(a)}>
                  <Trash2 /> Delete
                </Button>
              </div>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 scrollbar-thin">
              <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <Stat label="Budget this month" value={money(a.limit)} sub={a.prorated ? `${a.activeDays}/${a.totalDays} days (${a.proratePct}%)` : a.carry > 0 ? `incl. ${money(a.carry)} rolled over` : "full month"} />
                <Stat label="Spent" value={money(a.spent)} sub={`${fmtPct(a.usedPct)} used`} tone={a.status === "over" ? "text-destructive" : undefined} />
                <Stat label={a.remaining < 0 ? "Over by" : "Left"} value={money(Math.abs(a.remaining))} tone={a.remaining < 0 ? "text-destructive" : "text-success"} />
                {a.isCurrent && <Stat label="Safe per day" value={money(a.safeDaily)} sub={`${a.daysLeft} days left`} />}
                {a.isCurrent && <Stat label="Projected" value={money(a.projected)} sub={a.projected > a.limit ? `${money(a.projected - a.limit)} over` : "within budget"} tone={a.projected > a.limit ? "text-warning" : undefined} />}
                <Stat label="Daily average" value={money(a.dailyAvg)} sub={`over ${a.elapsedDays} days`} />
                {a.usual !== null && <Stat label="Usual month" value={money(a.usual)} sub="recent months, weighted" />}
                {a.trendPct !== null && <Stat label="Trend" value={`${a.trendPct > 0 ? "+" : ""}${Math.round(a.trendPct)}%`} sub="per month" tone={a.trendPct >= 8 ? "text-warning" : a.trendPct <= -8 ? "text-success" : undefined} />}
              </dl>

              <section>
                <h3 className="mb-1 text-sm font-semibold">Spending pace</h3>
                <p className="mb-3 text-xs text-muted-foreground">
                  {a.isCurrent ? "Day by day this month. Staying under the even-pace line means you'll finish within budget." : "Day by day through the month."}
                </p>
                <PaceChart series={a.series} limit={a.limit} projected={a.projected} />
              </section>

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

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-xl border p-2.5">
      <dt className="truncate text-[11px] font-medium text-muted-foreground">{label}</dt>
      <dd className={cn("tabular mt-0.5 truncate text-[15px] font-semibold", tone)} title={value}>
        {value}
      </dd>
      {sub && <dd className="truncate text-[11px] text-muted-foreground">{sub}</dd>}
    </div>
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
      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        <Card className="col-span-2 p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="mt-3 h-8 w-1/2" />
          <Skeleton className="mt-4 h-3.5 w-full rounded-full" />
        </Card>
        <CardSkeleton lines={2} />
        <CardSkeleton lines={2} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <CardSkeleton key={i} className="h-[260px]" lines={4} />
        ))}
      </div>
    </>
  );
}

