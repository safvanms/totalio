import * as React from "react";
import { Pressable, View } from "react-native";
import { AlertOctagon, CalendarDays, ChevronRight, CircleCheck, CircleMinus, Lightbulb } from "lucide-react-native";
import { Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { kv, KEYS } from "~/lib/storage";
import { alpha, useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import type { BudgetAnalysis, BudgetOverview } from "@/lib/budget";
import { fmtPct } from "./budget-ui";
import { BudgetIconTile, DotBar, Ring, TintPanel, useBudgetHue } from "./budget-visuals";

/** Running category budgets for the current month, most used first. */
export function todayItems(o: BudgetOverview) {
  return o.items
    .filter((a) => a.isCurrent && a.status !== "upcoming" && a.daysLeft > 0)
    .sort((x, y) => y.recentCount - x.recentCount || y.limit - x.limit || x.name.localeCompare(y.name));
}

const OPEN_KEY = `${KEYS.prefs}.budgets-today-open`;

/** Budgets page: every category budget's room for today, with the month's context. Folds away from its banner. */
export function TodayCard({ overview, className }: { overview: BudgetOverview; className?: string }) {
  const { money } = useFormat();
  const { colors } = useTheme();
  const [open, setOpen] = React.useState(() => kv.get(OPEN_KEY) !== "0");
  const toggle = () =>
    setOpen((o) => {
      kv.set(OPEN_KEY, o ? "0" : "1");
      return !o;
    });

  const items = todayItems(overview);
  if (!items.length) return null;
  const overall = overview.overall && overview.overall.isCurrent && overview.overall.status !== "upcoming" && overview.overall.daysLeft > 0 ? overview.overall : null;
  const daysLeft = items[0].daysLeft;

  return (
    <View accessibilityLabel="What you can spend today" className={className}>
      {/* Banner: tap to fold the cards away */}
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityHint={open ? "Hides today's budgets" : "Shows today's budgets"} className="active:opacity-80">
        <TintPanel color={colors.primary} from={0.1} to={0.04} className="flex-row items-center gap-3 px-4 py-3.5">
          <Icon as={Lightbulb} size={28} strokeWidth={1.8} className="text-primary" />
          <View className="min-w-0 flex-1">
            <Text accessibilityRole="header" className="text-base font-bold leading-tight">
              What you can spend today
            </Text>
            <Text className="mt-0.5 text-xs text-muted-foreground">
              What&apos;s left in each budget, shared evenly over the {daysLeft} {daysLeft === 1 ? "day" : "days"} left this month.
              {overall ? (
                <>
                  {" "}Overall today:{" "}
                  <Text className={cn("text-xs font-semibold", overall.leftToday < 0 ? "text-destructive" : "text-foreground")}>
                    {overall.leftToday < 0 ? `${money(-overall.leftToday)} overspent` : `${money(overall.leftToday)} left`}
                  </Text>
                </>
              ) : null}
            </Text>
          </View>
          <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}>
            <Icon as={ChevronRight} size={20} className="text-primary" />
          </View>
        </TintPanel>
      </Pressable>

      {open ? (
        <View className="mt-3 gap-3">
          {items.map((a) => (
            <TodayItem key={a.budget.id} a={a} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function TodayItem({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  const { colors } = useTheme();
  const h = useBudgetHue(a);
  const over = a.leftToday < 0;
  const none = !over && a.todayAllowance <= 0;
  const used = a.todayAllowance > 0 ? (a.spentToday / a.todayAllowance) * 100 : a.spentToday > 0 ? Infinity : 0;
  const color = over ? colors.destructive : h.c;
  const chip = over
    ? { icon: AlertOctagon, label: "Overspent", bg: "bg-destructive/10", text: "text-destructive" }
    : none
      ? { icon: CircleMinus, label: "Nothing left", bg: "bg-muted", text: "text-muted-foreground" }
      : { icon: CircleCheck, label: "Can spend", bg: "bg-success/10", text: "text-success" };

  return (
    <View className={cn("min-w-0 gap-4 rounded-3xl border border-border bg-card p-4", over && "border-destructive/30")} style={{ shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}>
      {/* Icon, name, status | ring */}
      <View className="flex-row items-start gap-3">
        <BudgetIconTile a={a} size={56} radius={16} iconSize={28} />
        <View className="min-w-0 flex-1 pt-0.5">
          <Text numberOfLines={1} className="text-lg font-semibold leading-tight">
            {a.name}
          </Text>
          <View className={cn("mt-1.5 flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-1", chip.bg)}>
            <Icon as={chip.icon} size={15} className={chip.text} />
            <Text className={cn("text-xs font-semibold", chip.text)}>{chip.label}</Text>
          </View>
        </View>
        <Ring pct={used} size={80} stroke={8} color={color} track={over ? alpha(colors.destructive, 0.14) : h.a(0.16)} label={`${fmtPct(used)} of today's share spent`}>
          <Text className={cn("text-lg font-bold", over && "text-destructive")}>{fmtPct(used)}</Text>
        </Ring>
      </View>

      {/* Left today */}
      <Text numberOfLines={1} adjustsFontSizeToFit className="-mt-1">
        <Text className={cn("text-3xl font-bold tracking-tight", over && "text-destructive")}>{money(Math.abs(a.leftToday))}</Text>
        <Text className="text-base text-muted-foreground">{over ? " overspent today" : " left today"}</Text>
      </Text>

      <DotBar pct={used} color={color} track={colors.muted} label={`${a.name}: share of today's amount spent`} />

      {/* Today's share | spent today | left this month */}
      <View className="flex-row">
        <Num label="Today's share" value={money(a.todayAllowance)} />
        <Num label="Spent today" value={money(a.spentToday)} tone={over ? "text-destructive" : undefined} divider />
        <Num label="Left this month" value={a.remaining < 0 ? `−${money(-a.remaining)}` : money(a.remaining)} tone={a.remaining < 0 ? "text-destructive" : undefined} divider />
      </View>

      {/* How often it's used | the month's budget */}
      <View className="flex-row items-center rounded-xl px-3 py-2.5" style={{ backgroundColor: h.a(0.1) }}>
        <View className="min-w-0 flex-1 flex-row items-center justify-center gap-1.5">
          <CalendarDays size={16} color={h.c} />
          <Text numberOfLines={1} className="shrink text-xs">
            {a.recentCount} {a.recentCount === 1 ? "entry" : "entries"} in the last 30 days
          </Text>
        </View>
        <View className="mx-2 h-5 w-px" style={{ backgroundColor: h.a(0.3) }} />
        <Text numberOfLines={1} className="min-w-0 flex-1 text-center text-xs">
          of {money(a.limit)} this month
        </Text>
      </View>
    </View>
  );
}

function Num({ label, value, tone, divider }: { label: string; value: string; tone?: string; divider?: boolean }) {
  return (
    <View className={cn("min-w-0 flex-1 items-center px-1.5", divider && "border-l border-border")}>
      <Text numberOfLines={1} className="text-xs text-muted-foreground">
        {label}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-0.5 text-base font-bold", tone)}>
        {value}
      </Text>
    </View>
  );
}
