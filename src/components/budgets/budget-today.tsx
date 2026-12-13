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
    <section id="today" aria-label="What you can spend today" className={cn("min-w-0 scroll-mt-24 rounded-2xl transition-shadow", highlight && "ring-2 ring-primary/40 ring-offset-4 ring-offset-background", className)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CalendarCheck className="h-4 w-4 text-primary" /> What you can spend today
          </h2>
          <p className="text-xs text-muted-foreground">
            What&apos;s left in each budget, shared evenly over the {daysLeft} {daysLeft === 1 ? "day" : "days"} left this month. Most used first.
          </p>
        </div>
        {overall && (
          <p className="rounded-lg border bg-card px-2.5 py-1.5 text-xs shadow-sm">
            Overall today: <span className={cn("tabular font-semibold", overall.leftToday < 0 ? "text-destructive" : "text-foreground")}>{overall.leftToday < 0 ? `${money(-overall.leftToday)} overspent` : `${money(overall.leftToday)} left`}</span>
          </p>
        )}
      </div>

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 sm:[&>li:last-child:nth-child(odd)]:col-span-2">
        {items.map((a) => {
          const over = a.leftToday < 0;
          const used = a.todayAllowance > 0 ? Math.min(100, (a.spentToday / a.todayAllowance) * 100) : a.spentToday > 0 ? 100 : 0;
          return (
            <li key={a.budget.id} className="min-w-0">
              <Card className={cn("flex h-full min-w-0 flex-col gap-3 p-4", over && "border-destructive/30")}>
                {/* Name + left today */}
                <div className="flex items-center gap-2.5">
                  <Icon a={a} />
                  <span className="min-w-0 flex-1 truncate font-semibold" title={a.name}>
                    {a.name}
                  </span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", over ? "bg-destructive/10 text-destructive" : a.todayAllowance <= 0 ? "bg-muted text-muted-foreground" : "bg-success/10 text-success")}>
                    {over ? "Overspent" : a.todayAllowance <= 0 ? "Nothing left" : "Can spend"}
                  </span>
                </div>

                <div>
                  <p className={cn("tabular text-2xl font-semibold tracking-tight", over ? "text-destructive" : "text-foreground")}>
                    {money(Math.abs(a.leftToday))}
                    <span className="text-sm font-normal text-muted-foreground">{over ? " overspent today" : " left today"}</span>
                  </p>
                  <TodaySentence a={a} className="mt-0.5 text-xs text-muted-foreground" />
                </div>

                <div className="h-2 w-full rounded-full bg-muted" role="progressbar" aria-label={`${a.name}: share of today's amount spent`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)}>
                  <div className={cn("h-full rounded-full transition-[width] duration-500", over ? "bg-destructive" : used >= 80 ? "bg-warning" : "bg-success")} style={{ width: `${used}%` }} />
                </div>

                <dl className="grid grid-cols-3 gap-2 text-xs">
                  <Num label="Today's share" value={money(a.todayAllowance)} />
                  <Num label="Spent today" value={money(a.spentToday)} tone={over ? "text-destructive" : undefined} />
                  <Num label="Left this month" value={a.remaining < 0 ? `${money(-a.remaining)} overspent` : money(a.remaining)} tone={a.remaining < 0 ? "text-destructive" : undefined} />
                </dl>

                <p className="mt-auto flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    {a.recentCount} {a.recentCount === 1 ? "entry" : "entries"} in the last 30 days
                  </span>
                  <span className="tabular">of {money(a.limit)} this month</span>
                </p>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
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
