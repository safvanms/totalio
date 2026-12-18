import * as React from "react";
import { Pressable, View } from "react-native";
import { ChevronRight, Lightbulb } from "lucide-react-native";
import { Card, Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import type { BudgetAnalysis, BudgetOverview } from "@/lib/budget";
import { BudgetIconTile, useBudgetHue } from "./budget-visuals";

/** Running category budgets for the current month, most used first. */
export function todayItems(o: BudgetOverview) {
  return o.items
    .filter((a) => a.isCurrent && a.status !== "upcoming" && a.daysLeft > 0)
    .sort((x, y) => y.recentCount - x.recentCount || y.limit - x.limit || x.name.localeCompare(y.name));
}

/** Budgets page: what each budget allows today, one compact row each. Tap a row for the budget's details. */
export function TodayCard({ overview, onOpen, className }: { overview: BudgetOverview; onOpen: (id: string) => void; className?: string }) {
  const { money } = useFormat();
  const items = todayItems(overview);
  if (!items.length) return null;
  const overall = overview.overall && overview.overall.isCurrent && overview.overall.status !== "upcoming" && overview.overall.daysLeft > 0 ? overview.overall : null;
  const total = overall ? overall.leftToday : items.reduce((s, a) => s + a.leftToday, 0);
  const daysLeft = items[0].daysLeft;

  return (
    <Card accessibilityLabel="What you can spend today" className={cn("min-w-0 overflow-hidden", className)}>
      {/* Header: title | all budgets together */}
      <View className="flex-row items-center gap-3 border-b border-border p-4">
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <Icon as={Lightbulb} size={20} className="text-primary" />
        </View>
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" numberOfLines={1} className="text-base font-semibold">
            Spend today
          </Text>
          <Text className="text-xs text-muted-foreground">
            Shared over the {daysLeft} {daysLeft === 1 ? "day" : "days"} left. Tap one for its details.
          </Text>
        </View>
        <View className="items-end">
          <Text numberOfLines={1} className={cn("text-base font-bold leading-tight", total < 0 && "text-destructive")}>
            {money(Math.abs(total))}
          </Text>
          <Text className="text-[11px] text-muted-foreground">{total < 0 ? "overspent today" : overall ? "left, overall" : "left, in all"}</Text>
        </View>
      </View>

      <View className="gap-2.5 p-3">
        {items.map((a) => (
          <TodayRow key={a.budget.id} a={a} onOpen={() => onOpen(a.budget.id)} />
        ))}
      </View>
    </Card>
  );
}

function TodayRow({ a, onOpen }: { a: BudgetAnalysis; onOpen: () => void }) {
  const { money } = useFormat();
  const { colors } = useTheme();
  const h = useBudgetHue(a);
  const over = a.leftToday < 0;
  const used = a.todayAllowance > 0 ? Math.min(100, (a.spentToday / a.todayAllowance) * 100) : a.spentToday > 0 ? 100 : 0;
  const left = `${over ? "−" : ""}${money(Math.abs(a.leftToday))}`;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${a.name}, ${over ? `${money(-a.leftToday)} overspent today` : `${money(a.leftToday)} left today`}`}
      accessibilityHint="Opens this budget's details."
      className={cn("min-w-0 flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3 active:opacity-80", over && "border-destructive/30")}
      style={{ shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 }}
    >
      <BudgetIconTile a={a} size={44} radius={12} iconSize={22} />
      <View className="min-w-0 flex-1">
        <View className="flex-row items-baseline justify-between gap-2">
          <Text numberOfLines={1} className="shrink font-semibold leading-tight">
            {a.name}
          </Text>
          <Text numberOfLines={1} className={cn("text-sm font-bold", over && "text-destructive")}>
            {left}
          </Text>
        </View>
        <View className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
          <View className="h-full rounded-full" style={{ width: `${used}%`, backgroundColor: over ? colors.destructive : h.c }} />
        </View>
        <Text numberOfLines={1} className="mt-1 text-xs text-muted-foreground">
          {money(a.spentToday)} of {money(a.todayAllowance)} spent today
        </Text>
      </View>
      <Icon as={ChevronRight} size={20} className="text-muted-foreground" />
    </Pressable>
  );
}
