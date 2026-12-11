"use client";

import Link from "next/link";
import { ChevronRight, PiggyBank } from "lucide-react";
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
        <ul className="space-y-5">{list.map((a) => (isToday ? <TodayLine key={a.budget.id} a={a} /> : <MonthLine key={a.budget.id} a={a} />))}</ul>
      </CardContent>
    </Card>
  );
}

function Name({ a, right }: { a: BudgetAnalysis; right: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2.5">
      {a.category ? <CategoryIcon icon={a.category.icon} color={a.category.color} size="xs" /> : <PiggyBank className="h-4 w-4 shrink-0 text-primary" />}
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
      {right}
    </div>
  );
}

/** "₹838.71 left" / "₹87.10 overspent" */
function Balance({ amount }: { amount: number }) {
  const { money } = useFormat();
  const over = amount < 0;
  return (
    <span className={cn("tabular shrink-0 text-sm font-semibold", over ? "text-destructive" : "text-foreground")}>
      {money(Math.abs(amount))}
      <span className="font-normal text-muted-foreground">{over ? " overspent" : " left"}</span>
    </span>
  );
}

/** This month: spent against the month's budget. */
function MonthLine({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  return (
    <li className="min-w-0">
      <Name a={a} right={<Balance amount={a.remaining} />} />
      <BudgetBar usedPct={a.usedPct} status={a.status} label={`${a.name}: share of budget used`} />
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular truncate">
          {money(a.spent)} spent of {money(a.limit)}
        </span>
        <span className={cn("tabular shrink-0 font-semibold", STATUS[a.status].text)}>{fmtPct(a.usedPct)} used</span>
      </div>
    </li>
  );
}

/** Today: spent today against today's share (balance ÷ days left). */
function TodayLine({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  const balance = a.limit - (a.spent - a.spentToday); // what was left this morning
  const usedPct = a.todayAllowance > 0 ? (a.spentToday / a.todayAllowance) * 100 : a.spentToday > 0 ? Infinity : 0;
  const status: BudgetStatus = a.leftToday < 0 ? "over" : usedPct >= 80 ? "warning" : "ok";
  return (
    <li className="min-w-0">
      <Name a={a} right={<Balance amount={a.leftToday} />} />
      <BudgetBar usedPct={usedPct} status={status} label={`${a.name}: share of today's budget used`} />
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular truncate">
          {money(a.spentToday)} spent of {money(a.todayAllowance)} today
        </span>
        <span className={cn("tabular shrink-0 font-semibold", STATUS[status].text)}>{fmtPct(usedPct)} used</span>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {balance > 0 ? (
          <>
            {money(balance)} balance ÷ {a.daysLeft} {a.daysLeft === 1 ? "day" : "days"} left = <span className="tabular font-medium text-foreground">{money(a.todayAllowance)}</span> a day
          </>
        ) : (
          <span className="text-destructive">This month&apos;s budget is already overspent by {money(-balance)}</span>
        )}
      </p>
    </li>
  );
}
