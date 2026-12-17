import * as React from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { addDays, format, startOfWeek } from "date-fns";
import { Card, Skeleton, Text } from "~/components/ui";
import { useCategories, useExpensePoints } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { fromDateKey, toDateKey, todayKey } from "@/lib/dates";

/* The website's SpendingHeatmap (src/components/dashboard/spending-heatmap.tsx). */

const WEEKS = 22;
const GAP = 3;

/** Less → more. Level 0 = nothing spent. Orange-500 at rising opacity, then orange-600. */
const LEVELS = ["", "#f9731633", "#f9731666", "#f97316b3", "#ea580c"] as const;

interface Day {
  key: string;
  total: number;
  level: number;
  /** After today: shown as an empty slot */
  future: boolean;
  top: { name: string; amount: number } | null;
}

/**
 * Dashboard: every day of the last 22 weeks as a dot, darker the more was
 * spent. Columns are weeks, rows are days of the week. Tap or drag across the
 * dots for the day's total and its biggest category.
 */
export function SpendingHeatmap({ className }: { className?: string }) {
  const { money, weekStartsOn } = useFormat();
  const { colors, dark } = useTheme();
  const today = todayKey();
  const start = React.useMemo(() => toDateKey(addDays(startOfWeek(fromDateKey(today), { weekStartsOn }), -7 * (WEEKS - 1))), [today, weekStartsOn]);
  const pts = useExpensePoints({ from: start, to: today });
  const cats = useCategories();
  const [active, setActive] = React.useState<number | null>(null);
  const [w, setW] = React.useState(0);
  const onLayout = React.useCallback((e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width), []);

  const data = React.useMemo(() => {
    const names = new Map((cats.data ?? []).map((c) => [c.id, c.name]));
    const byDay = new Map<string, Map<string, number>>();
    for (const p of pts.data ?? []) {
      const k = p.expenseDate.slice(0, 10);
      const m = byDay.get(k) ?? new Map<string, number>();
      m.set(p.categoryId, (m.get(p.categoryId) ?? 0) + p.amount);
      byDay.set(k, m);
    }

    const days: Day[] = [];
    for (let i = 0; i < WEEKS * 7; i++) {
      const key = toDateKey(addDays(fromDateKey(start), i));
      const m = byDay.get(key);
      let total = 0;
      let top: Day["top"] = null;
      if (m)
        for (const [id, amount] of m) {
          total += amount;
          if (!top || amount > top.amount) top = { name: names.get(id) ?? "Other", amount };
        }
      days.push({ key, total, level: 0, future: key > today, top });
    }

    // Shade by quartiles of the days with spending, so a single big day doesn't wash out the rest.
    const spent = days.filter((d) => d.total > 0).map((d) => d.total).sort((a, b) => a - b);
    const q = (f: number) => spent[Math.min(spent.length - 1, Math.floor(f * spent.length))];
    const [q1, q2, q3] = spent.length ? [q(0.25), q(0.5), q(0.75)] : [0, 0, 0];
    for (const d of days) if (d.total > 0) d.level = d.total <= q1 ? 1 : d.total <= q2 ? 2 : d.total <= q3 ? 3 : 4;

    const past = days.filter((d) => !d.future);
    const total = past.reduce((s, d) => s + d.total, 0);
    const busiest = past.reduce<Day | null>((b, d) => (d.total > 0 && (!b || d.total > b.total) ? d : b), null);
    // Days in a row with spending, up to today (or yesterday, if nothing is in yet today).
    let streak = 0;
    for (let i = past.length - 1 - (past[past.length - 1]?.total ? 0 : 1); i >= 0 && past[i].total > 0; i--) streak++;

    // Month names over the week where a month starts (skipped if too close to the last one).
    const months: { col: number; label: string }[] = [];
    for (let c = 0; c < WEEKS; c++) {
      const week = days.slice(c * 7, c * 7 + 7);
      const first = week.find((d) => d.key.endsWith("-01"))?.key ?? (c === 0 ? week[0].key : null);
      if (!first) continue;
      const label = format(fromDateKey(first), "MMM");
      const last = months[months.length - 1];
      if (!last || c - last.col >= 3) months.push({ col: c, label });
      else if (last.col === 0) months[months.length - 1] = { col: c, label };
    }
    return { days, total, busiest, streak, months };
  }, [pts.data, cats.data, start, today]);

  const loading = pts.isPending || cats.isPending;
  const cell = w > 0 ? (w - GAP * (WEEKS - 1)) / WEEKS : 0;
  const pitch = cell + GAP;
  const lastIndex = data.days.findIndex((d) => d.key === today);
  const sel = active !== null ? data.days[active] : null;
  const col = active !== null ? Math.floor(active / 7) : 0;
  const row = active !== null ? active % 7 : 0;
  const order = weekStartsOn === 1 ? "Mon – Sun" : "Sun – Sat";

  /** Tap a dot to read it (tap it again to close); drag to move along. */
  const choose = (x: number, y: number, tap = false) => {
    if (!pitch) return;
    const c = Math.min(WEEKS - 1, Math.max(0, Math.floor(x / pitch)));
    const r = Math.min(6, Math.max(0, Math.floor(y / pitch)));
    const i = c * 7 + r;
    if (i > lastIndex) return;
    setActive((cur) => (tap && cur === i ? null : i));
  };
  const TIP_W = 190;
  const tipLeft = Math.min(Math.max(0, col * pitch + cell / 2 - TIP_W / 2), Math.max(0, w - TIP_W));

  return (
    <Card className={cn("min-w-0 rounded-3xl p-5", className)}>
      <View className="flex-row items-baseline justify-between gap-3">
        <Text accessibilityRole="header" className="text-base font-semibold">
          Expenses spent
        </Text>
        <Text className="text-sm text-muted-foreground">Last {WEEKS} weeks</Text>
      </View>

      {/* Total | busiest day | streak */}
      <View className="mt-3 flex-row flex-wrap items-end justify-between gap-x-6 gap-y-3">
        {loading ? (
          <Skeleton className="h-10 w-40" />
        ) : (
          <Text numberOfLines={1} adjustsFontSizeToFit className="min-w-0 shrink">
            <Text className="text-3xl font-semibold tracking-tight">{money(data.total)}</Text>
            <Text className="text-muted-foreground"> spent</Text>
          </Text>
        )}
        <View className="flex-row gap-6">
          <View>
            <Text className="text-sm text-muted-foreground">Busiest day</Text>
            <Text className="mt-0.5 text-sm font-bold">{data.busiest ? money(data.busiest.total, true) : "—"}</Text>
          </View>
          <View>
            <Text className="text-sm text-muted-foreground">Streak</Text>
            <Text className="mt-0.5 text-sm font-bold">{data.streak}d</Text>
          </View>
        </View>
      </View>

      {/* Month labels + dots */}
      <View className="mt-6" onLayout={onLayout}>
        <View className="mb-2 h-4" importantForAccessibility="no-hide-descendants">
          {pitch > 0 &&
            data.months.map((m) => (
              <Text key={m.col} className="absolute top-0 text-xs text-muted-foreground" style={{ left: m.col * pitch }}>
                {m.label}
              </Text>
            ))}
        </View>
        {loading || !cell ? (
          <Skeleton className="w-full rounded-xl" style={{ aspectRatio: 22 / 7 }} />
        ) : (
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Spending each day for the last ${WEEKS} weeks`}
            accessibilityValue={sel ? { text: `${format(fromDateKey(sel.key), "EEE, MMM d")}: ${money(sel.total)} spent` } : undefined}
            onAccessibilityAction={(e) => {
              const step = e.nativeEvent.actionName === "increment" ? 1 : -1;
              setActive((i) => Math.min(lastIndex, Math.max(0, (i ?? lastIndex) + step)));
            }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onStartShouldSetResponder={() => true}
            onResponderGrant={(e) => choose(e.nativeEvent.locationX, e.nativeEvent.locationY, true)}
            onResponderMove={(e) => choose(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            style={{ height: pitch * 7 - GAP }}
          >
            {data.days.map((d, i) => (
              <View
                key={d.key}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: Math.floor(i / 7) * pitch,
                  top: (i % 7) * pitch,
                  width: cell,
                  height: cell,
                  borderRadius: cell / 2,
                  opacity: d.future ? 0 : 1,
                  backgroundColor: d.level ? (d.level === 4 && dark ? "#f97316" : LEVELS[d.level]) : colors.muted,
                  borderWidth: active === i ? 2 : 0,
                  borderColor: colors.foreground,
                  transform: active === i ? [{ scale: 1.25 }] : undefined,
                }}
              />
            ))}

            {/* Tooltip */}
            {sel ? (
              <View
                pointerEvents="none"
                accessibilityLiveRegion="polite"
                className="absolute z-20 rounded-xl px-3.5 py-2.5"
                style={{
                  width: TIP_W,
                  left: tipLeft,
                  ...(row >= 3 ? { bottom: (7 - row) * pitch + 6 } : { top: (row + 1) * pitch + 6 }),
                  backgroundColor: dark ? "#262626" : "#171717",
                  shadowColor: "#000",
                  shadowOpacity: 0.3,
                  shadowRadius: 12,
                  elevation: 12,
                }}
              >
                <Text className="text-sm font-semibold" style={{ color: "#fff" }}>
                  {format(fromDateKey(sel.key), "EEE, MMM d")}
                </Text>
                <Text className="mt-1" style={{ color: "#fff" }}>
                  <Text className="text-xl font-bold" style={{ color: "#fff" }}>
                    {money(sel.total)}
                  </Text>
                  <Text className="text-sm" style={{ color: "rgba(255,255,255,0.6)" }}>
                    {" "}spent
                  </Text>
                </Text>
                {sel.top ? (
                  <Text numberOfLines={1} className="mt-0.5 text-sm" style={{ color: "#fb923c" }}>
                    {sel.top.name} · {money(sel.top.amount)}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        )}
      </View>

      {/* Legend */}
      <View className="mt-4 flex-row flex-wrap items-center justify-between gap-2">
        <Text className="text-xs text-muted-foreground">{order}, top to bottom</Text>
        <View className="flex-row items-center gap-1.5" importantForAccessibility="no-hide-descendants">
          <Text className="text-xs text-muted-foreground">Less</Text>
          {LEVELS.map((c, i) => (
            <View key={i} className="h-3 w-3 rounded-full" style={{ backgroundColor: i ? (i === 4 && dark ? "#f97316" : c) : colors.muted }} />
          ))}
          <Text className="text-xs text-muted-foreground">More</Text>
        </View>
      </View>
    </Card>
  );
}
