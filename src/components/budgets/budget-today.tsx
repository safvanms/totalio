"use client";

import { useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, ChevronRight, Lightbulb, AlertOctagon, MinusCircle } from "lucide-react";
import { useFormat } from "@/hooks/use-settings";
import type { BudgetAnalysis, BudgetOverview } from "@/lib/budget";
import { cn } from "@/lib/utils";
import { fmtPct } from "./budget-ui";
import { BudgetIconTile, budgetHue, DotBar, Ring } from "./budget-visuals";

/** Running category budgets for the current month, most used first. */
export function todayItems(o: BudgetOverview) {
  return o.items
    .filter((a) => a.isCurrent && a.status !== "upcoming" && a.daysLeft > 0)
    .sort((x, y) => y.recentCount - x.recentCount || y.limit - x.limit || x.name.localeCompare(y.name));
}

const OPEN_KEY = "totalio.budgets.today-open";

/** Budgets page: every category budget's room for today, with the month's context. Folds away from its banner. */
export function TodayCard({ overview, className, highlight }: { overview: BudgetOverview; className?: string; highlight?: boolean }) {
  const { money } = useFormat();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(OPEN_KEY) === "0") setOpen(false);
    } catch {}
  }, []);
  useEffect(() => {
    if (highlight) setOpen(true);
  }, [highlight]);
  const toggle = () =>
    setOpen((o) => {
      try {
        window.localStorage.setItem(OPEN_KEY, o ? "0" : "1");
      } catch {}
      return !o;
    });

  const items = todayItems(overview);
  if (!items.length) return null;
  const overall = overview.overall && overview.overall.isCurrent && overview.overall.status !== "upcoming" && overview.overall.daysLeft > 0 ? overview.overall : null;
  const daysLeft = items[0].daysLeft;

  return (
    <section id="today" aria-label="What you can spend today" className={cn("min-w-0 scroll-mt-24 rounded-2xl transition-shadow", highlight && "ring-2 ring-primary/40 ring-offset-4 ring-offset-background", className)}>
      {/* Banner: tap to fold the cards away */}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="today-cards"
        className="flex w-full items-center gap-3 rounded-2xl border border-primary/10 bg-gradient-to-r from-primary/[0.10] via-primary/[0.07] to-primary/[0.04] px-4 py-3.5 text-left transition-colors hover:from-primary/[0.13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-4 sm:px-5"
      >
        <Lightbulb className="h-7 w-7 shrink-0 text-primary" strokeWidth={1.8} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold leading-tight sm:text-lg">What you can spend today</span>
          <span className="mt-0.5 block text-xs text-muted-foreground sm:text-sm">
            What&apos;s left in each budget, shared evenly over the {daysLeft} {daysLeft === 1 ? "day" : "days"} left this month.
            {overall && (
              <>
                {" "}Overall today:{" "}
                <span className={cn("tabular font-semibold", overall.leftToday < 0 ? "text-destructive" : "text-foreground")}>
                  {overall.leftToday < 0 ? `${money(-overall.leftToday)} overspent` : `${money(overall.leftToday)} left`}
                </span>
              </>
            )}
          </span>
        </span>
        <ChevronRight className={cn("h-5 w-5 shrink-0 text-primary transition-transform duration-200", open && "rotate-90")} aria-hidden />
        <span className="sr-only">{open ? "Hide" : "Show"} today&apos;s budgets</span>
      </button>

      {open && (
        <ul id="today-cards" className="mt-3 grid grid-cols-1 gap-3 sm:mt-4 sm:gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {items.map((a) => (
            <TodayItem key={a.budget.id} a={a} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TodayItem({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  const h = budgetHue(a);
  const over = a.leftToday < 0;
  const none = !over && a.todayAllowance <= 0;
  const used = a.todayAllowance > 0 ? (a.spentToday / a.todayAllowance) * 100 : a.spentToday > 0 ? Infinity : 0;
  const color = over ? "hsl(var(--destructive))" : h.c;
  const chip = over
    ? { icon: AlertOctagon, label: "Overspent", cls: "bg-destructive/10 text-destructive" }
    : none
      ? { icon: MinusCircle, label: "Nothing left", cls: "bg-muted text-muted-foreground" }
      : { icon: CheckCircle2, label: "Can spend", cls: "bg-success/10 text-success" };

  return (
    <li className="min-w-0">
      <article className={cn("flex h-full min-w-0 flex-col gap-4 rounded-3xl border bg-card p-4 shadow-sm sm:p-5", over && "border-destructive/30")}>
        {/* Icon, name, status | ring */}
        <div className="flex items-start gap-3 sm:gap-4">
          <BudgetIconTile a={a} className="h-14 w-14 sm:h-16 sm:w-16" iconClassName="h-7 w-7 sm:h-8 sm:w-8" />
          <div className="min-w-0 flex-1 pt-0.5">
            <h3 className="truncate text-lg font-semibold leading-tight sm:text-xl" title={a.name}>
              {a.name}
            </h3>
            <span className={cn("mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold sm:text-sm", chip.cls)}>
              <chip.icon className="h-4 w-4" aria-hidden /> {chip.label}
            </span>
          </div>
          <Ring pct={used} color={color} track={over ? "hsl(var(--destructive) / 0.14)" : h.a(0.16)} stroke={8} className="h-20 w-20 sm:h-24 sm:w-24" label={`${fmtPct(used)} of today's share spent`}>
            <span className={cn("tabular text-lg font-bold sm:text-xl", over && "text-destructive")}>{fmtPct(used)}</span>
          </Ring>
        </div>

        {/* Left today */}
        <p className="-mt-1 min-w-0 truncate">
          <span className={cn("tabular text-3xl font-bold tracking-tight sm:text-4xl", over && "text-destructive")}>{money(Math.abs(a.leftToday))}</span>
          <span className="text-base text-muted-foreground sm:text-lg">{over ? " overspent today" : " left today"}</span>
        </p>

        <DotBar pct={used} color={color} track="hsl(var(--muted))" label={`${a.name}: share of today's amount spent`} />

        {/* Today's share | spent today | left this month */}
        <dl className="grid grid-cols-3 divide-x text-center">
          <Num label="Today's share" value={money(a.todayAllowance)} />
          <Num label="Spent today" value={money(a.spentToday)} tone={over ? "text-destructive" : undefined} />
          <Num label="Left this month" value={a.remaining < 0 ? `−${money(-a.remaining)}` : money(a.remaining)} tone={a.remaining < 0 ? "text-destructive" : undefined} />
        </dl>

        {/* How often it's used | the month's budget */}
        <div className="mt-auto flex items-center rounded-xl px-3 py-2.5 text-xs sm:text-sm" style={{ backgroundColor: h.a(0.1) }}>
          <span className="flex min-w-0 flex-1 items-center justify-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" style={{ color: h.c }} aria-hidden />
            <span className="truncate">
              {a.recentCount} {a.recentCount === 1 ? "entry" : "entries"} in the last 30 days
            </span>
          </span>
          <span aria-hidden className="mx-2 h-5 w-px shrink-0" style={{ backgroundColor: h.a(0.3) }} />
          <span className="tabular min-w-0 flex-1 truncate text-center">of {money(a.limit)} this month</span>
        </div>
      </article>
    </li>
  );
}

function Num({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0 px-1.5">
      <dt className="truncate text-xs text-muted-foreground sm:text-sm">{label}</dt>
      <dd className={cn("tabular mt-0.5 truncate text-base font-bold sm:text-lg", tone)} title={value}>
        {value}
      </dd>
    </div>
  );
}
