"use client";

import Link from "next/link";
import { CalendarDays, ChevronRight, PiggyBank, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/primitives";
import { useFormat } from "@/hooks/use-settings";
import { useTap } from "@/components/layout/app-shell";
import { monthOf, type BudgetAnalysis } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import type { DateRange } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fmtPct, useBudgetOverview } from "./budget-ui";
import { BudgetIconTile, budgetHue, DotBar, Ring, StayOnTrack } from "./budget-visuals";

const PRIMARY = "hsl(var(--primary))";
const PRIMARY_TRACK = "hsl(var(--primary) / 0.14)";
const DANGER = "hsl(var(--destructive))";

const usedOf = (spent: number, limit: number) => (limit > 0 ? (spent / limit) * 100 : spent > 0 ? Infinity : 0);

/**
 * Dashboard: today's (or this month's) budget at a glance: a ring and the
 * totals, one row per budget, and how much is left. Hidden until a budget
 * exists. Today = what's left of the month, divided by the days left.
 */
export function BudgetSnapshot({ className, range }: { className?: string; range?: DateRange }) {
  const today = todayKey();
  const { overview } = useBudgetOverview(monthOf(today));
  const { money } = useFormat();
  const tap = useTap();
  if (!overview) return null;
  const isToday = !!range && range.from === today && range.to === today;
  const list = [...(overview.overall ? [overview.overall] : []), ...overview.items].filter((a) => a.status !== "upcoming" && (!isToday || a.daysLeft > 0));
  if (!overview.items.length && !overview.overall) return <NoBudgets className={className} onTap={tap("/budgets")} />;
  if (!list.length) return null;

  // Totals: the category budgets added up (the overall budget has its own row).
  const t = overview.totals;
  const cats = overview.items.filter((a) => a.status !== "upcoming" && a.daysLeft > 0);
  const budget = isToday ? cats.reduce((s, a) => s + a.todayAllowance, 0) : t.limit;
  const spent = isToday ? cats.reduce((s, a) => s + a.spentToday, 0) : t.spent;
  const left = budget - spent;
  const used = usedOf(spent, budget);
  const over = left < 0;
  const hasCats = overview.items.length > 0;

  return (
    <Card className={cn("min-w-0 overflow-hidden rounded-3xl animate-fade-in", className)}>
      {/* Header */}
      <div className="flex items-start justify-between gap-3 p-4 pb-3 sm:p-6 sm:pb-4">
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <CalendarDays className="mt-0.5 h-8 w-8 shrink-0 text-primary sm:h-9 sm:w-9" strokeWidth={2} aria-hidden />
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-tight tracking-tight sm:text-2xl">{isToday ? "Budget today" : "Budgets this month"}</h2>
            {hasCats && (
              <p className="mt-1 text-sm text-muted-foreground sm:text-base">
                <span className="tabular font-semibold text-foreground">{money(spent)}</span> spent of <span className="tabular">{money(budget)}</span> {isToday ? "for today" : "this month"}
              </p>
            )}
          </div>
        </div>
        <Link
          href="/budgets"
          onClick={tap("/budgets")}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-3.5 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4 sm:py-2"
        >
          Open <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <CardContent className="space-y-3 px-3 pb-3 sm:space-y-4 sm:px-6 sm:pb-6">
        {/* Totals: ring | spent | remaining */}
        {hasCats && (
          <div className="relative overflow-hidden rounded-2xl border border-primary/10 bg-gradient-to-br from-primary/[0.14] via-primary/[0.06] to-primary/[0.03] p-3 sm:p-5">
            <span aria-hidden className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-primary/[0.07]" />
            <span aria-hidden className="pointer-events-none absolute -right-2 -top-6 h-24 w-24 rounded-full bg-primary/[0.06]" />
            <div className="relative flex items-center gap-3 sm:gap-6">
              <Ring
                pct={used}
                color={over ? DANGER : PRIMARY}
                track={over ? "hsl(var(--destructive) / 0.14)" : PRIMARY_TRACK}
                stroke={7}
                dot
                className="h-24 w-24 rounded-full bg-card/70 sm:h-32 sm:w-32"
                label={`${fmtPct(used)} of ${isToday ? "today's" : "this month's"} budget spent`}
              >
                <span className={cn("tabular text-xl font-bold leading-none sm:text-3xl", over && "text-destructive")}>{fmtPct(used)}</span>
                <span className="mt-1 text-xs text-muted-foreground sm:text-sm">Spent</span>
              </Ring>
              <span aria-hidden className="h-20 w-px shrink-0 self-center bg-primary/20 sm:h-24" />
              <div className="min-w-0 flex-1">
                <div className="grid grid-cols-2">
                  <div className="min-w-0 pr-2 sm:pr-4">
                    <p className="truncate text-xs text-muted-foreground sm:text-sm">{isToday ? "Spent Today" : "Spent"}</p>
                    <p className="tabular mt-0.5 truncate text-lg font-bold tracking-tight sm:text-3xl" title={money(spent)}>
                      {money(spent)}
                    </p>
                  </div>
                  <div className="min-w-0 border-l border-primary/20 pl-2 sm:pl-5">
                    <p className="truncate text-xs text-muted-foreground sm:text-sm">{over ? "Overspent" : "Remaining"}</p>
                    <p className={cn("tabular mt-0.5 truncate text-lg font-bold tracking-tight sm:text-3xl", over ? "text-destructive" : "text-primary")} title={money(Math.abs(left))}>
                      {money(Math.abs(left))}
                    </p>
                  </div>
                </div>
                <DotBar pct={used} color={over ? DANGER : PRIMARY} track="hsl(var(--primary) / 0.16)" dot={false} className="mt-3 h-2.5 sm:mt-4" label={`Share of ${isToday ? "today's" : "this month's"} budget spent`} />
                <p className="mt-2 text-xs text-muted-foreground sm:mt-3 sm:text-sm">{isToday ? "Your daily budget" : "Your monthly budget"}</p>
              </div>
            </div>
          </div>
        )}

        {/* One row per budget */}
        <ul className="grid grid-cols-1 gap-2.5 sm:gap-3 xl:grid-cols-2">
          {list.map((a) => (
            <BudgetRow key={a.budget.id} a={a} today={isToday} onTap={tap(`/budgets?budget=${a.budget.id}`)} />
          ))}
        </ul>

        {hasCats && <StayOnTrack left={left} scope={isToday ? "today" : "month"} />}
      </CardContent>
    </Card>
  );
}

/** Icon, name, spent / budget, a bar, the share used and a chevron. Opens the budget. */
function BudgetRow({ a, today, onTap }: { a: BudgetAnalysis; today: boolean; onTap: React.MouseEventHandler<HTMLAnchorElement> }) {
  const { money } = useFormat();
  const h = budgetHue(a);
  // Today: spent today against today's share (balance ÷ days left). Month: spent against the month's budget.
  const spent = today ? a.spentToday : a.spent;
  const limit = today ? a.todayAllowance : a.limit;
  const used = usedOf(spent, limit);
  const over = spent > limit;
  const bar = <DotBar pct={used} color={over ? DANGER : h.c} track="hsl(var(--muted))" dot={false} label={`${a.name}: share of ${today ? "today's " : ""}budget used`} />;

  return (
    <li className="min-w-0">
      <Link
        href={`/budgets?budget=${a.budget.id}`}
        onClick={onTap}
        className="group flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-4 sm:p-3.5"
      >
        <BudgetIconTile a={a} className="h-12 w-12 sm:h-16 sm:w-16" iconClassName="h-6 w-6 sm:h-8 sm:w-8" />
        <div className="min-w-0 flex-1 sm:flex-none sm:basis-[38%]">
          <p className="truncate font-bold leading-tight sm:text-lg" title={a.name}>
            {a.name}
          </p>
          <p className="mt-0.5 truncate text-sm sm:text-base">
            <span className={cn("tabular font-semibold", over && "text-destructive")}>{money(spent)}</span>
            <span className="tabular text-muted-foreground"> / {money(limit)}</span>
          </p>
          <div className="mt-2 sm:hidden">{bar}</div>
        </div>
        <div className="hidden min-w-0 flex-1 sm:block">{bar}</div>
        <span
          className={cn("tabular shrink-0 rounded-full px-3 py-1 text-sm font-bold sm:px-4 sm:py-1.5 sm:text-base", over && "bg-destructive/10 text-destructive")}
          style={over ? undefined : { backgroundColor: h.a(0.12), color: h.c }}
        >
          {fmtPct(used)}
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}

/** No budgets yet: invite the user to set one up. */
function NoBudgets({ className, onTap }: { className?: string; onTap: React.MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <Card className={cn("relative min-w-0 overflow-hidden animate-fade-in", className)}>
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/[0.07]" />
      <span aria-hidden className="pointer-events-none absolute -bottom-12 right-16 h-28 w-28 rounded-full bg-amber-400/10" />
      <CardContent className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <PiggyBank className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold">Set a budget and we&apos;ll help manage your money</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick a monthly limit for the things you spend on most. We&apos;ll show how much you can spend each day, warn you before you overspend, and track every month for you.
          </p>
        </div>
        <Link
          href="/budgets"
          onClick={onTap}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Plus className="h-4 w-4" /> Create a budget
        </Link>
      </CardContent>
    </Card>
  );
}
