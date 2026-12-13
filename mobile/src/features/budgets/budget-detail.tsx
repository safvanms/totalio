import * as React from "react";
import { Pressable, View } from "react-native";
import { BellRing, CalendarDays, Pencil, Repeat, Trash2 } from "lucide-react-native";
import { Button, Dialog, Icon, Text, toast } from "~/components/ui";
import { useSaveBudget } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { errorMessage } from "~/lib/api";
import { cn } from "~/lib/utils";
import { monthLabel, type BudgetAnalysis, type Insight } from "@/lib/budget";
import { BudgetIcon, fmtPct, StatusChip, TONE } from "./budget-ui";
import { HistoryChart, PaceChart } from "./budget-charts";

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
        <Text className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{insight.text}</Text>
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

  return (
    <Dialog
      open={!!a}
      onOpenChange={(o) => !o && onClose()}
      size="full"
      bodyClassName="gap-6 pb-6"
      title={
        s ? (
          <View className="flex-row items-center gap-3">
            <BudgetIcon a={s} size="lg" />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-lg font-semibold tracking-tight">
                {s.name}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {monthLabel(s.month, true)} · {money(s.budget.amount)} a month
              </Text>
            </View>
          </View>
        ) : undefined
      }
    >
      {s ? (
        <>
          <View className="flex-row flex-wrap items-center gap-2">
            <StatusChip status={s.status} className="self-center" />
            <Button size="xs" variant="outline" icon={Pencil} onPress={() => onEdit(s)}>
              Edit
            </Button>
            <Button size="xs" variant="ghost" icon={Trash2} textClassName="text-destructive" onPress={() => onDelete(s)}>
              Delete
            </Button>
          </View>

          <View className="flex-row flex-wrap justify-between gap-y-2.5">
            <Stat label="Budget this month" value={money(s.limit)} sub={s.prorated ? `${s.activeDays}/${s.totalDays} days (${s.proratePct}%)` : s.carry > 0 ? `incl. ${money(s.carry)} rolled over` : "full month"} />
            <Stat label="Spent" value={money(s.spent)} sub={`${fmtPct(s.usedPct)} used`} tone={s.status === "over" ? "text-destructive" : undefined} />
            <Stat label={s.remaining < 0 ? "Overspent" : "Left"} value={money(Math.abs(s.remaining))} tone={s.remaining < 0 ? "text-destructive" : "text-success"} />
            {s.isCurrent && <Stat label="Safe per day" value={money(s.safeDaily)} sub={`${s.daysLeft} days left`} />}
            {s.isCurrent && (
              <Stat
                label="Projected"
                value={money(s.projected)}
                sub={s.projected > s.limit ? `${money(s.projected - s.limit)} more than budget` : "within budget"}
                tone={s.projected > s.limit ? "text-warning" : undefined}
              />
            )}
            <Stat label="Daily average" value={money(s.dailyAvg)} sub={`over ${s.elapsedDays} days`} />
            {s.usual !== null && <Stat label="Usual month" value={money(s.usual)} sub="recent months, weighted" />}
            {s.trendPct !== null && (
              <Stat
                label="Trend"
                value={`${s.trendPct > 0 ? "+" : ""}${Math.round(s.trendPct)}%`}
                sub="per month"
                tone={s.trendPct >= 8 ? "text-warning" : s.trendPct <= -8 ? "text-success" : undefined}
              />
            )}
          </View>

          <View>
            <Text className="mb-1 text-sm font-semibold">Spending pace</Text>
            <Text className="mb-3 text-xs text-muted-foreground">
              {s.isCurrent ? "Day by day this month. Staying under the even-pace line means you'll finish within budget." : "Day by day through the month."}
            </Text>
            <PaceChart series={s.series} limit={s.limit} projected={s.projected} />
          </View>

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
            {s.isCurrent ? <Text className="mt-1 text-[11px] text-muted-foreground">* this month so far</Text> : null}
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

function Line({ icon, text }: { icon: typeof Repeat; text: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <Icon as={icon} size={14} className="text-muted-foreground" />
      <Text className="flex-1 text-xs text-muted-foreground">{text}</Text>
    </View>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <View className="min-w-0 rounded-xl border border-border p-2.5" style={{ width: "48.5%" }}>
      <Text numberOfLines={1} className="text-[11px] font-medium text-muted-foreground">
        {label}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-0.5 text-[15px] font-semibold", tone)}>
        {value}
      </Text>
      {sub ? (
        <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}
