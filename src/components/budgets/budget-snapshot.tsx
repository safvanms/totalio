"use client";

import Link from "next/link";
import { ChevronRight, PiggyBank } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { useFormat } from "@/hooks/use-settings";
import { useTap } from "@/components/layout/app-shell";
import { monthOf, type BudgetAnalysis } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { BudgetBar, fmtPct, STATUS, useBudgetOverview } from "./budget-ui";

/** Dashboard: each budget as a plain progress bar with its numbers. Hidden until a budget exists. */
export function BudgetSnapshot({ className }: { className?: string }) {
  const { overview } = useBudgetOverview(monthOf(todayKey()));
  const { money } = useFormat();
  const tap = useTap();
  if (!overview) return null;
  const list = [...(overview.overall ? [overview.overall] : []), ...overview.items].filter((a) => a.status !== "upcoming");
  if (!list.length) return null;
  const t = overview.totals;

  return (
    <Card className={cn("min-w-0 animate-fade-in", className)}>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <PiggyBank className="h-4 w-4 text-primary" /> Budgets this month
          </CardTitle>
          {overview.items.length > 0 && (
            <CardDescription className="mt-1">
              {money(t.spent)} spent of {money(t.limit)}
            </CardDescription>
          )}
        </div>
        <Link href="/budgets" onClick={tap("/budgets")} className="inline-flex shrink-0 items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Open <ChevronRight className="h-4 w-4" />
        </Link>
      </CardHeader>
      <CardContent>
        <ul className="space-y-5">
          {list.map((a) => (
            <BudgetLine key={a.budget.id} a={a} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function BudgetLine({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  const over = a.remaining < 0;
  return (
    <li className="min-w-0">
      <div className="mb-2 flex items-center gap-2.5">
        {a.category ? (
          <CategoryIcon icon={a.category.icon} color={a.category.color} size="xs" />
        ) : (
          <PiggyBank className="h-4 w-4 shrink-0 text-primary" />
        )}
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
        <span className={cn("tabular shrink-0 text-sm font-semibold", over ? "text-destructive" : "text-foreground")}>
          {money(Math.abs(a.remaining))}
          <span className="font-normal text-muted-foreground">{over ? " over" : " left"}</span>
        </span>
      </div>

      <BudgetBar usedPct={a.usedPct} status={a.status} label={`${a.name}: share of budget used`} />

      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular truncate">
          {money(a.spent)} spent of {money(a.limit)}
        </span>
        <span className={cn("tabular shrink-0 font-semibold", STATUS[a.status].text)}>{fmtPct(a.usedPct)} used</span>
      </div>

      {a.isCurrent && a.daysLeft > 0 && !over && (
        <p className="mt-1 text-xs text-muted-foreground">
          {a.leftToday > 0 ? (
            <>
              <span className="tabular font-medium text-foreground">{money(a.leftToday)}</span> left to spend today
            </>
          ) : (
            "Today's share is used up"
          )}
        </p>
      )}
    </li>
  );
}
