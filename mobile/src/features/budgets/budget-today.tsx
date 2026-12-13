import * as React from "react";
import { View } from "react-native";
import { CalendarCheck } from "lucide-react-native";
import { Card, Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { cn } from "~/lib/utils";
import type { BudgetAnalysis, BudgetOverview } from "@/lib/budget";
import { BudgetIcon } from "./budget-ui";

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
  const cls = cn("text-sm leading-snug", className);
  return (
    <Text className={cls}>
      {none ? (
        <>
          Nothing left to spend on <Text className={cn(cls, "font-semibold")}>{a.name}</Text> this month
        </>
      ) : over ? (
        <>
          You've spent <Text className={cn(cls, "font-semibold text-destructive")}>{money(-a.leftToday)}</Text> more than today's share on{" "}
          <Text className={cn(cls, "font-semibold")}>{a.name}</Text>
        </>
      ) : (
        <>
          You have <Text className={cn(cls, "font-semibold text-success")}>{money(a.leftToday)}</Text> left to spend today on{" "}
          <Text className={cn(cls, "font-semibold")}>{a.name}</Text>
        </>
      )}
    </Text>
  );
}

/** Budgets page: every category budget's room for today, with the month's context. */
export function TodayCard({ overview, className }: { overview: BudgetOverview; className?: string }) {
  const { money } = useFormat();
  const items = todayItems(overview);
  if (!items.length) return null;
  const overall = overview.overall && overview.overall.isCurrent && overview.overall.status !== "upcoming" && overview.overall.daysLeft > 0 ? overview.overall : null;
  const daysLeft = items[0].daysLeft;

  return (
    <View accessibilityLabel="What you can spend today" className={className}>
      <View className="mb-3 gap-2">
        <View className="flex-row items-center gap-2">
          <Icon as={CalendarCheck} size={16} className="text-primary" />
          <Text accessibilityRole="header" className="text-base font-semibold">
            What you can spend today
          </Text>
        </View>
        <Text className="text-xs text-muted-foreground">
          What's left in each budget, shared evenly over the {daysLeft} {daysLeft === 1 ? "day" : "days"} left this month. Most used first.
        </Text>
        {overall ? (
          <View className="self-start rounded-lg border border-border bg-card px-2.5 py-1.5">
            <Text className="text-xs">
              Overall today:{" "}
              <Text className={cn("text-xs font-semibold", overall.leftToday < 0 ? "text-destructive" : "text-foreground")}>
                {overall.leftToday < 0 ? `${money(-overall.leftToday)} overspent` : `${money(overall.leftToday)} left`}
              </Text>
            </Text>
          </View>
        ) : null}
      </View>

      <View className="gap-3">
        {items.map((a) => {
          const over = a.leftToday < 0;
          const used = a.todayAllowance > 0 ? Math.min(100, (a.spentToday / a.todayAllowance) * 100) : a.spentToday > 0 ? 100 : 0;
          return (
            <Card key={a.budget.id} className={cn("min-w-0 gap-3 p-4", over && "border-destructive/30")}>
              <View className="flex-row items-center gap-2.5">
                <BudgetIcon a={a} />
                <Text numberOfLines={1} className="min-w-0 flex-1 font-semibold">
                  {a.name}
                </Text>
                <View className={cn("rounded-full px-2 py-0.5", over ? "bg-destructive/10" : a.todayAllowance <= 0 ? "bg-muted" : "bg-success/10")}>
                  <Text className={cn("text-[11px] font-semibold", over ? "text-destructive" : a.todayAllowance <= 0 ? "text-muted-foreground" : "text-success")}>
                    {over ? "Overspent" : a.todayAllowance <= 0 ? "Nothing left" : "Can spend"}
                  </Text>
                </View>
              </View>
              <View>
                <Text className={cn("text-2xl font-semibold tracking-tight", over ? "text-destructive" : "text-foreground")}>
                  {money(Math.abs(a.leftToday))}
                  <Text className="text-sm font-normal text-muted-foreground">{over ? " overspent today" : " left today"}</Text>
                </Text>
                <TodaySentence a={a} className="mt-0.5 text-xs text-muted-foreground" />
              </View>
              <View
                accessibilityRole="progressbar"
                accessibilityLabel={`${a.name}: share of today's amount spent`}
                accessibilityValue={{ min: 0, max: 100, now: Math.round(used) }}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <View className={cn("h-full rounded-full", over ? "bg-destructive" : used >= 80 ? "bg-warning" : "bg-success")} style={{ width: `${used}%` }} />
              </View>
              <View className="flex-row gap-2">
                <Num label="Today's share" value={money(a.todayAllowance)} />
                <Num label="Spent today" value={money(a.spentToday)} tone={over ? "text-destructive" : undefined} />
                <Num label="Left this month" value={a.remaining < 0 ? `${money(-a.remaining)} overspent` : money(a.remaining)} tone={a.remaining < 0 ? "text-destructive" : undefined} />
              </View>
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-[11px] text-muted-foreground">
                  {a.recentCount} {a.recentCount === 1 ? "entry" : "entries"} in the last 30 days
                </Text>
                <Text className="text-[11px] text-muted-foreground">of {money(a.limit)} this month</Text>
              </View>
            </Card>
          );
        })}
      </View>
    </View>
  );
}

function Num({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View className="min-w-0 flex-1 rounded-lg bg-muted/50 px-2 py-1.5">
      <Text numberOfLines={1} className="text-[10px] text-muted-foreground">
        {label}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit className={cn("text-xs font-semibold", tone)}>
        {value}
      </Text>
    </View>
  );
}
