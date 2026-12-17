import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { CalendarDays, ChevronRight, PiggyBank, Plus } from "lucide-react-native";
import { Button, Card, Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { alpha, useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { monthOf, type BudgetAnalysis } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { useBudgetOverview } from "~/features/budgets/budget-ui";
import { BudgetIconTile, TintPanel } from "~/features/budgets/budget-visuals";

/* The website's BudgetSnapshot (src/components/budgets/budget-snapshot.tsx). */

const openBudget = (id?: string) => router.push(id ? { pathname: "/budgets", params: { budget: id } } : "/budgets");

/** Budgets that have a share for today: running this month, with days left. */
const runningToday = (a: BudgetAnalysis) => a.status !== "upcoming" && a.daysLeft > 0;

/**
 * Dashboard: what's left to spend today, in total and per budget. Nothing
 * more: the Budgets screen (behind "Open" and each row) has the full details.
 * Hidden until a budget exists. Today = what's left of the month ÷ the days left.
 */
export function BudgetSnapshot({ className }: { className?: string }) {
  const today = todayKey();
  const { overview } = useBudgetOverview(monthOf(today));
  const { money } = useFormat();
  const { colors } = useTheme();
  if (!overview) return null;
  if (!overview.items.length && !overview.overall) return <NoBudgets className={className} />;
  const list = [...(overview.overall ? [overview.overall] : []), ...overview.items].filter(runningToday);
  if (!list.length) return null;

  // The category budgets added up (or the overall budget when that's all there is).
  const cats = overview.items.filter(runningToday);
  const left = cats.length ? cats.reduce((s, a) => s + a.leftToday, 0) : list[0].leftToday;
  const over = left < 0;
  const accent = over ? colors.destructive : colors.primary;

  return (
    <Card className={cn("min-w-0 overflow-hidden rounded-3xl", className)}>
      {/* Header */}
      <View className="flex-row items-center justify-between gap-3 p-4 pb-3">
        <View className="min-w-0 flex-1 flex-row items-center gap-3">
          <Icon as={CalendarDays} size={28} strokeWidth={2} className="text-primary" />
          <Text accessibilityRole="header" numberOfLines={1} className="shrink text-lg font-bold leading-tight tracking-tight">
            Budget today
          </Text>
        </View>
        <Pressable onPress={() => openBudget()} hitSlop={8} accessibilityRole="link" className="flex-row items-center gap-1 rounded-full bg-primary/10 px-3.5 py-1.5 active:bg-primary/20">
          <Text className="text-sm font-semibold text-primary">Open</Text>
          <Icon as={ChevronRight} size={16} className="text-primary" />
        </Pressable>
      </View>

      <View className="gap-2 px-3 pb-3">
        {/* What's left today, all budgets together */}
        <TintPanel color={accent} from={over ? 0.08 : 0.13} to={over ? 0.05 : 0.03} className="px-4 py-3.5">
          <View pointerEvents="none" className="absolute -right-10 -top-14 h-32 w-32 rounded-full" style={{ backgroundColor: alpha(accent, 0.07) }} />
          <Text numberOfLines={1} adjustsFontSizeToFit accessibilityRole="summary">
            <Text className="text-2xl font-bold tracking-tight" style={{ color: accent }}>
              {money(Math.abs(left))}
            </Text>
            <Text className="text-sm text-muted-foreground">{over ? " overspent today." : " is remaining today."}</Text>
          </Text>
        </TintPanel>

        {/* One row per budget */}
        {list.map((a) => (
          <BudgetRow key={a.budget.id} a={a} />
        ))}
      </View>
    </Card>
  );
}

/** Icon, name, "₹X is remaining" and a chevron. Opens the budget on the Budgets screen. */
function BudgetRow({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  const over = a.leftToday < 0;
  const amount = money(Math.abs(a.leftToday));
  return (
    <Pressable
      onPress={() => openBudget(a.budget.id)}
      accessibilityRole="button"
      accessibilityLabel={`${a.name}: ${amount} ${over ? "overspent today" : "is remaining today"}`}
      className="min-w-0 flex-row items-center gap-3 rounded-2xl border border-border bg-card p-2.5 active:opacity-80"
      style={{ shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 }}
    >
      <BudgetIconTile a={a} size={44} radius={12} iconSize={22} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="font-semibold leading-tight">
          {a.name}
        </Text>
        <Text numberOfLines={1} className="mt-0.5 text-sm text-muted-foreground">
          <Text className={cn("text-sm font-semibold", over ? "text-destructive" : "text-foreground")}>{amount}</Text>
          {over ? " overspent today" : " is remaining"}
        </Text>
      </View>
      <Icon as={ChevronRight} size={20} className="text-muted-foreground" />
    </Pressable>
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
          <Text className="text-base font-semibold">Set a budget and we&apos;ll help manage your money</Text>
          <Text className="mt-1 text-sm text-muted-foreground">
            Pick a monthly limit for the things you spend on most. We&apos;ll show how much you can spend each day, warn you before you overspend, and track every month for you.
          </Text>
        </View>
        <Button icon={Plus} onPress={() => openBudget()} className="self-start">
          Create a budget
        </Button>
      </View>
    </Card>
  );
}
