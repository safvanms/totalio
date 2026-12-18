"use client";

import { ChevronRight, Lightbulb } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { useFormat } from "@/hooks/use-settings";
import type { BudgetAnalysis, BudgetOverview } from "@/lib/budget";
import { cn } from "@/lib/utils";
import { BudgetIconTile, budgetHue } from "./budget-visuals";

/** Running category budgets for the current month, most used first. */
export function todayItems(o: BudgetOverview) {
  return o.items
    .filter((a) => a.isCurrent && a.status !== "upcoming" && a.daysLeft > 0)
    .sort((x, y) => y.recentCount - x.recentCount || y.limit - x.limit || x.name.localeCompare(y.name));
}

/** Budgets page: what each budget allows today, one compact row each. Tap a row for the budget's details. */
export function TodayCard({ overview, onOpen, className, highlight }: { overview: BudgetOverview; onOpen: (id: string) => void; className?: string; highlight?: boolean }) {
  const { money } = useFormat();
  const items = todayItems(overview);
  if (!items.length) return null;
  const overall = overview.overall && overview.overall.isCurrent && overview.overall.status !== "upcoming" && overview.overall.daysLeft > 0 ? overview.overall : null;
  const total = overall ? overall.leftToday : items.reduce((s, a) => s + a.leftToday, 0);
  const daysLeft = items[0].daysLeft;

  return (
    <Card
      id="today"
      role="region"
      aria-label="What you can spend today"
      className={cn("min-w-0 scroll-mt-24 overflow-hidden transition-shadow", highlight && "ring-2 ring-primary/40 ring-offset-4 ring-offset-background", className)}
    >
      {/* Header: title | all budgets together */}
      <div className="flex items-center justify-between gap-3 border-b p-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Lightbulb className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Spend today</h2>
            <p className="text-xs text-muted-foreground">
              Shared over the {daysLeft} {daysLeft === 1 ? "day" : "days"} left. Tap one for its details.
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className={cn("tabular text-base font-bold leading-tight sm:text-lg", total < 0 && "text-destructive")}>{money(Math.abs(total))}</p>
          <p className="text-[11px] text-muted-foreground">{total < 0 ? "overspent today" : overall ? "left today, overall" : "left today, in all"}</p>
        </div>
      </div>

      <ul className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2 sm:gap-3 sm:p-6 xl:grid-cols-3">
        {items.map((a) => (
          <TodayRow key={a.budget.id} a={a} onOpen={() => onOpen(a.budget.id)} />
        ))}
      </ul>
    </Card>
  );
}

function TodayRow({ a, onOpen }: { a: BudgetAnalysis; onOpen: () => void }) {
  const { money } = useFormat();
  const h = budgetHue(a);
  const over = a.leftToday < 0;
  const used = a.todayAllowance > 0 ? Math.min(100, (a.spentToday / a.todayAllowance) * 100) : a.spentToday > 0 ? 100 : 0;

  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "group flex w-full min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-3.5",
          over && "border-destructive/30",
        )}
      >
        <BudgetIconTile a={a} className="h-11 w-11 rounded-xl" iconClassName="h-5 w-5" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate font-semibold leading-tight" title={a.name}>
              {a.name}
            </span>
            <span className={cn("tabular shrink-0 text-sm font-bold", over && "text-destructive")}>
              {over ? "−" : ""}
              {money(Math.abs(a.leftToday))}
            </span>
          </span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${used}%`, backgroundColor: over ? "hsl(var(--destructive))" : h.c }} />
          </span>
          <span className="mt-1 block truncate text-xs text-muted-foreground">
            <span className="tabular">{money(a.spentToday)}</span> of <span className="tabular">{money(a.todayAllowance)}</span> spent today
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </button>
    </li>
  );
}
