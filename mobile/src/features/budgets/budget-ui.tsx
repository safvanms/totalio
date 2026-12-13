import * as React from "react";
import { View } from "react-native";
import { AlertOctagon, AlertTriangle, CalendarClock, CheckCircle2, Info, Lightbulb, PiggyBank, TrendingUp, type LucideIcon } from "lucide-react-native";
import { Icon, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { useBudgets, useCategories, useExpensePoints } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { cn } from "~/lib/utils";
import { analyzeAll, monthOf, type BudgetAnalysis, type BudgetOverview, type BudgetStatus, type InsightTone, type MonthKey } from "@/lib/budget";
import { retentionCutoffKey, todayKey } from "@/lib/dates";

/* The website's budget-ui.tsx. Status: always an icon + a word, never colour alone. */
export const STATUS: Record<BudgetStatus, { label: string; icon: LucideIcon; text: string; chip: string; bar: string }> = {
  over: { label: "Overspent", icon: AlertOctagon, text: "text-destructive", chip: "bg-destructive/10", bar: "bg-destructive" },
  risk: { label: "At risk", icon: TrendingUp, text: "text-warning", chip: "bg-warning/15", bar: "bg-warning" },
  warning: { label: "Nearly used", icon: AlertTriangle, text: "text-warning", chip: "bg-warning/15", bar: "bg-warning" },
  ok: { label: "On track", icon: CheckCircle2, text: "text-success", chip: "bg-success/10", bar: "bg-success" },
  upcoming: { label: "Starts soon", icon: CalendarClock, text: "text-muted-foreground", chip: "bg-muted", bar: "bg-muted-foreground/40" },
};

export const TONE: Record<InsightTone, { icon: LucideIcon; text: string; bg: string; border: string }> = {
  critical: { icon: AlertOctagon, text: "text-destructive", bg: "bg-destructive/5", border: "border-destructive/25" },
  warning: { icon: AlertTriangle, text: "text-warning", bg: "bg-warning/5", border: "border-warning/30" },
  good: { icon: CheckCircle2, text: "text-success", bg: "bg-success/5", border: "border-success/25" },
  info: { icon: Info, text: "text-primary", bg: "bg-primary/5", border: "border-primary/20" },
};
export const TipIcon = Lightbulb;

export function StatusChip({ status, className }: { status: BudgetStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <View className={cn("flex-row items-center gap-1 self-start rounded-full px-2 py-0.5", s.chip, className)}>
      <Icon as={s.icon} size={12} className={s.text} />
      <Text className={cn("text-[11px] font-semibold", s.text)}>{s.label}</Text>
    </View>
  );
}

/** Usage bar: fill = share used (status colour); the thin mark is where even spending would be today. */
export function BudgetBar({ usedPct, pacePct, status, className, size = "md", label }: { usedPct: number; pacePct?: number | null; status: BudgetStatus; className?: string; size?: "sm" | "md" | "lg"; label: string }) {
  const fill = Number.isFinite(usedPct) ? Math.min(100, Math.max(0, usedPct)) : 100;
  const h = { sm: "h-1.5", md: "h-2.5", lg: "h-3.5" }[size];
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fill) }}
      className={cn("relative w-full justify-center rounded-full bg-muted", h, className)}
    >
      <View className={cn("h-full rounded-full", STATUS[status].bar)} style={{ width: `${fill}%` }} />
      {pacePct != null && pacePct > 0 && pacePct < 100 ? (
        <View className="absolute -bottom-1 -top-1 w-[3px] rounded-full border border-card bg-foreground/70" style={{ left: `${pacePct}%`, marginLeft: -1.5 }} />
      ) : null}
    </View>
  );
}

export const fmtPct = (n: number) => (Number.isFinite(n) ? `${Math.round(n)}%` : "—");

/** The one set of numbers that sums up a month: the overall budget when set (and running), else the category budgets added up. */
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
  const status: BudgetStatus = head ? head.status : remaining < 0 ? "over" : isCurrent && projected > limit ? "risk" : usedPct >= 90 ? "warning" : "ok";
  return { head, label: head ? "Overall budget" : "All budgets", isCurrent, limit, spent, remaining, usedPct, projected, safeDaily, daysLeft: head ? head.daysLeft : t.daysLeft, pacePct, status };
}

/** "₹800 left" / "₹300 overspent" with the right colour. */
export function LeftAmount({ remaining, className, suffix = true }: { remaining: number; className?: string; suffix?: boolean }) {
  const { money } = useFormat();
  const over = remaining < 0;
  return (
    <Text className={cn("font-semibold", over ? "text-destructive" : "text-foreground", className)}>
      {money(Math.abs(remaining))}
      {suffix ? <Text className={cn("font-normal", className, over ? "text-destructive" : "text-muted-foreground")}>{over ? " overspent" : " left"}</Text> : null}
    </Text>
  );
}

/** Category icon, or the piggy bank for the overall budget. */
export function BudgetIcon({ a, size = "sm" }: { a: Pick<BudgetAnalysis, "category">; size?: "xs" | "sm" | "lg" }) {
  if (a.category) return <CategoryIcon icon={a.category.icon} color={a.category.color} size={size} />;
  const box = { xs: "h-6 w-6 rounded-md", sm: "h-8 w-8 rounded-lg", lg: "h-12 w-12 rounded-xl" }[size];
  return (
    <View className={cn("items-center justify-center bg-primary/10", box)}>
      <Icon as={PiggyBank} size={size === "lg" ? 20 : size === "xs" ? 14 : 16} className="text-primary" />
    </View>
  );
}

/** Everything the Budgets page needs for one month, analysed on the phone (same code as the website). */
export function useBudgetOverview(month: MonthKey) {
  const today = todayKey();
  const earliest = retentionCutoffKey();
  const budgets = useBudgets();
  const categories = useCategories();
  const points = useExpensePoints({ from: earliest, to: today });
  const { money, date } = useFormat();
  const overview = React.useMemo(() => {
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
