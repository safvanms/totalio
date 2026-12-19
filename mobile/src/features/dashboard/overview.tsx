import * as React from "react";
import { Animated, Easing, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { ArrowRight, BarChart3, BookOpen, CalendarDays, Crown, Hash, Layers, Plus, Receipt, Sigma, Target, Wallet, type LucideIcon } from "lucide-react-native";
import { Card, Icon, Skeleton, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { CountUp, type CategorySlice } from "~/components/charts";
import { useAddExpenses } from "~/hooks/use-add-expenses";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn, pluralize } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import type { Summary } from "@/lib/analytics";
import type { ExpensePoint } from "@/lib/types";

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
            <Card className="items-center gap-1.5 rounded-[20px] px-1 py-3" style={{ shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 }}>
              <View className={cn("h-11 w-11 items-center justify-center rounded-full", a.bg)} style={{ shadowColor: "#0f172a", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } }}>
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
    { label: "This month", icon: CalendarDays, value: <CountUp value={summary.currentMonthTotal} format={(n) => money(n)} className={FIGURE} /> },
    { label: "Per day", icon: Sigma, value: <CountUp value={summary.averageDaily} format={(n) => money(n)} className={FIGURE} />, sub: summary.days ? `over ${pluralize(summary.days, "day")}` : undefined },
    { label: "Biggest expense", icon: Receipt, value: biggest ? money(biggest.amount) : "—", sub: biggest?.particular },
    { label: "Per entry", icon: Hash, value: <CountUp value={summary.averageExpense} format={(n) => money(n)} className={FIGURE} />, sub: pluralize(summary.entryCount, "entry", "entries") },
    { label: t.Categories, icon: Layers, value: `${used} of ${summary.normalCategories}`, sub: "had spending" },
  ];
  const rows: (typeof figures)[] = [];
  for (let i = 0; i < figures.length; i += 2) rows.push(figures.slice(i, i + 2));

  return (
    <FadeIn delay={80}>
      <Card className={cn("rounded-3xl p-4", className)}>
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
            <Skeleton className="mt-4 h-24 w-full rounded-2xl" />
            <Skeleton className="mt-4 h-28 w-full rounded-2xl" />
          </>
        ) : (
          <>
            <CountUp value={summary.totalExpenses} format={(n) => money(n)} className="mt-2 text-[28px] font-bold leading-[34px] tracking-tight" />
            <Text className="text-xs text-muted-foreground">
              {summary.entryCount ? `${pluralize(summary.entryCount, "entry", "entries")} · about ${money(summary.averageExpense)} each` : "No entries in this period"}
            </Text>

            {/* Where it went: the highest-spending categories, biggest first */}
            <View className="mt-4 rounded-2xl bg-muted/50 p-3">
              <Text className="mb-2 text-[11px] font-semibold tracking-wide text-muted-foreground">WHERE IT WENT</Text>
              {top.length ? (
                <View className="gap-2.5">
                  {top.map((s, i) => (
                    <Pressable key={s.id} onPress={() => router.push(`/categories/${s.id}`)} accessibilityRole="button" className="flex-row items-center gap-3 active:opacity-70">
                      <CategoryIcon icon={s.icon ?? "tag"} color={s.color} size="sm" />
                      <View className="min-w-0 flex-1">
                        <View className="flex-row items-center justify-between gap-2">
                          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
                            <Text numberOfLines={1} className="shrink text-sm font-semibold">
                              {s.name}
                            </Text>
                            {i === 0 ? (
                              <View className="flex-row items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5">
                                <Icon as={Crown} size={10} className="text-amber-700 dark:text-amber-400" />
                                <Text className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">Highest</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text className="text-sm font-semibold tabular-nums">{money(s.total)}</Text>
                        </View>
                        <View className="mt-1 flex-row items-center gap-2">
                          <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-background">
                            <View className="h-full rounded-full" style={{ width: `${share(s.total)}%`, backgroundColor: s.color }} />
                          </View>
                          <Text className="w-9 text-right text-[11px] text-muted-foreground">{share(s.total)}%</Text>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Text className="py-2 text-center text-xs text-muted-foreground">Your {t.categories} show here once you spend.</Text>
              )}
            </View>

            {/* The figures behind the total */}
            <View className="mt-3 gap-2">
              {rows.map((r, ri) => (
                <View key={ri} className="flex-row gap-2">
                  {r.map((f) => (
                    <Card key={f.label} className="min-w-0 flex-1 rounded-2xl px-3 py-2.5">
                      <View className="flex-row items-center gap-1.5">
                        <Icon as={f.icon} size={13} className="text-muted-foreground" />
                        <Text numberOfLines={1} className="shrink text-[11px] text-muted-foreground">
                          {f.label}
                        </Text>
                      </View>
                      {typeof f.value === "string" ? (
                        <Text numberOfLines={1} className={FIGURE}>
                          {f.value}
                        </Text>
                      ) : (
                        f.value
                      )}
                      {f.sub ? (
                        <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                          {f.sub}
                        </Text>
                      ) : null}
                    </Card>
                  ))}
                </View>
              ))}
            </View>
          </>
        )}
      </Card>
    </FadeIn>
  );
}

const FIGURE = "mt-1 text-[15px] font-semibold tabular-nums";
