"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, Plus, Target, Wallet, type LucideIcon } from "lucide-react";
import { Card, Skeleton } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { CountUp } from "@/components/shared/count-up";
import { useAddExpenses } from "@/hooks/use-add-expenses";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import type { Summary } from "@/lib/analytics";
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
            <span className={cn("flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-105 group-active:scale-95 sm:h-12 sm:w-12", a.tone)}>
              <a.icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="w-full truncate text-center text-[11px] font-medium leading-tight text-foreground/80 sm:text-xs">{a.label}</span>
          </>
        );
        const cls =
          "group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border bg-card px-1 py-3 shadow-sm transition-all duration-200 animate-fade-in hover:-translate-y-0.5 hover:shadow-elevated-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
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

/** Everything the six small cards used to say, in one card: total, the biggest category, and three small figures. */
export function SpendingOverview({ summary, rangeLabel, loading, className }: { summary: Summary; rangeLabel: string; loading?: boolean; className?: string }) {
  const { money } = useFormat();
  const t = useTerms();
  const top = summary.highest;
  const topShare = top && summary.totalExpenses > 0 ? Math.round((top.total / summary.totalExpenses) * 100) : 0;
  const figures = [
    { label: "This month", value: <CountUp value={summary.currentMonthTotal} format={(n) => money(n)} /> },
    { label: "Per day", value: <CountUp value={summary.averageDaily} format={(n) => money(n)} /> },
    { label: t.Categories, value: <CountUp value={summary.totalCategories} />, title: `${summary.normalCategories} ${t.business ? "ledgers" : "normal"} · ${summary.calculatedCategories} ${t.business ? "groups" : "grouped"}` },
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
          <Skeleton className="mt-4 h-14 w-full rounded-xl" />
          <Skeleton className="mt-4 h-10 w-full" />
        </>
      ) : (
        <>
          <div className="mt-2 truncate text-[28px] font-bold leading-tight tracking-tight sm:text-[32px]">
            <CountUp value={summary.totalExpenses} format={(n) => money(n)} />
          </div>
          <p className="text-xs text-muted-foreground">
            {summary.entryCount ? `${pluralize(summary.entryCount, "entry", "entries")} · about ${money(summary.averageExpense)} each` : "No entries in this period"}
          </p>

          {/* The biggest category and its share of the total */}
          {top ? (
            <Link
              href={`/categories/${top.category.id}`}
              className="mt-4 flex items-center gap-3 rounded-2xl bg-muted/50 p-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CategoryIcon icon={top.category.icon} color={top.category.color} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{top.category.name}</span>
                  <span className="tabular shrink-0 text-sm font-semibold">{money(top.total)}</span>
                </span>
                <span className="mt-1.5 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-background">
                    <span className="block h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${topShare}%`, backgroundColor: top.category.color }} />
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">Top · {topShare}%</span>
                </span>
              </span>
            </Link>
          ) : (
            <p className="mt-4 rounded-2xl bg-muted/50 p-3 text-center text-xs text-muted-foreground">Your top {t.category} shows here once you spend.</p>
          )}

          {/* Three small figures, side by side */}
          <dl className="mt-auto grid grid-cols-3 divide-x pt-4">
            {figures.map((f) => (
              <div key={f.label} className="min-w-0 px-2 first:pl-0 last:pr-0" title={f.title}>
                <dt className="truncate text-[11px] text-muted-foreground sm:text-xs">{f.label}</dt>
                <dd className="tabular mt-0.5 truncate text-sm font-semibold sm:text-base">{f.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Card>
  );
}
