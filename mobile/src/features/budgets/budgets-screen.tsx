import * as React from "react";
import { Pressable, View } from "react-native";
import { ChevronLeft, ChevronRight, ListFilter, MoreHorizontal, Pencil, PiggyBank, Plus, Trash2, Wallet, X } from "lucide-react-native";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Icon, Select, Skeleton, Text, confirm, toast } from "~/components/ui";
import { CardSkeleton, EmptyState, ErrorState, PageHeader } from "~/components/shared/common";
import { Screen } from "~/components/layout/screen";
import { useDeleteBudget } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { addMonths, monthLabel, monthOf, type BudgetAnalysis, type BudgetOverview, type BudgetStatus, type MonthKey } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { ActionSheet } from "~/features/cash/kit";
import { BudgetBar, BudgetIcon, budgetHeadline, fmtPct, LeftAmount, STATUS, TipIcon, useBudgetOverview } from "./budget-ui";
import { OverviewChart } from "./budget-charts";
import { TodayCard } from "./budget-today";
import { BudgetDetailSheet, InsightRow } from "./budget-detail";

type Filter = "all" | "attention" | BudgetStatus;
type Sort = "attention" | "used" | "left" | "amount" | "name";

const ATTENTION: BudgetStatus[] = ["over", "risk", "warning"];

/** The website's /budgets page. */
export function BudgetsScreen() {
  const [picked, setPicked] = React.useState<MonthKey | null>(null);
  const currentMonth = monthOf(todayKey());
  const month = picked ?? currentMonth;
  const { overview, loading, error, refetch, earliest } = useBudgetOverview(month);
  const openBudget = useDialogs((s) => s.openBudget);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<Filter>("all");
  const del = useDeleteBudget();
  const { money } = useFormat();

  const minMonth = earliest.slice(0, 7);
  const all = React.useMemo(() => (overview ? [...(overview.overall ? [overview.overall] : []), ...overview.items] : []), [overview]);
  const detail = all.find((a) => a.budget.id === detailId) ?? null;
  const isCurrent = month === currentMonth;

  const remove = async (a: BudgetAnalysis) => {
    const ok = await confirm({
      title: "Delete this budget?",
      message: `The ${money(a.budget.amount)} monthly budget for ${a.name} will be removed. Your expenses stay as they are.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await del.mutateAsync(a.budget.id);
    toast.success("Budget deleted");
    if (detailId === a.budget.id) setDetailId(null);
  };

  const header = (
    <PageHeader
      title="Budgets"
      description="How much you have left this month, which budgets need attention, and what to do about it."
      actions={
        <Button size="sm" icon={Plus} onPress={() => openBudget()}>
          Add budget
        </Button>
      }
    >
      <MonthNav month={month} min={minMonth} max={currentMonth} onChange={(m) => setPicked(m === currentMonth ? null : m)} />
    </PageHeader>
  );

  let body: React.ReactNode;
  if (error) body = <ErrorState error={error} onRetry={refetch} />;
  else if (loading || !overview) body = <BudgetSkeleton />;
  else if (!all.length)
    body = (
      <>
        <Card>
          <EmptyState
            icon={PiggyBank}
            title="No budgets yet"
            description="Pick a category and a monthly amount. Totalio tracks your pace each day, warns you before you overspend, and compares every month with the ones before."
            action={
              <Button icon={Plus} onPress={() => openBudget()}>
                Set your first budget
              </Button>
            }
          />
        </Card>
        {overview.suggestions.length > 0 && <SuggestionsCard overview={overview} className="mt-5" />}
      </>
    );
  else
    body = (
      <View className="gap-4">
        {/* 1. Where you stand */}
        <SummaryCard overview={overview} month={month} isCurrent={isCurrent} onOpenOverall={overview.overall ? () => setDetailId(overview.overall!.budget.id) : undefined} />
        <StatusPanel overview={overview} filter={filter} onFilter={setFilter} />
        {/* Today: what each budget allows today */}
        {isCurrent && <TodayCard overview={overview} />}
        {/* 2. Every budget */}
        <BudgetList items={overview.items} filter={filter} onFilter={setFilter} isCurrent={isCurrent} onOpen={setDetailId} onDelete={remove} onAdd={() => openBudget()} />
        {/* 3. What to do */}
        <AdviceCard overview={overview} onOpen={setDetailId} />
        {overview.suggestions.length > 0 && <SuggestionsCard overview={overview} />}
        {/* 4. Month by month */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Budgeted vs spent</CardTitle>
            <CardDescription>Your category budgets added up, month by month{isCurrent ? " (this month so far)" : ""}</CardDescription>
          </CardHeader>
          <CardContent>
            <OverviewChart data={overview.trend} />
          </CardContent>
        </Card>
      </View>
    );

  return (
    <Screen tabs={false}>
      {header}
      {body}
      <BudgetDetailSheet
        a={detail}
        onClose={() => setDetailId(null)}
        onEdit={(a) => {
          // One sheet at a time: close the details, then open the form.
          setDetailId(null);
          setTimeout(() => openBudget({ budget: a.budget }), 320);
        }}
        onDelete={remove}
      />
    </Screen>
  );
}

/* Month switcher ------------------------------------------------------------ */

function MonthNav({ month, min, max, onChange }: { month: MonthKey; min: MonthKey; max: MonthKey; onChange: (m: MonthKey) => void }) {
  return (
    <View className="flex-row items-center gap-1 self-start rounded-lg border border-border bg-card p-0.5">
      <Button variant="ghost" size="icon-sm" icon={ChevronLeft} accessibilityLabel="Previous month" disabled={month <= min} onPress={() => onChange(addMonths(month, -1))} />
      <Text accessibilityLiveRegion="polite" className="min-w-[7.5rem] text-center text-sm font-medium">
        {monthLabel(month, true)}
        {month === max ? <Text className="text-xs font-normal text-muted-foreground"> · now</Text> : null}
      </Text>
      <Button variant="ghost" size="icon-sm" icon={ChevronRight} accessibilityLabel="Next month" disabled={month >= max} onPress={() => onChange(addMonths(month, 1))} />
    </View>
  );
}

/* Summary ------------------------------------------------------------------- */

const TILE = {
  spent: { box: "bg-orange-100 dark:bg-orange-500/15", label: "text-orange-600 dark:text-orange-300", blob: "bg-orange-200/70 dark:bg-orange-400/15" },
  left: { box: "bg-amber-100 dark:bg-amber-400/15", label: "text-amber-700 dark:text-amber-300", blob: "bg-amber-200/80 dark:bg-amber-300/15" },
  over: { box: "bg-red-100 dark:bg-red-500/15", label: "text-red-600 dark:text-red-300", blob: "bg-red-200/70 dark:bg-red-400/15" },
} as const;

function SummaryTile({ label, value, tone }: { label: string; value: string; tone: keyof typeof TILE }) {
  const t = TILE[tone];
  return (
    <View className={cn("min-w-0 flex-1 overflow-hidden rounded-2xl p-3.5", t.box)}>
      <View pointerEvents="none" className={cn("absolute -bottom-10 -right-8 h-28 w-28 rounded-full", t.blob)} />
      <View pointerEvents="none" className={cn("absolute -bottom-4 -right-2 h-16 w-16 rounded-full opacity-70", t.blob)} />
      <Text className={cn("text-sm font-semibold", t.label)}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit className="mt-1.5 text-xl font-semibold tracking-tight">
        {value}
      </Text>
    </View>
  );
}

function SummaryCard({ overview, month, isCurrent, onOpenOverall }: { overview: BudgetOverview; month: MonthKey; isCurrent: boolean; onOpenOverall?: () => void }) {
  const { money } = useFormat();
  const h = budgetHeadline(overview);
  const over = h.remaining < 0;
  const projectedOver = isCurrent && !over && h.projected > h.limit;
  const fill = Number.isFinite(h.usedPct) ? Math.min(100, Math.max(0, h.usedPct)) : 100;
  // The website stretches a green → amber → orange (over: amber → red) gradient over the track; the fill takes the colour where it ends.
  const fillColor = over ? "#dc2626" : fill >= 85 ? "#f97316" : fill >= 50 ? "#fbbf24" : "#22c55e";

  return (
    <Card className="min-w-0 gap-4 p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-medium text-muted-foreground">
            Total budget · {monthLabel(month, true)}
            {h.head ? <Text className="text-xs text-muted-foreground"> (overall)</Text> : null}
          </Text>
          <Text numberOfLines={1} adjustsFontSizeToFit className="mt-1 text-3xl font-semibold tracking-tight">
            {money(h.limit)}
          </Text>
        </View>
        <View className="items-end gap-2">
          <View className="h-11 w-11 items-center justify-center rounded-full bg-amber-400 dark:bg-amber-500">
            <Icon as={Wallet} size={20} color="#ffffff" />
          </View>
          {onOpenOverall ? (
            <Pressable hitSlop={8} onPress={onOpenOverall} className="flex-row items-center">
              <Text className="text-xs font-medium text-primary">Details</Text>
              <Icon as={ChevronRight} size={14} className="text-primary" />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View className="flex-row gap-3">
        <SummaryTile label="Spent" value={money(h.spent)} tone="spent" />
        <SummaryTile label={over ? "Overspent" : "Remaining"} value={money(Math.abs(h.remaining))} tone={over ? "over" : "left"} />
      </View>

      <View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Share of the budget spent"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(fill) }}
          className="h-3 w-full overflow-hidden rounded-full bg-sky-100 dark:bg-sky-400/15"
        >
          <View className="h-full rounded-full" style={{ width: `${fill}%`, backgroundColor: fillColor }} />
        </View>
        <Text className="mt-2 text-center text-sm text-muted-foreground">
          <Text className={cn("text-sm font-semibold", over ? "text-destructive" : "text-foreground")}>{fmtPct(h.usedPct)}</Text> of budget spent
        </Text>
        {isCurrent ? (
          <Text className={cn("mt-1 text-center text-xs", over ? "text-destructive" : projectedOver ? "text-warning" : "text-muted-foreground")}>
            {over
              ? "You've spent more than this month's budget"
              : projectedOver
                ? `At this pace you'll spend ${money(h.projected)}, ${money(h.projected - h.limit)} more than the budget`
                : `You can spend ${money(h.safeDaily)} a day for the ${h.daysLeft} ${h.daysLeft === 1 ? "day" : "days"} left`}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

/** Counts per status; each row filters the list below. */
function StatusPanel({ overview, filter, onFilter }: { overview: BudgetOverview; filter: Filter; onFilter: (f: Filter) => void }) {
  const c = overview.counts;
  const total = c.over + c.risk + c.warning + c.ok;
  const rows = (["over", "risk", "warning", "ok", "upcoming"] as const).filter((s) => c[s] > 0);
  const health = overview.health;
  const word = health === null ? null : health >= 80 ? "Healthy" : health >= 50 ? "Needs attention" : "Off track";
  const tone = health === null ? "" : health >= 80 ? "text-success" : health >= 50 ? "text-warning" : "text-destructive";
  return (
    <Card className="min-w-0 p-4">
      <View className="flex-row items-baseline justify-between gap-2">
        <Text accessibilityRole="header" className="text-sm font-semibold">
          Status of your budgets
        </Text>
        {health !== null ? (
          <Text className={cn("text-xs font-semibold", tone)}>
            {health}/100 · {word}
          </Text>
        ) : null}
      </View>
      {total > 0 ? (
        <View className="mt-3 h-2.5 w-full flex-row gap-0.5 overflow-hidden rounded-full">
          {(["over", "risk", "warning", "ok"] as const).map((s) => (c[s] ? <View key={s} className={STATUS[s].bar} style={{ width: `${(c[s] / total) * 100}%` }} /> : null))}
        </View>
      ) : null}
      <View className="mt-3 gap-1">
        {rows.map((s) => {
          const S = STATUS[s];
          const active = filter === s;
          return (
            <Pressable
              key={s}
              onPress={() => onFilter(active ? "all" : s)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              className={cn("flex-row items-center gap-2.5 rounded-lg px-2.5 py-2 active:bg-muted", active && "border border-border bg-muted")}
            >
              <View className={cn("h-7 w-7 items-center justify-center rounded-lg", S.chip)}>
                <Icon as={S.icon} size={14} className={S.text} />
              </View>
              <Text numberOfLines={1} className="min-w-0 flex-1 text-sm">
                {S.label}
              </Text>
              <Text className="text-sm font-semibold">{c[s]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text className="pt-3 text-[11px] text-muted-foreground">Tap a status to show only those budgets.</Text>
    </Card>
  );
}

/* Budget list ------------------------------------------------------------------- */

const STATUS_ORDER: Record<BudgetStatus, number> = { over: 0, risk: 1, warning: 2, ok: 3, upcoming: 4 };

function sortItems(items: BudgetAnalysis[], sort: Sort) {
  const by: Record<Sort, (x: BudgetAnalysis, y: BudgetAnalysis) => number> = {
    attention: (x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || y.usedPct - x.usedPct,
    used: (x, y) => y.usedPct - x.usedPct,
    left: (x, y) => x.remaining - y.remaining,
    amount: (x, y) => y.limit - x.limit,
    name: (x, y) => x.name.localeCompare(y.name),
  };
  return [...items].sort((x, y) => by[sort](x, y) || x.name.localeCompare(y.name));
}

const SORTS: { value: Sort; label: string }[] = [
  { value: "attention", label: "Needs attention first" },
  { value: "used", label: "Most used (%)" },
  { value: "left", label: "Least left" },
  { value: "amount", label: "Biggest budget" },
  { value: "name", label: "Name (A–Z)" },
];

function BudgetList({
  items,
  filter,
  onFilter,
  isCurrent,
  onOpen,
  onDelete,
  onAdd,
}: {
  items: BudgetAnalysis[];
  filter: Filter;
  onFilter: (f: Filter) => void;
  isCurrent: boolean;
  onOpen: (id: string) => void;
  onDelete: (a: BudgetAnalysis) => void;
  onAdd: () => void;
}) {
  const [sort, setSort] = React.useState<Sort>("attention");
  const [menu, setMenu] = React.useState<BudgetAnalysis | null>(null);
  const openBudget = useDialogs((s) => s.openBudget);
  const t = useTerms();
  const attention = items.filter((a) => ATTENTION.includes(a.status)).length;
  const shown = sortItems(
    items.filter((a) => (filter === "all" ? true : filter === "attention" ? ATTENTION.includes(a.status) : a.status === filter)),
    sort,
  );
  const filterLabel = filter === "all" || filter === "attention" ? null : STATUS[filter].label;

  return (
    <Card className="min-w-0 overflow-hidden">
      <View className="gap-3 border-b border-border px-4 py-3">
        <View>
          <Text className="text-base font-semibold">
            {t.Category} budgets <Text className="text-sm font-normal text-muted-foreground">{items.length}</Text>
          </Text>
          <Text className="text-xs text-muted-foreground">{isCurrent ? "This month so far. Tap a budget for its charts and advice." : "Tap a budget for its charts and advice."}</Text>
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          {filterLabel ? (
            <Pressable onPress={() => onFilter("all")} accessibilityLabel="Clear filter" className="h-9 flex-row items-center gap-1.5 rounded-lg bg-muted px-2.5">
              <Text className="text-xs font-medium">{filterLabel}</Text>
              <Icon as={X} size={12} className="text-foreground" />
            </Pressable>
          ) : (
            <View accessibilityRole="radiogroup" className="flex-row items-center gap-0.5 rounded-lg bg-muted p-0.5">
              {(
                [
                  { v: "all", label: "All" },
                  { v: "attention", label: `Needs attention${attention ? ` (${attention})` : ""}` },
                ] as const
              ).map((o) => (
                <Pressable
                  key={o.v}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: filter === o.v }}
                  onPress={() => onFilter(o.v)}
                  className={cn("h-8 justify-center rounded-md px-2.5", filter === o.v ? "bg-card shadow-sm" : "shadow-none")}
                >
                  <Text className={cn("text-xs font-medium", filter === o.v ? "text-foreground" : "text-muted-foreground")}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View className="min-w-[10.5rem] flex-1">
            <Select
              title="Sort budgets"
              value={sort}
              onChange={setSort}
              options={SORTS}
              className="h-9"
              renderValue={(o) => (
                <>
                  <Icon as={ListFilter} size={14} className="text-muted-foreground" />
                  <Text numberOfLines={1} className="flex-1 text-xs">
                    {o.label}
                  </Text>
                </>
              )}
            />
          </View>
        </View>
      </View>

      {shown.length ? (
        <View>
          {shown.map((a, i) => (
            <BudgetRow key={a.budget.id} a={a} first={i === 0} onOpen={() => onOpen(a.budget.id)} onMenu={() => setMenu(a)} />
          ))}
        </View>
      ) : (
        <View className="flex-row flex-wrap justify-center px-5 py-8">
          <Text className="text-center text-sm text-muted-foreground">{items.length ? "No budgets match this filter. " : `No ${t.category} budgets yet.`}</Text>
          {items.length > 0 ? (
            <Pressable onPress={() => onFilter("all")} hitSlop={6}>
              <Text className="text-sm font-medium text-primary">Show all</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      <Pressable onPress={onAdd} className="flex-row items-center justify-center gap-2 border-t border-border px-4 py-3 active:bg-primary/5">
        <Icon as={Plus} size={16} className="text-muted-foreground" />
        <Text className="text-sm font-medium text-muted-foreground">Add a budget</Text>
      </Pressable>

      <ActionSheet
        open={!!menu}
        onOpenChange={(o) => !o && setMenu(null)}
        title={menu?.name}
        actions={
          menu
            ? [
                { label: "Details", icon: ChevronRight, onPress: () => onOpen(menu.budget.id) },
                { label: "Edit", icon: Pencil, onPress: () => openBudget({ budget: menu.budget }) },
                { label: "Delete", icon: Trash2, destructive: true, onPress: () => onDelete(menu) },
              ]
            : []
        }
      />
    </Card>
  );
}

function BudgetRow({ a, first, onOpen, onMenu }: { a: BudgetAnalysis; first: boolean; onOpen: () => void; onMenu: () => void }) {
  const { money } = useFormat();
  const S = STATUS[a.status];
  const pace = a.isCurrent && a.activeDays ? (a.elapsedDays / a.activeDays) * 100 : null;
  const upcoming = a.status === "upcoming";
  const projectedOver = a.isCurrent && !upcoming && a.projected > a.limit;
  return (
    <Pressable
      onPress={onOpen}
      onLongPress={onMenu}
      accessibilityRole="button"
      accessibilityLabel={`${a.name}, ${S.label}`}
      className={cn("px-4 py-3.5 active:bg-muted/40", !first && "border-t border-border")}
    >
      <View className="min-w-0 flex-row items-center gap-3">
        <BudgetIcon a={a} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="font-semibold">
            {a.name}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {money(a.budget.amount)}/month
            {a.prorated ? ` · ${a.proratePct}% this month` : ""}
            {a.carry > 0 ? ` · +${money(a.carry, true)} rolled over` : ""}
          </Text>
        </View>
        {!upcoming && <LeftAmount remaining={a.remaining} className="text-sm" />}
        <Pressable hitSlop={10} onPress={onMenu} accessibilityLabel={`Actions for ${a.name}`} className="h-8 w-8 items-center justify-center rounded-lg active:bg-accent">
          <Icon as={MoreHorizontal} size={18} className="text-muted-foreground" />
        </Pressable>
      </View>
      <View className="mt-2.5 min-w-0">
        <BudgetBar usedPct={a.usedPct} pacePct={pace} status={a.status} label={`${a.name}: share of budget used`} />
        <View className="mt-1.5 flex-row items-center justify-between gap-2">
          <Text numberOfLines={1} className="flex-1 text-xs text-muted-foreground">
            {upcoming ? "Hasn't started yet" : `${money(a.spent)} of ${money(a.limit)}`}
          </Text>
          <View className="flex-row items-center gap-1">
            <Icon as={S.icon} size={12} className={S.text} />
            <Text className={cn("text-xs font-semibold", S.text)}>
              {fmtPct(a.usedPct)}
              <Text className={cn("text-xs font-medium", S.text)}> · {S.label}</Text>
            </Text>
          </View>
        </View>
        {a.isCurrent && !upcoming ? (
          <Text className={cn("mt-1 text-xs", projectedOver ? "text-warning" : "text-muted-foreground")}>
            {a.remaining > 0 ? `${money(a.safeDaily)}/day for ${a.daysLeft} ${a.daysLeft === 1 ? "day" : "days"}` : "Nothing left to spend"}
            {" · "}
            {projectedOver ? `heading for ${money(a.projected)}` : `on course for ${money(a.projected)}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/* Advice ---------------------------------------------------------------------- */

const TONE_RANK = { critical: 0, warning: 1, info: 2, good: 3 } as const;

function AdviceCard({ overview, onOpen }: { overview: BudgetOverview; onOpen: (id: string) => void }) {
  const all = [...(overview.overall ? [overview.overall] : []), ...overview.items];
  // The most important tip from each budget, worst first; plus page-wide notices.
  const tips = all
    .flatMap((a) =>
      a.insights
        .filter((i) => i.tone !== "info" || i.action)
        .slice(0, 1)
        .map((i) => ({ a, i })),
    )
    .sort((x, y) => TONE_RANK[x.i.tone] - TONE_RANK[y.i.tone]);
  const shown = tips.slice(0, 4);
  return (
    <Card className="min-w-0">
      <CardHeader>
        <View className="flex-row items-center gap-2">
          <Icon as={TipIcon} size={16} className="text-primary" />
          <CardTitle>What to do</CardTitle>
        </View>
        <CardDescription>The most useful advice from each budget, most urgent first</CardDescription>
      </CardHeader>
      <CardContent className="gap-2.5">
        {overview.notices.map((n) => (
          <InsightRow key={n.id} insight={n} />
        ))}
        {shown.map(({ a, i }) => (
          <InsightRow key={`${a.budget.id}-${i.id}`} insight={i} budget={a} onOpen={() => onOpen(a.budget.id)} />
        ))}
        {!shown.length && !overview.notices.length ? <Text className="text-sm text-muted-foreground">All quiet. Advice appears here as the month goes on.</Text> : null}
        {tips.length > shown.length ? <Text className="text-xs text-muted-foreground">Open a budget to see all of its advice.</Text> : null}
      </CardContent>
    </Card>
  );
}

/* Suggestions ----------------------------------------------------------------------- */

function SuggestionsCard({ overview, className }: { overview: BudgetOverview; className?: string }) {
  const { money } = useFormat();
  const openBudget = useDialogs((s) => s.openBudget);
  const t = useTerms();
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle>Suggested budgets</CardTitle>
        <CardDescription>{t.Categories} you spend on regularly without a budget</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {overview.suggestions.map((s) => (
          <View key={s.category.id} className="flex-row items-center gap-3 rounded-xl border border-border p-2.5">
            <BudgetIcon a={{ category: s.category }} />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-sm font-medium">
                {s.category.name}
              </Text>
              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                usually {money(s.usual)} a month
              </Text>
            </View>
            <Button size="xs" variant="outline" icon={Plus} onPress={() => openBudget({ preset: { categoryId: s.category.id, amount: s.suggested } })}>
              {money(s.suggested, true)}
            </Button>
          </View>
        ))}
      </CardContent>
    </Card>
  );
}

/* Loading --------------------------------------------------------------------------- */

function BudgetSkeleton() {
  return (
    <View className="gap-4">
      <Card className="p-5">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-3 h-9 w-1/2" />
        <Skeleton className="mt-4 h-3.5 w-full rounded-full" />
        <View className="mt-4 flex-row gap-2.5">
          <Skeleton className="h-16 flex-1 rounded-xl" />
          <Skeleton className="h-16 flex-1 rounded-xl" />
        </View>
      </Card>
      <CardSkeleton lines={4} />
      <Card>
        {Array.from({ length: 4 }).map((_, i) => (
          <View key={i} className={cn("flex-row items-center gap-3 p-4", i > 0 && "border-t border-border")}>
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="ml-auto h-2.5 w-1/3 rounded-full" />
          </View>
        ))}
      </Card>
    </View>
  );
}
