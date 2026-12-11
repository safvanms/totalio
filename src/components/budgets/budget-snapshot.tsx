"use client";

import Link from "next/link";
import { ChevronRight, PiggyBank } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { useFormat } from "@/hooks/use-settings";
import { useTap } from "@/components/layout/app-shell";
import { monthOf } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { BudgetBar, budgetHeadline, fmtPct, LeftAmount, PaceKey, STATUS, StatusChip, useBudgetOverview } from "./budget-ui";

/**
 * Dashboard: one headline (how much is left this month), then the budgets that
 * need attention, worst first. Hidden until a budget exists.
 */
export function BudgetSnapshot({ className }: { className?: string }) {
  const { overview } = useBudgetOverview(monthOf(todayKey()));
  const { money } = useFormat();
  const tap = useTap();
  if (!overview) return null;
  const running = overview.items.filter((a) => a.status !== "upcoming");
  if (!running.length && !(overview.overall && overview.overall.status !== "upcoming")) return null;

  const h = budgetHeadline(overview);
  const c = overview.counts;
  const attention = running.filter((a) => a.status === "over" || a.status === "risk" || a.status === "warning");
  // Items are already sorted worst first; when all is well show the most used ones.
  const shown = (attention.length ? attention : running).slice(0, 4);
  const projectedOver = h.isCurrent && h.projected > h.limit;

  return (
    <Card className={cn("min-w-0 animate-fade-in", className)}>
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2">
          <PiggyBank className="h-4 w-4 text-primary" /> Budgets this month
        </CardTitle>
        <Link href="/budgets" onClick={tap("/budgets")} className="inline-flex shrink-0 items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Open <ChevronRight className="h-4 w-4" />
        </Link>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Headline */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">{h.label}</p>
              <p className="text-2xl font-semibold tracking-tight">
                <LeftAmount remaining={h.remaining} />
              </p>
            </div>
            <StatusChip status={h.status} />
          </div>
          <BudgetBar usedPct={h.usedPct} pacePct={h.pacePct} status={h.status} size="lg" label="Share of the budget used" />
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>
              <span className="tabular font-medium text-foreground">{money(h.spent)}</span> spent of {money(h.limit)} · {fmtPct(h.usedPct)}
            </span>
            {h.isCurrent && h.remaining > 0 && (
              <span>
                <span className="tabular font-medium text-foreground">{money(h.safeDaily)}</span>/day for {h.daysLeft} {h.daysLeft === 1 ? "day" : "days"}
              </span>
            )}
          </div>
          {projectedOver && (
            <p className="rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
              At this pace you&apos;ll spend <span className="tabular font-semibold">{money(h.projected)}</span>, {money(h.projected - h.limit)} over.
            </p>
          )}
          {h.pacePct != null && <PaceKey />}
        </div>

        {/* Status counts */}
        {running.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {(["over", "risk", "warning", "ok"] as const)
              .filter((s) => c[s] > 0)
              .map((s) => {
                const S = STATUS[s];
                return (
                  <span key={s} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", S.chip)}>
                    <S.icon className="h-3 w-3" aria-hidden />
                    <span className="tabular font-semibold">{c[s]}</span> {S.label.toLowerCase()}
                  </span>
                );
              })}
          </div>
        )}

        {/* Budgets needing attention */}
        {shown.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">{attention.length ? "Needs attention" : "Most used"}</p>
            <ul className="divide-y rounded-xl border">
              {shown.map((a) => (
                <li key={a.budget.id} className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    {a.category ? <CategoryIcon icon={a.category.icon} color={a.category.color} size="xs" /> : <PiggyBank className="h-4 w-4 text-primary" />}
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
                    <LeftAmount remaining={a.remaining} className="text-sm" />
                  </div>
                  <BudgetBar className="mt-2" usedPct={a.usedPct} pacePct={a.isCurrent && a.activeDays ? (a.elapsedDays / a.activeDays) * 100 : null} status={a.status} size="sm" label={`${a.name}: share of budget used`} />
                  <p className="mt-1 flex justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="tabular truncate">
                      {money(a.spent)} of {money(a.limit)}
                    </span>
                    <span className={cn("inline-flex shrink-0 items-center gap-1 font-medium", STATUS[a.status].text)}>
                      {fmtPct(a.usedPct)} · {STATUS[a.status].label}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
            {(attention.length || running.length) > shown.length && (
              <Link href="/budgets" onClick={tap("/budgets")} className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
                See all {running.length} budgets
              </Link>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
