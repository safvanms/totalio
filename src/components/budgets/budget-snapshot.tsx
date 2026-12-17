"use client";

import Link from "next/link";
import { CalendarDays, ChevronRight, PiggyBank, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/primitives";
import { useFormat } from "@/hooks/use-settings";
import { useTap } from "@/components/layout/app-shell";
import { monthOf, type BudgetAnalysis } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useBudgetOverview } from "./budget-ui";
import { BudgetIconTile } from "./budget-visuals";

/** Budgets that have a share for today: running this month, with days left. */
const runningToday = (a: BudgetAnalysis) => a.status !== "upcoming" && a.daysLeft > 0;

/**
 * Dashboard: what's left to spend today, in total and per budget. Nothing
 * more: the Budgets page (behind "Open" and each row) has the full details.
 * Hidden until a budget exists. Today = what's left of the month ÷ the days left.
 */
export function BudgetSnapshot({ className }: { className?: string }) {
  const today = todayKey();
  const { overview } = useBudgetOverview(monthOf(today));
  const { money } = useFormat();
  const tap = useTap();
  if (!overview) return null;
  if (!overview.items.length && !overview.overall) return <NoBudgets className={className} onTap={tap("/budgets")} />;
  const list = [...(overview.overall ? [overview.overall] : []), ...overview.items].filter(runningToday);
  if (!list.length) return null;

  // The category budgets added up (or the overall budget when that's all there is).
  const cats = overview.items.filter(runningToday);
  const left = cats.length ? cats.reduce((s, a) => s + a.leftToday, 0) : list[0].leftToday;
  const over = left < 0;

  return (
    <Card className={cn("min-w-0 overflow-hidden rounded-3xl animate-fade-in", className)}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3 p-4 pb-3 sm:p-6 sm:pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <CalendarDays className="h-7 w-7 shrink-0 text-primary sm:h-8 sm:w-8" strokeWidth={2} aria-hidden />
          <h2 className="truncate text-lg font-bold leading-tight tracking-tight sm:text-xl">Budget today</h2>
        </div>
      </div>

      <CardContent className="space-y-3 px-3 pb-3 sm:px-6 sm:pb-6">
        {/* What's left today, all budgets together */}
        <div
          className={cn(
            "relative overflow-hidden rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4",
            over ? "border-destructive/15 bg-destructive/[0.06]" : "border-primary/10 bg-gradient-to-br from-primary/[0.12] via-primary/[0.06] to-primary/[0.03]",
          )}
          role="status"
        >
          <span aria-hidden className={cn("pointer-events-none absolute -right-10 -top-14 h-32 w-32 rounded-full", over ? "bg-destructive/[0.06]" : "bg-primary/[0.07]")} />
          <p className="relative min-w-0 truncate">
            <span className={cn("tabular text-2xl font-bold tracking-tight sm:text-3xl", over ? "text-destructive" : "text-primary")}>{money(Math.abs(left))}</span>
            <span className="text-sm text-muted-foreground sm:text-base">{over ? " overspent today." : " is remaining today."}</span>
          </p>
        </div>

        {/* One row per budget */}
        <ul className="grid grid-cols-1 gap-2 sm:gap-2.5 xl:grid-cols-2">
          {list.map((a) => (
            <BudgetRow key={a.budget.id} a={a} onTap={tap(`/budgets?budget=${a.budget.id}`)} />
          ))}
        </ul>

        <div className="flex justify-center">
          <Link
            href="/budgets"
            onClick={tap("/budgets")}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View budgets <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

/** Icon, name, "₹X is remaining" and a chevron. Opens the budget on the Budgets page. */
function BudgetRow({ a, onTap }: { a: BudgetAnalysis; onTap: React.MouseEventHandler<HTMLAnchorElement> }) {
  const { money } = useFormat();
  const over = a.leftToday < 0;
  return (
    <li className="min-w-0">
      <Link
        href={`/budgets?budget=${a.budget.id}`}
        onClick={onTap}
        className="group flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-2.5 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-3"
      >
        <BudgetIconTile a={a} className="h-11 w-11 rounded-xl sm:h-12 sm:w-12" iconClassName="h-5 w-5 sm:h-6 sm:w-6" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight" title={a.name}>
            {a.name}
          </p>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            <span className={cn("tabular font-semibold", over ? "text-destructive" : "text-foreground")}>{money(Math.abs(a.leftToday))}</span>
            {over ? " overspent today" : " is remaining"}
          </p>
        </div>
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
