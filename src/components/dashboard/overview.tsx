"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, CalendarDays, Crown, Hash, Layers, Plus, Receipt, Sigma, Target, Wallet, type LucideIcon } from "lucide-react";
import { Card, Skeleton } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { CountUp } from "@/components/shared/count-up";
import { useAddExpenses } from "@/hooks/use-add-expenses";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import type { Summary } from "@/lib/analytics";
import type { CategorySlice } from "@/components/charts";
import type { ExpensePoint } from "@/lib/types";
import { cn, pluralize } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";

/* The top of the dashboard: quick actions and one calm spending summary (the app has the same in features/dashboard/overview.tsx). */

type Action = { label: string; icon: LucideIcon; tone: string; onClick?: () => void; href?: string };

/** Four round shortcuts under the balance: the things people open the app to do. */
export function QuickActions({ className }: { className?: string }) {
  const addExpenses = useAddExpenses();
  const { openCash } = useDialogs();
  const t = useTerms();
  const actions: Action[] = [
    { label: "Add expense", icon: Plus, tone: "bg-primary text-primary-foreground shadow-glow", onClick: () => addExpenses() },
    { label: "Add money", icon: Wallet, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400", onClick: () => openCash() },
    t.business
      ? { label: "Credit Book", icon: BookOpen, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400", href: "/credit-book" }
      : { label: "Budgets", icon: Target, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400", href: "/budgets" },
    { label: "Reports", icon: BarChart3, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400", href: "/reports" },
  ];
  return (
    <nav aria-label="Quick actions" className={cn("grid grid-cols-4 gap-2 sm:gap-3", className)}>
      {actions.map((a, i) => {
        const inner = (
          <>
            <span className={cn("flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition-transform duration-200 group-hover:scale-105 group-active:scale-95 sm:h-12 sm:w-12", a.tone)}>
              <a.icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="w-full truncate text-center text-[11px] font-medium leading-tight text-foreground/80 sm:text-xs">{a.label}</span>
          </>
        );
        const cls =
          "group flex min-w-0 flex-col items-center gap-1.5 rounded-[1.25rem] border bg-card px-1 py-3 shadow-[0_2px_6px_-1px_rgb(15_23_42/0.08),0_10px_24px_-10px_rgb(15_23_42/0.22)] transition-all duration-200 animate-fade-in hover:-translate-y-0.5 hover:shadow-elevated-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
        const style = { animationDelay: `${60 + i * 40}ms` };
        return a.href ? (
          <Link key={a.label} href={a.href} className={cls} style={style}>
            {inner}
          </Link>
        ) : (
          <button key={a.label} type="button" onClick={a.onClick} className={cls} style={style}>
            {inner}
          </button>
        );
      })}
    </nav>
  );
}

/** Spending in the period: the total, where it went (highest first), and the figures behind it. */
export function SpendingOverview({
  summary,
  rangeLabel,
  loading,
  slices,
  points,
  className,
}: {
  summary: Summary;
  rangeLabel: string;
  loading?: boolean;
  slices: CategorySlice[];
  points: ExpensePoint[];
  className?: string;
}) {
  const { money } = useFormat();
  const t = useTerms();
  const top = [...slices].filter((s) => s.total > 0).sort((a, b) => b.total - a.total).slice(0, 3);
  const used = slices.filter((s) => s.total > 0).length;
  const biggest = points.reduce<ExpensePoint | null>((m, p) => (!m || p.amount > m.amount ? p : m), null);
  const share = (n: number) => (summary.totalExpenses > 0 ? Math.round((n / summary.totalExpenses) * 100) : 0);

  const figures: { label: string; icon: LucideIcon; value: React.ReactNode; sub?: string }[] = [
    { label: "This month", icon: CalendarDays, value: <CountUp value={summary.currentMonthTotal} format={(n) => money(n)} /> },
    { label: "Per day", icon: Sigma, value: <CountUp value={summary.averageDaily} format={(n) => money(n)} />, sub: summary.days ? `over ${pluralize(summary.days, "day")}` : undefined },
    { label: "Biggest expense", icon: Receipt, value: biggest ? money(biggest.amount) : "—", sub: biggest?.particular },
    { label: "Per entry", icon: Hash, value: <CountUp value={summary.averageExpense} format={(n) => money(n)} />, sub: pluralize(summary.entryCount, "entry", "entries") },
    { label: t.Categories, icon: Layers, value: `${used} of ${summary.normalCategories}`, sub: "had spending" },
  ];

  return (
    <Card className={cn("flex min-w-0 flex-col p-4 animate-fade-in xs:p-5 sm:rounded-3xl sm:p-6", className)} style={{ animationDelay: "80ms" }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted-foreground sm:text-sm">Total spent</p>
          <p className="truncate text-xs text-muted-foreground/80">{rangeLabel}</p>
        </div>
        <Link
          href="/expenses/history"
          className="flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          History <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </div>

      {loading ? (
        <>
          <Skeleton className="mt-3 h-9 w-40" />
          <Skeleton className="mt-2 h-3 w-1/2" />
          <Skeleton className="mt-4 h-24 w-full rounded-2xl" />
          <Skeleton className="mt-4 h-28 w-full rounded-2xl" />
        </>
      ) : (
        <>
          <div className="mt-2 truncate text-[28px] font-bold leading-tight tracking-tight sm:text-[32px]">
            <CountUp value={summary.totalExpenses} format={(n) => money(n)} />
          </div>
          <p className="text-xs text-muted-foreground">
            {summary.entryCount ? `${pluralize(summary.entryCount, "entry", "entries")} · about ${money(summary.averageExpense)} each` : "No entries in this period"}
          </p>

          {/* Where it went: the highest-spending categories, biggest first */}
          <div className="mt-4 rounded-2xl bg-muted/50 p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Where it went</p>
            {top.length ? (
              <ul className="space-y-2.5">
                {top.map((s, i) => (
                  <li key={s.id}>
                    <Link href={`/categories/${s.id}`} className="flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <CategoryIcon icon={s.icon ?? "tag"} color={s.color} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-sm font-semibold">{s.name}</span>
                            {i === 0 && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                <Crown className="h-2.5 w-2.5" aria-hidden /> Highest
                              </span>
                            )}
                          </span>
                          <span className="tabular shrink-0 text-sm font-semibold">{money(s.total)}</span>
                        </span>
                        <span className="mt-1 flex items-center gap-2">
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-background">
                            <span className="block h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${share(s.total)}%`, backgroundColor: s.color }} />
                          </span>
                          <span className="w-9 shrink-0 text-right text-[11px] text-muted-foreground">{share(s.total)}%</span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2 text-center text-xs text-muted-foreground">Your {t.categories} show here once you spend.</p>
            )}
          </div>

          {/* The figures behind the total */}
          <dl className="mt-3 grid grid-cols-2 gap-2">
            {figures.map((f, i) => (
              <div key={f.label} className={cn("min-w-0 rounded-2xl border bg-card px-3 py-2.5 shadow-sm", i === figures.length - 1 && figures.length % 2 === 1 && "col-span-2")}>
                <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground sm:text-xs">
                  <f.icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> <span className="truncate">{f.label}</span>
                </dt>
                <dd className="tabular mt-1 truncate text-sm font-semibold sm:text-base">{f.value}</dd>
                {f.sub && <dd className="truncate text-[11px] text-muted-foreground" title={f.sub}>{f.sub}</dd>}
              </div>
            ))}
          </dl>
        </>
      )}
    </Card>
  );
}
