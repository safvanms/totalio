"use client";

import { useMemo } from "react";
import { AlertOctagon, AlertTriangle, CalendarClock, CheckCircle2, Info, Lightbulb, TrendingUp, type LucideIcon } from "lucide-react";
import { useBudgets, useCategories, useExpensePoints } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { analyzeAll, monthOf, type BudgetOverview, type BudgetStatus, type InsightTone, type MonthKey } from "@/lib/budget";
import { retentionCutoffKey, todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

/* Status: always an icon + a word, never colour alone. */
export const STATUS: Record<BudgetStatus, { label: string; icon: LucideIcon; text: string; chip: string; bar: string }> = {
  over: { label: "Overspent", icon: AlertOctagon, text: "text-destructive", chip: "bg-destructive/10 text-destructive", bar: "bg-destructive" },
  risk: { label: "At risk", icon: TrendingUp, text: "text-warning", chip: "bg-warning/15 text-warning", bar: "bg-warning" },
  warning: { label: "Nearly used", icon: AlertTriangle, text: "text-warning", chip: "bg-warning/15 text-warning", bar: "bg-warning" },
  ok: { label: "On track", icon: CheckCircle2, text: "text-success", chip: "bg-success/10 text-success", bar: "bg-success" },
  upcoming: { label: "Starts soon", icon: CalendarClock, text: "text-muted-foreground", chip: "bg-muted text-muted-foreground", bar: "bg-muted-foreground/40" },
};

export const TONE: Record<InsightTone, { icon: LucideIcon; text: string; bg: string; border: string }> = {
  critical: { icon: AlertOctagon, text: "text-destructive", bg: "bg-destructive/[0.06]", border: "border-destructive/25" },
  warning: { icon: AlertTriangle, text: "text-warning", bg: "bg-warning/[0.07]", border: "border-warning/30" },
  good: { icon: CheckCircle2, text: "text-success", bg: "bg-success/[0.06]", border: "border-success/25" },
  info: { icon: Info, text: "text-primary", bg: "bg-primary/[0.05]", border: "border-primary/20" },
};
export const TipIcon = Lightbulb;

export function StatusChip({ status, className }: { status: BudgetStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", s.chip, className)}>
      <s.icon className="h-3 w-3" aria-hidden /> {s.label}
    </span>
  );
}

/**
 * Usage bar. The fill is the share used (status colour); the thin mark is where
 * even spending would be today, so "ahead of pace" is visible at a glance.
 */
export function BudgetBar({
  usedPct,
  pacePct,
  status,
  className,
  size = "md",
  label,
}: {
  usedPct: number;
  /** Even-pace position (current month only) */
  pacePct?: number | null;
  status: BudgetStatus;
  className?: string;
  size?: "sm" | "md" | "lg";
  label: string;
}) {
  const fill = Number.isFinite(usedPct) ? Math.min(100, Math.max(0, usedPct)) : 100;
  const h = { sm: "h-1.5", md: "h-2.5", lg: "h-3.5" }[size];
  return (
    <div
      className={cn("relative w-full rounded-full bg-muted", h, className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fill)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", STATUS[status].bar)} style={{ width: `${fill}%` }} />
      {pacePct != null && pacePct > 0 && pacePct < 100 && (
        <span
          className="absolute -top-1 -bottom-1 w-[2px] -translate-x-1/2 rounded-full bg-foreground/70 ring-2 ring-card"
          style={{ left: `${pacePct}%` }}
          title="Even pace for today"
          aria-hidden
        />
      )}
    </div>
  );
}

export const fmtPct = (n: number) => (Number.isFinite(n) ? `${Math.round(n)}%` : "—");

/**
 * The one set of numbers that sums up a month: the overall budget when one is
 * set (and running), otherwise the category budgets added up.
 */
export function budgetHeadline(o: BudgetOverview) {
  const head = o.overall && o.overall.status !== "upcoming" ? o.overall : null;
  const t = o.totals;
  const running = o.items.filter((a) => a.status !== "upcoming");
  const isCurrent = (head ?? running[0] ?? o.overall ?? o.items[0])?.isCurrent ?? false;
  const limit = head ? head.limit : t.limit;
  const spent = head ? head.spent : t.spent;
  const remaining = head ? head.remaining : t.remaining;
  const usedPct = head ? head.usedPct : t.usedPct;
  const projected = head ? head.projected : t.projected;
  const safeDaily = head ? head.safeDaily : t.safeDaily;
  const expected = head ? head.expected : running.reduce((s, a) => s + a.expected, 0);
  const pacePct = isCurrent && limit > 0 ? (expected / limit) * 100 : null;
  const status: BudgetStatus = head
    ? head.status
    : remaining < 0
      ? "over"
      : isCurrent && projected > limit
        ? "risk"
        : usedPct >= 90
          ? "warning"
          : "ok";
  return { head, label: head ? "Overall budget" : "All budgets", isCurrent, limit, spent, remaining, usedPct, projected, safeDaily, daysLeft: head ? head.daysLeft : t.daysLeft, pacePct, status };
}

/** "₹800 left" / "₹300 over" with the right colour. */
export function LeftAmount({ remaining, className, suffix = true }: { remaining: number; className?: string; suffix?: boolean }) {
  const { money } = useFormat();
  const over = remaining < 0;
  return (
    <span className={cn("tabular font-semibold", over ? "text-destructive" : "text-foreground", className)}>
      {money(Math.abs(remaining))}
      {suffix && <span className={cn("font-normal", over ? "text-destructive" : "text-muted-foreground")}>{over ? " overspent" : " left"}</span>}
    </span>
  );
}

/** Even-pace marker key, shown under bars that carry the marker. */
export function PaceKey({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[11px] text-muted-foreground", className)}>
      <span className="h-3 w-[2px] rounded-full bg-foreground/70" aria-hidden /> where even spending would be today
    </span>
  );
}

/** Everything the Budgets page needs for one month, analysed in the browser. */
export function useBudgetOverview(month: MonthKey) {
  const today = todayKey();
  const earliest = retentionCutoffKey();
  const budgets = useBudgets();
  const categories = useCategories();
  const points = useExpensePoints({ from: earliest, to: today });
  const { money, date } = useFormat();
  const overview = useMemo(() => {
    if (!budgets.data || !categories.data || !points.data) return null;
    return analyzeAll(budgets.data, categories.data, points.data, { month, today, earliest, money: (n) => money(n), date });
  }, [budgets.data, categories.data, points.data, month, today, earliest, money, date]);
  return {
    overview,
    budgets: budgets.data ?? [],
    categories: categories.data ?? [],
    points: points.data ?? [],
    loading: budgets.isPending || categories.isPending || points.isPending,
    error: budgets.error ?? categories.error ?? points.error,
    refetch: () => void Promise.all([budgets.refetch(), categories.refetch(), points.refetch()]),
    today,
    earliest,
    currentMonth: monthOf(today),
  };
}
