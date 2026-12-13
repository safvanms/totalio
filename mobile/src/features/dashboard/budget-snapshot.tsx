import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { ChevronRight, PiggyBank, Plus } from "lucide-react-native";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Icon, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { useBudgets, useCategories, useExpensePoints } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { cn } from "~/lib/utils";
import { analyzeAll, monthOf, type BudgetAnalysis, type BudgetStatus, type MonthKey } from "@/lib/budget";
import { retentionCutoffKey, todayKey } from "@/lib/dates";
import type { DateRange } from "@/lib/types";

/* The website's BudgetSnapshot (src/components/budgets/budget-snapshot.tsx) with the bits of budget-ui it needs. */

const STATUS: Record<BudgetStatus, { text: string; bar: string }> = {
  over: { text: "text-destructive", bar: "bg-destructive" },
  risk: { text: "text-warning", bar: "bg-warning" },
  warning: { text: "text-warning", bar: "bg-warning" },
  ok: { text: "text-success", bar: "bg-success" },
  upcoming: { text: "text-muted-foreground", bar: "bg-muted-foreground/40" },
};

const fmtPct = (n: number) => (Number.isFinite(n) ? `${Math.round(n)}%` : "—");

function useBudgetOverview(month: MonthKey) {
  const today = todayKey();
  const earliest = retentionCutoffKey();
  const budgets = useBudgets();
  const categories = useCategories();
  const points = useExpensePoints({ from: earliest, to: today });
  const { money, date } = useFormat();
  return React.useMemo(() => {
    if (!budgets.data || !categories.data || !points.data) return null;
    return analyzeAll(budgets.data, categories.data, points.data, { month, today, earliest, money: (n) => money(n), date });
  }, [budgets.data, categories.data, points.data, month, today, earliest, money, date]);
}

function BudgetBar({ usedPct, status, label }: { usedPct: number; status: BudgetStatus; label: string }) {
  const fill = Number.isFinite(usedPct) ? Math.min(100, Math.max(0, usedPct)) : 100;
  return (
    <View className="h-1.5 w-full overflow-hidden rounded-full bg-muted" accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(fill) }}>
      <View className={cn("h-full rounded-full", STATUS[status].bar)} style={{ width: `${fill}%` }} />
    </View>
  );
}

/**
 * Dashboard: each budget as a progress bar with its numbers. Hidden until a
 * budget exists. Filtered to today it shows today's budget: what's left of the
 * month divided by the days left.
 */
export function BudgetSnapshot({ className, range }: { className?: string; range?: DateRange }) {
  const today = todayKey();
  const overview = useBudgetOverview(monthOf(today));
  const { money } = useFormat();
  if (!overview) return null;
  const isToday = !!range && range.from === today && range.to === today;
  const list = [...(overview.overall ? [overview.overall] : []), ...overview.items].filter((a) => a.status !== "upcoming" && (!isToday || a.daysLeft > 0));
  if (!overview.items.length && !overview.overall) return <NoBudgets className={className} />;
  if (!list.length) return null;

  const t = overview.totals;
  const cats = overview.items.filter((a) => a.status !== "upcoming" && a.daysLeft > 0);
  const todayBudget = cats.reduce((s, a) => s + a.todayAllowance, 0);
  const todaySpent = cats.reduce((s, a) => s + a.spentToday, 0);
  const rows: BudgetAnalysis[][] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));

  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <Icon as={PiggyBank} size={16} className="text-primary" />
            <CardTitle>{isToday ? "Budget today" : "Budgets this month"}</CardTitle>
          </View>
          {overview.items.length > 0 && (
            <View className="mt-1">
              <CardDescription>{isToday ? `${money(todaySpent)} spent of ${money(todayBudget)} for today` : `${money(t.spent)} spent of ${money(t.limit)}`}</CardDescription>
              {isToday ? <Text className="text-[11px] text-muted-foreground">Each budget's balance divided by the days left this month</Text> : null}
            </View>
          )}
        </View>
        <Pressable onPress={() => router.push("/budgets")} hitSlop={8} className="flex-row items-center gap-1" accessibilityRole="link">
          <Text className="text-sm font-medium text-primary">Open</Text>
          <Icon as={ChevronRight} size={16} className="text-primary" />
        </Pressable>
      </CardHeader>
      <CardContent className="gap-2.5">
        {rows.map((r, i) => (
          <View key={i} className="flex-row gap-2.5">
            {r.map((a) => (
              <BudgetTile key={a.budget.id} a={a} today={isToday} />
            ))}
          </View>
        ))}
      </CardContent>
    </Card>
  );
}

/** One budget as a small bordered card: amount of limit, a bar, and what's left. */
function BudgetTile({ a, today }: { a: BudgetAnalysis; today: boolean }) {
  const { money } = useFormat();
  const spent = today ? a.spentToday : a.spent;
  const limit = today ? a.todayAllowance : a.limit;
  const left = today ? a.leftToday : a.remaining;
  const usedPct = today ? (limit > 0 ? (spent / limit) * 100 : spent > 0 ? Infinity : 0) : a.usedPct;
  const status: BudgetStatus = today ? (left < 0 ? "over" : usedPct >= 80 ? "warning" : "ok") : a.status;
  const over = left < 0;
  const balance = a.limit - (a.spent - a.spentToday); // what was left this morning

  return (
    <View className={cn("min-w-0 flex-1 gap-2 rounded-xl border border-border bg-card p-3", over && "border-destructive/30 bg-destructive/5")}>
      <View className="min-w-0 flex-row items-center gap-2">
        {a.category ? (
          <CategoryIcon icon={a.category.icon} color={a.category.color} size="sm" />
        ) : (
          <View className="h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <Icon as={PiggyBank} size={16} className="text-primary" />
          </View>
        )}
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-sm font-semibold leading-tight">
            {a.name}
          </Text>
          <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
            {today ? "Today's budget" : "Monthly budget"}
          </Text>
        </View>
      </View>

      <View className="flex-row items-baseline justify-between gap-1.5">
        <Text numberOfLines={1} className="min-w-0 flex-1">
          <Text className="text-base font-semibold tabular-nums">{money(spent)}</Text>
          <Text className="text-xs text-muted-foreground tabular-nums"> / {money(limit)}</Text>
        </Text>
        <Text className={cn("text-[11px] font-semibold tabular-nums", STATUS[status].text)}>{fmtPct(usedPct)}</Text>
      </View>

      <BudgetBar usedPct={usedPct} status={status} label={`${a.name}: share of ${today ? "today's " : ""}budget used`} />

      <Text numberOfLines={1} className={cn("text-xs font-semibold", over ? "text-destructive" : "text-success")}>
        <Text className={cn("text-xs font-semibold tabular-nums", over ? "text-destructive" : "text-success")}>{money(Math.abs(left))}</Text>
        <Text className={cn("text-xs font-normal", over ? "text-destructive" : "text-success")}>{over ? " overspent" : today ? " left today" : " remaining"}</Text>
      </Text>

      {today ? (
        balance > 0 ? (
          <Text className="text-[10.5px] leading-snug text-muted-foreground">
            {money(balance)} ÷ {a.daysLeft} {a.daysLeft === 1 ? "day" : "days"} left
          </Text>
        ) : (
          <Text className="text-[10.5px] leading-snug text-destructive">Month overspent by {money(-balance)}</Text>
        )
      ) : null}
    </View>
  );
}

/** No budgets yet: invite the user to set one up. */
function NoBudgets({ className }: { className?: string }) {
  return (
    <Card className={cn("relative min-w-0 overflow-hidden", className)}>
      <View pointerEvents="none" className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/5" />
      <View pointerEvents="none" className="absolute -bottom-12 right-16 h-28 w-28 rounded-full bg-amber-400/10" />
      <View className="gap-4 p-5">
        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
          <Icon as={PiggyBank} size={24} className="text-primary" />
        </View>
        <View className="min-w-0">
          <Text className="text-base font-semibold">Set a budget and we'll help manage your money</Text>
          <Text className="mt-1 text-sm text-muted-foreground">
            Pick a monthly limit for the things you spend on most. We'll show how much you can spend each day, warn you before you overspend, and track every month for you.
          </Text>
        </View>
        <Button icon={Plus} onPress={() => router.push("/budgets")} className="self-start">
          Create a budget
        </Button>
      </View>
    </Card>
  );
}
