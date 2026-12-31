import * as React from "react";
import { Pressable, View } from "react-native";
import { Activity, BellRing, CalendarDays, ChartColumn, Gauge, History, Lightbulb, Pencil, Repeat, Trash2, TrendingDown, TrendingUp, Wallet, type LucideIcon } from "lucide-react-native";
import { Button, Dialog, Icon, Text, toast } from "~/components/ui";
import { LinearGradient } from "expo-linear-gradient";
import { ActionMenu } from "~/components/shared/action-menu";
import { useTheme } from "~/lib/theme";
import { useSaveBudget } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { errorMessage } from "~/lib/api";
import { cn } from "~/lib/utils";
import { monthLabel, type BudgetAnalysis, type Insight } from "@/lib/budget";
import { BudgetIcon, fmtPct, StatusChip, TONE } from "./budget-ui";
import { HistoryChart, MonthlyOverviewChart } from "./budget-charts";
import { BudgetIconTile, Ring, useBudgetHue } from "./budget-visuals";

/** One piece of advice, with its one-tap fix ("Lower budget to ₹4,000"). */
export function InsightRow({ insight, budget, onOpen, compact }: { insight: Insight; budget?: BudgetAnalysis; onOpen?: () => void; compact?: boolean }) {
  const T = TONE[insight.tone];
  const save = useSaveBudget();
  const { money } = useFormat();
  const apply = async () => {
    if (!budget || !insight.action) return;
    const b = budget.budget;
    try {
      await save.mutateAsync({ id: b.id, categoryId: b.categoryId, amount: insight.action.amount, startDate: b.startDate, alertAt: b.alertAt, rollover: b.rollover, note: b.note });
      toast.success(`${budget.name} budget is now ${money(insight.action.amount)} a month`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <View className={cn("flex-row gap-3 rounded-xl border p-3", T.bg, T.border)}>
      <Icon as={T.icon} size={16} className={cn("mt-0.5", T.text)} />
      <View className="min-w-0 flex-1">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          {budget && !compact ? (
            <Pressable onPress={onOpen} hitSlop={4} className="min-w-0 flex-row items-center gap-1.5">
              <BudgetIcon a={budget} size="xs" />
              <Text numberOfLines={1} className="shrink text-sm font-semibold">
                {budget.name}
              </Text>
              <Text className="text-sm text-muted-foreground">·</Text>
            </Pressable>
          ) : null}
          <Text className="text-sm font-semibold">{insight.title}</Text>
        </View>
        <Text className="mt-0.5 text-[14px] leading-relaxed text-muted-foreground">{insight.text}</Text>
        {insight.action && budget && insight.action.amount !== budget.budget.amount ? (
          <Button size="xs" variant="outline" className="mt-2 self-start" loading={save.isPending} onPress={apply}>
            {`${insight.action.kind === "lower" ? "Lower" : "Update"} budget to ${money(insight.action.amount)}`}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

/** The website's budget detail drawer, as a full-height sheet: numbers, pace chart, advice, month by month, biggest expenses. */
export function BudgetDetailSheet({ a, onClose, onEdit, onDelete }: { a: BudgetAnalysis | null; onClose: () => void; onEdit: (a: BudgetAnalysis) => void; onDelete: (a: BudgetAnalysis) => void }) {
  const { money, date } = useFormat();
  const t = useTerms();
  // Keep showing the last budget while the sheet slides away.
  const [last, setLast] = React.useState(a);
  if (a && a !== last) setLast(a);
  const s = a ?? last;
  const hue = useBudgetHue(s);
  const { colors } = useTheme();

  return (
    <Dialog
      open={!!a}
      onOpenChange={(o) => !o && onClose()}
      size="full"
      bodyClassName="gap-6 pb-6"
    >
      {s ? (
        <>
          {/* A soft wash of the budget's colour, fading out from the top right */}
          <LinearGradient
            pointerEvents="none"
            colors={[hue.a(0.28), hue.a(0.1), hue.a(0)]}
            locations={[0, 0.45, 1]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0.15, y: 1 }}
            style={{ position: "absolute", left: -20, right: -20, top: -16, height: 320 }}
          />

          {/* Icon | name, month · amount, status | ⋯ menu (edit, delete) */}
          <View className="flex-row items-start gap-4">
            <BudgetIconTile a={s} size={76} radius={22} iconSize={36} />
            <View className="min-w-0 flex-1">
              <Text accessibilityRole="header" numberOfLines={2} className="text-xl font-bold tracking-tight">
                {s.name}
              </Text>
              <Text className="mt-0.5 text-sm text-muted-foreground">
                {monthLabel(s.month, true)} • {money(s.budget.amount)} / month
              </Text>
              <StatusChip status={s.status} className="mt-2 self-start" />
            </View>
            <ActionMenu
              label={`Actions for the ${s.name} budget`}
              title={`${s.name} budget`}
              subtitle={`${money(s.budget.amount)} / month`}
              leading={<BudgetIconTile a={s} size={40} radius={12} iconSize={20} />}
              actions={[
                { icon: Pencil, label: "Edit budget", onPress: () => onEdit(s) },
                { icon: Trash2, label: "Delete budget", destructive: true, onPress: () => onDelete(s) },
              ]}
              vertical
              variant="round"
            />
          </View>

          {/* Used ring | spent, left */}
          <View className="flex-row items-center gap-5">
            <Ring pct={s.usedPct} size={140} stroke={13} color={s.status === "over" ? colors.destructive : hue.c} track={hue.a(0.16)} label={`${fmtPct(s.usedPct)} of the budget used`}>
              <Text className={cn("text-3xl font-bold", s.status === "over" && "text-destructive")}>{fmtPct(s.usedPct)}</Text>
              <Text className="text-sm text-muted-foreground">Used</Text>
            </Ring>
            <View className="h-32 w-px bg-border" />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} adjustsFontSizeToFit className="text-2xl font-bold tracking-tight">
                {money(s.spent)}
              </Text>
              <Text className="text-sm text-muted-foreground">Spent</Text>
              <View className="my-3 h-px bg-border" />
              <Text numberOfLines={1} adjustsFontSizeToFit className={cn("text-2xl font-bold tracking-tight", s.remaining < 0 && "text-destructive")}>
                {money(Math.abs(s.remaining))}
              </Text>
              <Text className="text-sm text-muted-foreground">{s.remaining < 0 ? "Overspent" : "Left"}</Text>
            </View>
          </View>

          {/* Left today */}
          {s.isCurrent && s.status !== "upcoming" && s.daysLeft > 0 ? (
            <View className={cn("rounded-2xl px-5 py-4", s.leftToday < 0 && "bg-destructive/10")} style={s.leftToday < 0 ? undefined : { backgroundColor: hue.a(0.12) }}>
              <View className="flex-row items-center gap-4">
                {s.leftToday < 0 ? <Icon as={CalendarDays} size={30} strokeWidth={1.8} className="text-destructive" /> : <Icon as={CalendarDays} size={30} strokeWidth={1.8} color={hue.c} />}
                <Text numberOfLines={1} adjustsFontSizeToFit className="min-w-0 flex-1">
                  <Text className={cn("text-2xl font-bold tracking-tight", s.leftToday < 0 && "text-destructive")}>{money(Math.abs(s.leftToday))}</Text>
                  <Text className="text-lg text-muted-foreground"> {s.leftToday < 0 ? "Overspent today" : "Left today"}</Text>
                </Text>
              </View>
              <View className="mt-3 flex-row border-t border-border pt-3">
                {[
                  { k: "Today’s share", v: money(s.todayAllowance), bad: false },
                  { k: "Spent today", v: money(s.spentToday), bad: s.leftToday < 0 },
                  { k: "Days left", v: String(s.daysLeft), bad: false },
                ].map((x) => (
                  <View key={x.k} className="min-w-0 flex-1 items-center">
                    <Text numberOfLines={1} className="text-xs text-muted-foreground">{x.k}</Text>
                    <Text numberOfLines={1} className={cn("mt-0.5 text-sm font-semibold", x.bad && "text-destructive")}>{x.v}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Monthly overview */}
          <View>
            <View className="mb-3 flex-row items-center gap-2">
              <Icon as={ChartColumn} size={20} strokeWidth={2.4} color={hue.c} />
              <Text accessibilityRole="header" className="text-lg font-bold">
                Monthly Overview
              </Text>
            </View>
            <MonthlyOverviewChart series={s.series} limit={s.limit} />
          </View>

          <StatusNote a={s} />

          <MoreNumbers a={s} />

          <View>
            <Text className="mb-3 text-sm font-semibold">Advice</Text>
            <View className="gap-2.5">
              {s.insights.map((i) => (
                <InsightRow key={i.id} insight={i} budget={s} compact />
              ))}
            </View>
          </View>

          <View>
            <Text className="mb-1 text-sm font-semibold">Month by month</Text>
            <Text className="mb-3 text-xs text-muted-foreground">
              Earlier months compared with this budget{s.history.some((h) => h.beforeStart) ? " (faded bars: before the budget started)" : ""}.
            </Text>
            <HistoryChart
              history={s.history}
              current={{ label: s.isCurrent ? `${monthLabel(s.month)}*` : monthLabel(s.month), spent: s.spent, limit: s.limit, over: s.status === "over" }}
            />
            {s.isCurrent ? <Text className="mt-1 text-[12px] text-muted-foreground">* this month so far</Text> : null}
            {s.history.length > 0 ? (
              <View className="mt-3" accessibilityLabel="Spending per month against the budget">
                <View className="flex-row py-1">
                  {["Month", "Budget", "Spent", "Difference"].map((h, i) => (
                    <Text key={h} className={cn("flex-1 text-xs font-medium text-muted-foreground", i > 0 && "text-right")}>
                      {h}
                    </Text>
                  ))}
                </View>
                {[...s.history].reverse().map((h) => (
                  <View key={h.month} className="flex-row border-t border-border py-1.5">
                    <Text className="flex-1 text-xs">{monthLabel(h.month, true)}</Text>
                    <Text className="flex-1 text-right text-xs">{money(h.limit)}</Text>
                    <Text className="flex-1 text-right text-xs">{money(h.spent)}</Text>
                    <Text className={cn("flex-1 text-right text-xs font-medium", h.over ? "text-destructive" : "text-success")}>
                      {h.over ? "+" : "−"}
                      {money(Math.abs(h.spent - h.limit))}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {s.topExpenses.length > 0 ? (
            <View>
              <Text className="mb-2 text-sm font-semibold">Biggest expenses this month</Text>
              <View className="rounded-xl border border-border">
                {s.topExpenses.map((e, i) => (
                  <View key={e.id} className={cn("flex-row items-center justify-between gap-3 px-3 py-2", i > 0 && "border-t border-border")}>
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={1} className="text-sm">
                        {e.particular}
                      </Text>
                      <Text className="text-xs text-muted-foreground">{date(e.expenseDate)}</Text>
                    </View>
                    <Text className="text-sm font-medium">{money(e.amount)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View className="gap-1.5 rounded-xl bg-muted/50 p-3">
            <Line icon={CalendarDays} text={`Started ${date(s.budget.startDate)}`} />
            <Line icon={BellRing} text={`Warns at ${s.budget.alertAt}% used`} />
            <Line icon={Repeat} text={s.budget.rollover ? "Unused money rolls over to next month" : "No rollover: each month starts fresh"} />
            {!s.category ? <Text className="text-xs text-muted-foreground">Counts every expense in every {t.category}.</Text> : null}
            {s.budget.note ? <Text className="text-xs text-foreground/80">{s.budget.note}</Text> : null}
          </View>
        </>
      ) : null}
    </Dialog>
  );
}

/** "You're on track! Only 31% of your food & drinks budget is used this month." and its other states. */
function StatusNote({ a }: { a: BudgetAnalysis }) {
  const { money, date } = useFormat();
  const hue = useBudgetHue(a);
  const what = a.category ? `your ${a.name.toLowerCase()} budget` : "your overall budget";
  const when = a.isCurrent ? "this month" : `in ${monthLabel(a.month, true)}`;
  const note =
    a.status === "over"
      ? { title: "You've overspent", text: `You've spent ${money(-a.remaining)} more than ${what} ${when}.`, bg: "bg-destructive/10", icon: "text-destructive" }
      : a.status === "risk"
        ? { title: "At risk of overspending", text: `At this pace you'll spend ${money(a.projected)}, ${money(a.projected - a.limit)} more than ${what}.`, bg: "bg-warning/10", icon: "text-warning" }
        : a.status === "warning"
          ? { title: "Nearly used", text: `${fmtPct(a.usedPct)} of ${what} is used ${when}, ${money(a.remaining)} left.`, bg: "bg-warning/10", icon: "text-warning" }
          : a.status === "upcoming"
            ? { title: "Starts soon", text: `This budget starts on ${date(a.budget.startDate)}.`, bg: "bg-muted", icon: "text-muted-foreground" }
            : { title: a.isCurrent ? "You're on track!" : "Within budget", text: `Only ${fmtPct(a.usedPct)} of ${what} is used ${when}.`, bg: "", icon: "" };
  // On track: the budget's own colour. Warnings keep their warning colours.
  const own = !note.bg;
  return (
    <View accessibilityRole="summary" className={cn("flex-row items-center gap-4 rounded-2xl px-5 py-4", note.bg)} style={own ? { backgroundColor: hue.a(0.12) } : undefined}>
      {own ? <Icon as={Lightbulb} size={30} strokeWidth={1.8} color={hue.c} /> : <Icon as={Lightbulb} size={30} strokeWidth={1.8} className={note.icon} />}
      <View className="min-w-0 flex-1">
        <Text className="font-bold">{note.title}</Text>
        <Text className="mt-0.5 text-sm text-muted-foreground">{note.text}</Text>
      </View>
    </View>
  );
}

function Line({ icon, text }: { icon: typeof Repeat; text: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <Icon as={icon} size={14} className="text-muted-foreground" />
      <Text className="flex-1 text-xs text-muted-foreground">{text}</Text>
    </View>
  );
}

/**
 * The numbers not already shown above (spent, left and today's share are in the
 * ring and the "Left today" banner): one row each, with an icon.
 */
function MoreNumbers({ a }: { a: BudgetAnalysis }) {
  const { money } = useFormat();
  const hue = useBudgetHue(a);
  const rows: { icon: LucideIcon; label: string; sub: string; value: string; tone?: string }[] = [];
  if (a.prorated || a.carry > 0)
    rows.push({
      icon: Wallet,
      label: "Budget this month",
      sub: a.prorated ? `${a.activeDays} of ${a.totalDays} days (${a.proratePct}%)${a.carry > 0 ? `, incl. ${money(a.carry)} rolled over` : ""}` : `incl. ${money(a.carry)} rolled over`,
      value: money(a.limit),
    });
  if (a.isCurrent && a.status !== "upcoming") {
    const over = a.projected > a.limit;
    rows.push({ icon: Gauge, label: "Projected by month end", sub: over ? `${money(a.projected - a.limit)} more than the budget` : "Within budget at this pace", value: money(a.projected), tone: over ? "text-warning" : "text-success" });
  }
  rows.push({ icon: Activity, label: "Daily average", sub: `Over ${a.elapsedDays} ${a.elapsedDays === 1 ? "day" : "days"}`, value: money(a.dailyAvg) });
  if (a.usual) rows.push({ icon: History, label: "Usual month", sub: "Recent months, weighted", value: money(a.usual) });
  if (a.trendPct !== null) {
    const up = a.trendPct > 0;
    rows.push({
      icon: up ? TrendingUp : TrendingDown,
      label: "Trend",
      sub: up ? "Spending more each month" : a.trendPct < 0 ? "Spending less each month" : "Steady",
      value: `${up ? "+" : ""}${Math.round(a.trendPct)}% / month`,
      tone: a.trendPct >= 8 ? "text-warning" : a.trendPct <= -8 ? "text-success" : undefined,
    });
  }
  return (
    <View>
      <Text accessibilityRole="header" className="mb-3 text-sm font-semibold">
        More numbers
      </Text>
      <View className="overflow-hidden rounded-2xl border border-border bg-card">
        {rows.map((r, i) => (
          <View key={r.label} accessible accessibilityLabel={`${r.label}: ${r.value}. ${r.sub}`} className={cn("min-w-0 flex-row items-center gap-3 px-3.5 py-3", i > 0 && "border-t border-border")}>
            <View className="h-9 w-9 items-center justify-center rounded-xl" style={{ backgroundColor: hue.a(0.12) }}>
              <Icon as={r.icon} size={18} strokeWidth={2} color={hue.c} />
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-sm font-medium">
                {r.label}
              </Text>
              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                {r.sub}
              </Text>
            </View>
            <Text numberOfLines={1} className={cn("shrink-0 text-right text-[15px] font-semibold", r.tone)}>
              {r.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
