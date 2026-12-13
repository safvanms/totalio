"use client";

import Link from "next/link";
import { ChevronRight, PiggyBank, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { useFormat } from "@/hooks/use-settings";
import { useTap } from "@/components/layout/app-shell";
import { monthOf, type BudgetAnalysis, type BudgetStatus } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import type { DateRange } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BudgetBar, fmtPct, STATUS, useBudgetOverview } from "./budget-ui";

/**
 * Dashboard: each budget as a plain progress bar with its numbers. Hidden until
 * a budget exists. When the dashboard is filtered to today it shows today's
 * budget instead: what's left of the month, divided by the days left.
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

  const t = overview.totals;
  const cats = overview.items.filter((a) => a.status !== "upcoming" && a.daysLeft > 0);
  const todayBudget = cats.reduce((s, a) => s + a.todayAllowance, 0);
  const todaySpent = cats.reduce((s, a) => s + a.spentToday, 0);

  return (
    <Card className={cn("min-w-0 animate-fade-in", className)}>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <PiggyBank className="h-4 w-4 text-primary" /> {isToday ? "Budget today" : "Budgets this month"}
          </CardTitle>
          {overview.items.length > 0 && (
            <CardDescription className="mt-1">
              {isToday ? (
                <>
                  {money(todaySpent)} spent of {money(todayBudget)} for today
                  <span className="block text-[11px]">Each budget&apos;s balance divided by the days left this month</span>
                </>
              ) : (
                <>
                  {money(t.spent)} spent of {money(t.limit)}
                </>
              )}
            </CardDescription>
          )}
        </div>
        <Link href="/budgets" onClick={tap("/budgets")} className="inline-flex shrink-0 items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Open <ChevronRight className="h-4 w-4" />
        </Link>
      </CardHeader>
      <CardContent>
        <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 [&>li:last-child:nth-child(odd)]:col-span-2">{list.map((a) => <BudgetTile key={a.budget.id} a={a} today={isToday} />)}</ul>
      </CardContent>
    </Card>
  );
}

/** One budget as a small bordered card: amount of limit, a bar, and what's left. */
function BudgetTile({ a, today }: { a: BudgetAnalysis; today: boolean }) {
  const { money } = useFormat();
  // Today: spent today against today's share (balance ÷ days left). Month: spent against the month's budget.
  const spent = today ? a.spentToday : a.spent;
  const limit = today ? a.todayAllowance : a.limit;
  const left = today ? a.leftToday : a.remaining;
  const usedPct = today ? (limit > 0 ? (spent / limit) * 100 : spent > 0 ? Infinity : 0) : a.usedPct;
  const status: BudgetStatus = today ? (left < 0 ? "over" : usedPct >= 80 ? "warning" : "ok") : a.status;
  const over = left < 0;
  const balance = a.limit - (a.spent - a.spentToday); // what was left this morning

  return (
    <li className={cn("flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3 sm:p-4", over && "border-destructive/30 bg-destructive/[0.03]")}>
      <div className="flex min-w-0 items-center gap-2">
        {a.category ? (
          <CategoryIcon icon={a.category.icon} color={a.category.color} size="sm" />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <PiggyBank className="h-4 w-4" />
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight" title={a.name}>
            {a.name}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">{today ? "Today's budget" : "Monthly budget"}</p>
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-1.5">
        <p className="min-w-0 truncate">
          <span className="tabular text-base font-semibold sm:text-lg">{money(spent)}</span>
          <span className="tabular text-xs text-muted-foreground"> / {money(limit)}</span>
        </p>
        <span className={cn("tabular shrink-0 text-[11px] font-semibold", STATUS[status].text)}>{fmtPct(usedPct)}</span>
      </div>

      <BudgetBar usedPct={usedPct} status={status} size="sm" label={`${a.name}: share of ${today ? "today's " : ""}budget used`} />

      <p className={cn("truncate text-xs font-semibold", over ? "text-destructive" : "text-success")}>
        <span className="tabular">{money(Math.abs(left))}</span>
        <span className="font-normal">{over ? " overspent" : today ? " left today" : " remaining"}</span>
      </p>

      {today && (
        <p className="text-[10.5px] leading-snug text-muted-foreground">
          {balance > 0 ? (
            <>
              {money(balance)} ÷ {a.daysLeft} {a.daysLeft === 1 ? "day" : "days"} left
            </>
          ) : (
            <span className="text-destructive">Month overspent by {money(-balance)}</span>
          )}
        </p>
      )}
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
