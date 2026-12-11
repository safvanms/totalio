"use client";

import { CalendarCheck, PiggyBank } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { useFormat } from "@/hooks/use-settings";
import type { BudgetAnalysis, BudgetOverview } from "@/lib/budget";
import { cn } from "@/lib/utils";

/** Running category budgets for the current month, most used first. */
export function todayItems(o: BudgetOverview) {
  return o.items
    .filter((a) => a.isCurrent && a.status !== "upcoming" && a.daysLeft > 0)
    .sort((x, y) => y.recentCount - x.recentCount || y.limit - x.limit || x.name.localeCompare(y.name));
}

/** "You have ₹120 left to spend today on Food & Drinks" */
export function TodaySentence({ a, className }: { a: BudgetAnalysis; className?: string }) {
  const { money } = useFormat();
  const over = a.leftToday < 0;
  const none = !over && a.todayAllowance <= 0;
  return (
    <p className={cn("text-sm leading-snug", className)}>
      {none ? (
        <>
          Nothing left to spend on <span className="font-semibold">{a.name}</span> this month
        </>
      ) : over ? (
        <>
          You&apos;ve spent <span className="tabular font-semibold text-destructive">{money(-a.leftToday)}</span> more than today&apos;s share on <span className="font-semibold">{a.name}</span>
        </>
      ) : (
        <>
          You have <span className="tabular font-semibold text-success">{money(a.leftToday)}</span> left to spend today on <span className="font-semibold">{a.name}</span>
        </>
      )}
    </p>
  );
}

function Icon({ a, size = "sm" }: { a: BudgetAnalysis; size?: "xs" | "sm" }) {
  return a.category ? (
    <CategoryIcon icon={a.category.icon} color={a.category.color} size={size} />
  ) : (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
      <PiggyBank className="h-4 w-4" />
    </span>
  );
}

/** Budgets page: every category budget's room for today, with the month's context. */
export function TodayCard({ overview, className, highlight }: { overview: BudgetOverview; className?: string; highlight?: boolean }) {
  const { money } = useFormat();
  const items = todayItems(overview);
  if (!items.length) return null;
  const overall = overview.overall && overview.overall.isCurrent && overview.overall.status !== "upcoming" && overview.overall.daysLeft > 0 ? overview.overall : null;
  const daysLeft = items[0].daysLeft;

  return (
    <Card id="today" className={cn("min-w-0 scroll-mt-24 overflow-hidden transition-shadow", highlight && "ring-2 ring-primary/40", className)}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CalendarCheck className="h-4 w-4 text-primary" /> What you can spend today
          </h2>
          <p className="text-xs text-muted-foreground">
            What&apos;s left in each budget, shared evenly over the {daysLeft} {daysLeft === 1 ? "day" : "days"} left this month. Most used first.
          </p>
        </div>
        {overall && (
          <p className="rounded-lg bg-muted px-2.5 py-1.5 text-xs">
            Overall today: <span className={cn("tabular font-semibold", overall.leftToday < 0 ? "text-destructive" : "text-foreground")}>{overall.leftToday < 0 ? `${money(-overall.leftToday)} over` : `${money(overall.leftToday)} left`}</span>
          </p>
        )}
      </div>

      {/* Column labels (wide screens) */}
      <div className="hidden grid-cols-[minmax(0,2.4fr)_repeat(4,minmax(0,1fr))] gap-4 border-b bg-muted/40 px-5 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground md:grid">
        <span>Budget</span>
        <span className="text-right">Left today</span>
        <span className="text-right">Today&apos;s share</span>
        <span className="text-right">Spent today</span>
        <span className="text-right">Left this month</span>
      </div>

      <ul className="divide-y">
        {items.map((a) => {
          const over = a.leftToday < 0;
          const used = a.todayAllowance > 0 ? Math.min(100, (a.spentToday / a.todayAllowance) * 100) : a.spentToday > 0 ? 100 : 0;
          return (
            <li key={a.budget.id} className="px-4 py-3 sm:px-5 md:grid md:grid-cols-[minmax(0,2.4fr)_repeat(4,minmax(0,1fr))] md:items-center md:gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <Icon a={a} />
                <div className="min-w-0 flex-1">
                  <TodaySentence a={a} />
                  <div className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-muted" role="progressbar" aria-label={`${a.name}: share of today's amount spent`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)}>
                    <div className={cn("h-full rounded-full", over ? "bg-destructive" : used >= 80 ? "bg-warning" : "bg-success")} style={{ width: `${used}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {a.recentCount} {a.recentCount === 1 ? "entry" : "entries"} in the last 30 days
                  </p>
                </div>
              </div>

              {/* Phones: the numbers in a row */}
              <dl className="mt-2.5 grid grid-cols-3 gap-2 text-xs md:hidden">
                <Num label="Today's share" value={money(a.todayAllowance)} />
                <Num label="Spent today" value={money(a.spentToday)} />
                <Num label="Left this month" value={a.remaining < 0 ? `${money(-a.remaining)} over` : money(a.remaining)} tone={a.remaining < 0 ? "text-destructive" : undefined} />
              </dl>

              {/* Wide */}
              <span className={cn("hidden text-right tabular text-sm font-semibold md:block", over ? "text-destructive" : "text-success")}>{over ? `−${money(-a.leftToday)}` : money(a.leftToday)}</span>
              <span className="hidden text-right tabular text-sm md:block">{money(a.todayAllowance)}</span>
              <span className="hidden text-right tabular text-sm text-muted-foreground md:block">{money(a.spentToday)}</span>
              <span className="hidden text-right md:block">
                <span className={cn("tabular text-sm font-medium", a.remaining < 0 && "text-destructive")}>{a.remaining < 0 ? `${money(-a.remaining)} over` : money(a.remaining)}</span>
                <span className="block text-[11px] text-muted-foreground">of {money(a.limit)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Num({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/50 px-2 py-1.5">
      <dt className="truncate text-[10px] text-muted-foreground">{label}</dt>
      <dd className={cn("tabular truncate font-semibold", tone)}>{value}</dd>
    </div>
  );
}
