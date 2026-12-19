import * as React from "react";
import { Animated, Easing, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { ArrowRight, BarChart3, BookOpen, Plus, Target, Wallet, type LucideIcon } from "lucide-react-native";
import { Card, Icon, Skeleton, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { CountUp } from "~/components/charts";
import { useAddExpenses } from "~/hooks/use-add-expenses";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn, pluralize } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import type { Summary } from "@/lib/analytics";

/* The website's src/components/dashboard/overview.tsx: quick actions and one calm spending summary. */

/** Fades and lifts its children in once, after `delay` ms. */
export function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  // Kept in state (not a ref) so reading them while rendering is allowed.
  const [v] = React.useState(() => new Animated.Value(0));
  const [y] = React.useState(() => v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }));
  React.useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay]);
  return <Animated.View style={[{ opacity: v, transform: [{ translateY: y }] }, style]}>{children}</Animated.View>;
}

type Action = { label: string; icon: LucideIcon; bg: string; fg: string; onPress: () => void };

/** Four round shortcuts under the balance: the things people open the app to do. */
export function QuickActions({ className }: { className?: string }) {
  const addExpenses = useAddExpenses();
  const { openCash } = useDialogs();
  const t = useTerms();
  const actions: Action[] = [
    { label: "Add expense", icon: Plus, bg: "bg-primary", fg: "text-primary-foreground", onPress: () => addExpenses() },
    { label: "Add money", icon: Wallet, bg: "bg-emerald-500/10", fg: "text-emerald-600 dark:text-emerald-400", onPress: () => openCash() },
    t.business
      ? { label: "Credit Book", icon: BookOpen, bg: "bg-amber-500/10", fg: "text-amber-600 dark:text-amber-400", onPress: () => router.push("/credit-book") }
      : { label: "Budgets", icon: Target, bg: "bg-amber-500/10", fg: "text-amber-600 dark:text-amber-400", onPress: () => router.push("/budgets") },
    { label: "Reports", icon: BarChart3, bg: "bg-sky-500/10", fg: "text-sky-600 dark:text-sky-400", onPress: () => router.push("/reports") },
  ];
  return (
    <View accessibilityLabel="Quick actions" className={cn("flex-row gap-2", className)}>
      {actions.map((a, i) => (
        <FadeIn key={a.label} delay={60 + i * 40} style={{ flex: 1, minWidth: 0 }}>
          <Pressable onPress={a.onPress} accessibilityRole="button" accessibilityLabel={a.label} className="active:scale-95 active:opacity-80">
            <Card className="items-center gap-1.5 rounded-2xl px-1 py-3">
              <View className={cn("h-11 w-11 items-center justify-center rounded-full", a.bg)}>
                <Icon as={a.icon} size={20} className={a.fg} />
              </View>
              <Text numberOfLines={1} className="text-center text-[11px] font-medium text-foreground/80">
                {a.label}
              </Text>
            </Card>
          </Pressable>
        </FadeIn>
      ))}
    </View>
  );
}

/** Everything the six small cards used to say, in one card: total, the biggest category, and three small figures. */
export function SpendingOverview({ summary, rangeLabel, loading, className }: { summary: Summary; rangeLabel: string; loading?: boolean; className?: string }) {
  const { money } = useFormat();
  const t = useTerms();
  const top = summary.highest;
  const topShare = top && summary.totalExpenses > 0 ? Math.round((top.total / summary.totalExpenses) * 100) : 0;
  const figures = [
    { label: "This month", value: summary.currentMonthTotal, isMoney: true },
    { label: "Per day", value: summary.averageDaily, isMoney: true },
    { label: t.Categories, value: summary.totalCategories, isMoney: false },
  ];

  return (
    <FadeIn delay={80}>
      <Card className={cn("rounded-2xl p-4", className)}>
        <View className="flex-row items-start justify-between gap-3">
          <View className="min-w-0 flex-1">
            <Text className="text-[13px] font-medium text-muted-foreground">Total spent</Text>
            <Text numberOfLines={1} className="text-xs text-muted-foreground/80">
              {rangeLabel}
            </Text>
          </View>
          <Pressable onPress={() => router.push("/expenses/history")} accessibilityRole="link" className="flex-row items-center gap-1 rounded-full bg-muted px-2.5 py-1 active:opacity-70">
            <Text className="text-xs font-medium text-foreground/80">History</Text>
            <Icon as={ArrowRight} size={12} className="text-foreground/80" />
          </Pressable>
        </View>

        {loading ? (
          <>
            <Skeleton className="mt-3 h-9 w-40" />
            <Skeleton className="mt-2 h-3 w-1/2" />
            <Skeleton className="mt-4 h-14 w-full rounded-xl" />
            <Skeleton className="mt-4 h-10 w-full" />
          </>
        ) : (
          <>
            <CountUp value={summary.totalExpenses} format={(n) => money(n)} className="mt-2 text-[28px] font-bold leading-[34px] tracking-tight" />
            <Text className="text-xs text-muted-foreground">
              {summary.entryCount ? `${pluralize(summary.entryCount, "entry", "entries")} · about ${money(summary.averageExpense)} each` : "No entries in this period"}
            </Text>

            {/* The biggest category and its share of the total */}
            {top ? (
              <Pressable onPress={() => router.push(`/categories/${top.category.id}`)} accessibilityRole="button" className="mt-4 flex-row items-center gap-3 rounded-2xl bg-muted/50 p-3 active:bg-muted">
                <CategoryIcon icon={top.category.icon} color={top.category.color} size="sm" />
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-baseline justify-between gap-2">
                    <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-semibold">
                      {top.category.name}
                    </Text>
                    <Text className="text-sm font-semibold tabular-nums">{money(top.total)}</Text>
                  </View>
                  <View className="mt-1.5 flex-row items-center gap-2">
                    <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-background">
                      <View className="h-full rounded-full" style={{ width: `${topShare}%`, backgroundColor: top.category.color }} />
                    </View>
                    <Text className="text-[11px] text-muted-foreground">Top · {topShare}%</Text>
                  </View>
                </View>
              </Pressable>
            ) : (
              <Text className="mt-4 rounded-2xl bg-muted/50 p-3 text-center text-xs text-muted-foreground">Your top {t.category} shows here once you spend.</Text>
            )}

            {/* Three small figures, side by side */}
            <View className="mt-4 flex-row">
              {figures.map((f, i) => (
                <View key={f.label} className={cn("min-w-0 flex-1 px-2", i === 0 && "pl-0", i > 0 && "border-l border-border")}>
                  <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                    {f.label}
                  </Text>
                  <CountUp value={f.value} format={f.isMoney ? (n) => money(n) : undefined} className="mt-0.5 text-sm font-semibold tabular-nums" />
                </View>
              ))}
            </View>
          </>
        )}
      </Card>
    </FadeIn>
  );
}
