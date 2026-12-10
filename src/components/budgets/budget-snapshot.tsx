"use client";

import Link from "next/link";
import { ChevronRight, PiggyBank } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { useFormat } from "@/hooks/use-settings";
import { useTap } from "@/components/layout/app-shell";
import { monthOf } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { BudgetBar, fmtPct, STATUS, StatusChip, useBudgetOverview } from "./budget-ui";

/** Dashboard: this month's budgets that need attention first. Hidden until a budget exists. */
export function BudgetSnapshot({ className }: { className?: string }) {
  const { overview } = useBudgetOverview(monthOf(todayKey()));
  const { money } = useFormat();
  const tap = useTap();
  if (!overview) return null;
  const all = [...(overview.overall ? [overview.overall] : []), ...overview.items].filter((a) => a.status !== "upcoming");
  if (!all.length) return null;
  const shown = all.slice(0, 4);
  const attention = overview.counts.over + overview.counts.risk + overview.counts.warning;
  return (
    <Card className={cn("min-w-0 animate-fade-in", className)}>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <PiggyBank className="h-4 w-4 text-primary" /> Budgets this month
          </CardTitle>
          <CardDescription className="mt-1">
            {attention ? `${attention} ${attention === 1 ? "budget needs" : "budgets need"} attention` : "Everything is on track"}
            {overview.health !== null && ` · health ${overview.health}/100`}
          </CardDescription>
        </div>
        <Link href="/budgets" onClick={tap("/budgets")} className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Open Budgets <ChevronRight className="h-4 w-4" />
        </Link>
      </CardHeader>
      <CardContent>
        <ul className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          {shown.map((a) => (
            <li key={a.budget.id} className="min-w-0">
              <div className="mb-1.5 flex items-center gap-2">
                {a.category ? <CategoryIcon icon={a.category.icon} color={a.category.color} size="xs" /> : <PiggyBank className="h-4 w-4 text-primary" />}
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
                <StatusChip status={a.status} />
              </div>
              <BudgetBar usedPct={a.usedPct} pacePct={a.activeDays ? (a.elapsedDays / a.activeDays) * 100 : null} status={a.status} size="sm" label={`${a.name}: share of budget used`} />
              <p className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
                <span className="tabular truncate">
                  {money(a.spent)} of {money(a.limit)}
                </span>
                <span className={cn("tabular shrink-0 font-medium", STATUS[a.status].text)}>{fmtPct(a.usedPct)}</span>
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
