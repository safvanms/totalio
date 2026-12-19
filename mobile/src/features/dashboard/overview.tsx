import * as React from "react";
import { Animated, Easing, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { ArrowRight, BarChart3, BookOpen, PiggyBank, Plus, Target, TrendingDown, TrendingUp, Wallet, type LucideIcon } from "lucide-react-native";
import { Card, Icon, Skeleton, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { CountUp, type CategorySlice } from "~/components/charts";
import { useCash, useSavings } from "~/hooks/use-data";
import { useAddExpenses } from "~/hooks/use-add-expenses";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import type { Summary } from "@/lib/analytics";
import { todayKey } from "@/lib/dates";
import { savingsSummary } from "@/lib/savings";
import type { CashEntry } from "@/lib/types";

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

/** All money in Savings right now (Budgets › Savings). */
function useTotalSavings(): number {
  const { data: savings } = useSavings();
  const { data: cash } = useCash();
  return React.useMemo(() => (savings?.length ? savingsSummary(savings, (cash ?? []) as CashEntry[], todayKey()).total : 0), [savings, cash]);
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
  const saved = useTotalSavings();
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
    <FadeIn delay={80}>
      <Card className={cn("gap-3 rounded-3xl p-4", className)}>
        {loading ? (
          <>
            <View className="flex-row gap-3">
              <Skeleton className="h-[88px] flex-1 rounded-2xl" />
              <Skeleton className="h-[88px] flex-1 rounded-2xl" />
            </View>
            <View className="flex-row gap-3">
              <Skeleton className="h-[84px] flex-1 rounded-2xl" />
              <Skeleton className="h-[84px] flex-1 rounded-2xl" />
            </View>
            <Skeleton className="h-14 w-full rounded-2xl" />
          </>
        ) : (
          <>
            {/* What went out, and what was kept: side by side */}
            <View className="flex-row gap-3">
              <View className="min-w-0 flex-1 py-1">
                <View className="flex-row items-center justify-between gap-2">
                  <Text numberOfLines={1} className="shrink text-sm font-medium text-muted-foreground">
                    Total expense
                  </Text>
                  <Pressable
                    onPress={() => router.push("/expenses/history")}
                    accessibilityRole="link"
                    accessibilityLabel="Expense history"
                    hitSlop={8}
                    className="h-6 w-6 items-center justify-center rounded-full bg-muted active:opacity-70"
                  >
                    <Icon as={ArrowRight} size={14} className="text-foreground/70" />
                  </Pressable>
                </View>
                <CountUp value={total} format={(n) => money(n)} className="mt-1 text-[24px] font-bold leading-[30px] tracking-tight" />
                <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                  {rangeLabel}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push("/budgets")}
                accessibilityRole="link"
                className="min-w-0 flex-1 rounded-2xl bg-emerald-600 p-3 active:opacity-80"
                style={{ shadowColor: "#10b981", shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 4 }}
              >
                <View className="flex-row items-center gap-1.5">
                  <Icon as={PiggyBank} size={16} className="text-white" />
                  <Text numberOfLines={1} className="shrink text-sm font-medium text-white/90">
                    Total savings
                  </Text>
                </View>
                <CountUp value={saved} format={(n) => money(n)} className="mt-1 text-[24px] font-bold leading-[30px] tracking-tight text-white" />
                <Text numberOfLines={1} className="text-[11px] text-white/80">
                  {saved > 0 ? "Kept aside so far" : "Start saving in Budgets"}
                </Text>
              </Pressable>
            </View>

            {/* Highest and lowest category */}
            {highest ? (
              <View className="flex-row gap-3">
                <CategoryTile kind="high" slice={highest} percent={pct(highest.total)} money={money} />
                {lowest ? <CategoryTile kind="low" slice={lowest} percent={pct(lowest.total)} money={money} /> : null}
              </View>
            ) : (
              <Text className="rounded-2xl bg-muted/50 py-4 text-center text-xs text-muted-foreground">Nothing spent yet. Your {t.categories} show here once you spend.</Text>
            )}

            <View className="flex-row rounded-2xl bg-muted/50">
              {figures.map((f, i) => (
                <View key={f.label} className={cn("min-w-0 flex-1 items-center px-2 py-2.5", i > 0 && "border-l border-border")}>
                  <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                    {f.label}
                  </Text>
                  <Text numberOfLines={1} className="mt-0.5 text-sm font-semibold tabular-nums">
                    {f.value}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}
      </Card>
    </FadeIn>
  );
}

/** "Highest expense" / "Lowest expense": the category's icon and name, what was spent and its share. */
function CategoryTile({ kind, slice, percent, money }: { kind: "high" | "low"; slice: CategorySlice; percent: number; money: (n: number) => string }) {
  const high = kind === "high";
  const tone = high ? "text-rose-600 dark:text-rose-400" : "text-sky-600 dark:text-sky-400";
  return (
    <Pressable
      onPress={() => router.push(`/categories/${slice.id}`)}
      accessibilityRole="button"
      className={cn("min-w-0 flex-1 rounded-2xl border p-3 active:opacity-70", high ? "border-rose-500/15 bg-rose-500/[0.06]" : "border-sky-500/15 bg-sky-500/[0.06]")}
    >
      <View className="flex-row items-center gap-1">
        <Icon as={high ? TrendingUp : TrendingDown} size={13} className={tone} />
        <Text numberOfLines={1} className={cn("shrink text-[11px] font-semibold", tone)}>
          {high ? "Highest expense" : "Lowest expense"}
        </Text>
      </View>
      <View className="mt-2 min-w-0 flex-row items-center gap-2">
        <CategoryIcon icon={slice.icon ?? "tag"} color={slice.color} size="sm" />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-sm font-semibold">
            {slice.name}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            <Text className="text-xs font-semibold text-foreground">{money(slice.total)}</Text> · {percent}%
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
