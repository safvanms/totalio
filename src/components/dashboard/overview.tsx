"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, PiggyBank, Plus, Target, TrendingDown, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { Card, Skeleton } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { CountUp } from "@/components/shared/count-up";
import { useCash, useSavings } from "@/hooks/use-data";
import { useAddExpenses } from "@/hooks/use-add-expenses";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import type { Summary } from "@/lib/analytics";
import { todayKey } from "@/lib/dates";
import { savingsSummary } from "@/lib/savings";
import type { CashEntry } from "@/lib/types";
import type { CategorySlice } from "@/components/charts";
import { cn } from "@/lib/utils";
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

/** All money in Savings right now (Budgets › Savings). */
function useTotalSavings(): { total: number } {
  const { data: savings } = useSavings();
  const { data: cash } = useCash();
  return useMemo(
    () => ({ total: savings?.length ? savingsSummary(savings, (cash ?? []) as CashEntry[], todayKey()).total : 0 }),
    [savings, cash],
  );
}

/** Spending in the period, at a glance: the total next to savings, the highest and lowest category, and three plain figures. */
export function SpendingOverview({
  summary,
  rangeLabel,
  loading,
  slices,
  className,
}: {
  summary: Summary;
  rangeLabel: string;
  loading?: boolean;
  slices: (CategorySlice & { count?: number })[];
  className?: string;
}) {
  const { money } = useFormat();
  const t = useTerms();
  const savings = useTotalSavings();
  const total = summary.totalExpenses;
  const spent = [...slices].filter((s) => s.total > 0).sort((a, b) => b.total - a.total);
  const highest = spent[0];
  const lowest = spent.length > 1 ? spent[spent.length - 1] : undefined;
  // Most entries wins; a tie goes to the bigger spend.
  const frequent = [...spent].sort((a, b) => (b.count ?? 0) - (a.count ?? 0) || b.total - a.total)[0];
  const pct = (n: number) => (total > 0 ? Math.max(1, Math.round((n / total) * 100)) : 0);

  const figures = [
    { label: "Frequent expense", value: frequent && (frequent.count ?? 0) > 0 ? frequent.name : "—" },
    { label: "Daily average", value: money(Math.round(summary.averageDaily)) },
    { label: "Entries", value: String(summary.entryCount) },
  ];

  return (
    <Card className={cn("flex h-full min-w-0 flex-col gap-3 p-4 animate-fade-in xs:p-5 sm:rounded-3xl lg:justify-between lg:gap-4 lg:p-6", className)} style={{ animationDelay: "80ms" }}>
      {loading ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-[88px] rounded-2xl" />
            <Skeleton className="h-[88px] rounded-2xl" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-[92px] rounded-2xl" />
            <Skeleton className="h-[92px] rounded-2xl" />
          </div>
          <Skeleton className="h-14 w-full rounded-2xl" />
        </>
      ) : (
        <>
          {/* What went out, and what was kept: side by side */}
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 py-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium text-muted-foreground">Total expense</p>
                <Link
                  href="/expenses/history"
                  aria-label="Expense history"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/70 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              <div className="tabular mt-1 truncate text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
                <CountUp value={total} format={(n) => money(n)} />
              </div>
              <p className="truncate text-[11px] text-muted-foreground">{rangeLabel}</p>
            </div>
            <Link
              href="/budgets#savings"
              className="min-w-0 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-3 text-white lg:p-4 shadow-[0_8px_20px_-8px_rgb(16_185_129/0.6)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <p className="flex items-center gap-1.5 text-sm font-medium text-white/90">
                <PiggyBank className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">Total savings</span>
              </p>
              <div className="tabular mt-1 truncate text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
                <CountUp value={savings.total} format={(n) => money(n)} />
              </div>
              <p className="truncate text-[11px] text-white/80">{savings.total > 0 ? "Kept aside so far" : "Start saving in Budgets"}</p>
            </Link>
          </div>

          {/* Highest and lowest category */}
          {highest ? (
            <div className={cn("grid gap-3", lowest && "grid-cols-2")}>
              <CategoryTile kind="high" slice={highest} percent={pct(highest.total)} money={money} />
              {lowest && <CategoryTile kind="low" slice={lowest} percent={pct(lowest.total)} money={money} />}
            </div>
          ) : (
            <p className="rounded-2xl bg-muted/50 py-4 text-center text-xs text-muted-foreground">Nothing spent yet. Your {t.categories} show here once you spend.</p>
          )}

          <dl className="grid grid-cols-3 divide-x divide-border rounded-2xl bg-muted/50">
            {figures.map((f) => (
              <div key={f.label} className="min-w-0 px-2 py-2.5 text-center">
                <dt className="truncate text-[11px] text-muted-foreground">{f.label}</dt>
                <dd className="tabular mt-0.5 truncate text-sm font-semibold">{f.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Card>
  );
}

/** "Highest expense" / "Lowest expense": the category's icon and name, what was spent and its share. */
function CategoryTile({ kind, slice, percent, money }: { kind: "high" | "low"; slice: CategorySlice; percent: number; money: (n: number) => string }) {
  const high = kind === "high";
  return (
    <Link
      href={`/categories/${slice.id}`}
      className={cn(
        "min-w-0 rounded-2xl border p-3 transition-colors lg:p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        high ? "border-rose-500/15 bg-rose-500/[0.06] hover:bg-rose-500/10" : "border-sky-500/15 bg-sky-500/[0.06] hover:bg-sky-500/10",
      )}
    >
      <p className={cn("flex items-center gap-1 text-[11px] font-semibold", high ? "text-rose-600 dark:text-rose-400" : "text-sky-600 dark:text-sky-400")}>
        {high ? <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <TrendingDown className="h-3.5 w-3.5 shrink-0" aria-hidden />}
        <span className="truncate">{high ? "Highest expense" : "Lowest expense"}</span>
      </p>
      <div className="mt-2 flex min-w-0 items-center gap-2.5">
        <CategoryIcon icon={slice.icon ?? "tag"} color={slice.color} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">{slice.name}</p>
          <p className="tabular truncate text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{money(slice.total)}</span> · {percent}%
          </p>
        </div>
      </div>
    </Link>
  );
}
