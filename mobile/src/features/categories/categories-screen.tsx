import * as React from "react";
import { Pressable, View } from "react-native";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Calculator, Check, ChevronDown, Plus, Search, Shapes, SlidersHorizontal, X } from "lucide-react-native";
import { categoryStats, type CategoryStat } from "@/lib/analytics";
import { describeRange } from "@/lib/dates";
import { formulaToString } from "@/lib/formula";
import type { Category } from "@/lib/types";
import { Badge, Button, Card, Dialog, Icon, Input, Segmented, Skeleton, Text } from "~/components/ui";
import { CategoryIcon, EmptyState, ErrorState, PageHeader } from "~/components/shared/common";
import { DateRangeFilter } from "~/components/shared/date-range-filter";
import { Screen } from "~/components/layout/screen";
import { useCategories, useExpensePoints } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { periodWords } from "~/lib/period";
import { useFormat, useSettings } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn, formatPercent, pluralize } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { CategoryActions, openCategoryDetail } from "./category-actions";
import { Motion } from "~/components/ui/motion";

export type SortKey = "code" | "name" | "total" | "count" | "createdAt";
export type TypeFilter = "all" | "NORMAL" | "CALCULATED";

export const SORTS: { value: SortKey; label: string }[] = [
  { value: "code", label: "Code" },
  { value: "name", label: "Name" },
  { value: "total", label: "Total amount" },
  { value: "count", label: "Entries" },
  { value: "createdAt", label: "Date created" },
];

/** The Categories tab (the website's /categories): search, type tabs, sort & period, one card per category. */
export function CategoriesScreen() {
  const { data: categories, isLoading, error, refetch } = useCategories();
  const { state: rangeState, range, setState: setRange } = useDateRange("categories");
  // The range in words ("this month", "last month"…) for empty charts and lists.
  const period = periodWords(rangeState, range);
  const { data: points = [], isFetching } = useExpensePoints(range);
  const { dateFormat } = useFormat();
  const settings = useSettings();
  const openCategory = useDialogs((s) => s.openCategory);
  const t = useTerms();

  const [q, setQ] = React.useState("");
  const [type, setType] = React.useState<TypeFilter>("all");
  const [sort, setSort] = React.useState<SortKey>("code");
  const [asc, setAsc] = React.useState(true);
  const [sheet, setSheet] = React.useState(false);
  const [newMenu, setNewMenu] = React.useState(false);

  const all = React.useMemo(() => categories ?? [], [categories]);
  const byId = React.useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
  const stats = React.useMemo(() => categoryStats(all, points), [all, points]);

  const rows = React.useMemo(() => {
    const s = q.trim().toLowerCase();
    const filtered = stats.filter(
      (r) =>
        (type === "all" || r.category.type === type) &&
        (!s || r.category.name.toLowerCase().includes(s) || r.category.code.toLowerCase().includes(s) || (r.category.description ?? "").toLowerCase().includes(s)),
    );
    const num = (code: string) => Number(code.replace(/\D/g, "")) || 0;
    const cmp = (a: CategoryStat, b: CategoryStat) => {
      switch (sort) {
        case "code":
          return num(a.category.code) - num(b.category.code);
        case "name":
          return a.category.name.localeCompare(b.category.name);
        case "total":
          return a.total - b.total;
        case "count":
          return a.count - b.count;
        case "createdAt":
          return a.category.createdAt.localeCompare(b.category.createdAt);
      }
    };
    return filtered.sort((a, b) => (asc ? cmp(a, b) : -cmp(a, b)));
  }, [stats, q, type, sort, asc]);

  const normalCount = all.filter((c) => c.type === "NORMAL").length;
  const counts = { all: all.length, NORMAL: normalCount, CALCULATED: all.length - normalCount };
  const periodLabel = describeRange(range, dateFormat).toLowerCase() === "all time" ? "all time" : describeRange(range, dateFormat);
  const sortLabel = SORTS.find((x) => x.value === sort)?.label.toLowerCase() ?? sort;
  const changed = (sort !== "code" ? 1 : 0) + (!asc ? 1 : 0) + (rangeState.preset !== settings.dashboard.defaultRange ? 1 : 0);

  const pick = (kind: "NORMAL" | "CALCULATED") => {
    setNewMenu(false);
    setTimeout(() => openCategory({ type: kind }), 250);
  };

  const header = (
    <View>
      <PageHeader
        title={t.Categories}
        actions={
          <Button icon={Plus} onPress={() => setNewMenu(true)}>
            <View className="flex-row items-center gap-1.5">
              <Text className="text-[15px] font-medium text-primary-foreground">New</Text>
              <Icon as={ChevronDown} size={14} className="text-primary-foreground/70" />
            </View>
          </Button>
        }
      >
        {all.length > 0 && (
          <View className="gap-2.5">
            <View className="flex-row items-center gap-2">
              <View className="min-w-0 flex-1 justify-center">
                <View className="absolute left-3 z-10">
                  <Icon as={Search} size={16} className="text-muted-foreground" />
                </View>
                <Input
                  value={q}
                  onChangeText={setQ}
                  placeholder="Search name or code"
                  className="pl-9 pr-9"
                  accessibilityLabel={`Search ${t.categories}`}
                  autoCorrect={false}
                  autoCapitalize="none"
                  returnKeyType="search"
                />
                {q ? (
                  <Pressable accessibilityLabel="Clear search" onPress={() => setQ("")} hitSlop={6} className="absolute right-2 h-7 w-7 items-center justify-center rounded-md">
                    <Icon as={X} size={16} className="text-muted-foreground" />
                  </Pressable>
                ) : null}
              </View>
              <View>
                <Button variant="outline" size="icon" icon={SlidersHorizontal} accessibilityLabel={`Sort and period${changed ? ` (${changed} changed)` : ""}`} onPress={() => setSheet(true)} />
                {changed > 0 && (
                  <View pointerEvents="none" className="absolute -right-1 -top-1 h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1">
                    <Text className="text-[11px] font-semibold text-primary-foreground">{changed}</Text>
                  </View>
                )}
              </View>
            </View>
            <Segmented
              value={type}
              onChange={setType}
              options={[
                { value: "all", label: `All ${counts.all}` },
                { value: "NORMAL", label: `${t.business ? "Ledgers" : "Normal"} ${counts.NORMAL}` },
                { value: "CALCULATED", label: `${"Grouped"} ${counts.CALCULATED}` },
              ]}
            />
          </View>
        )}
      </PageHeader>
      {!isLoading && !error && all.length > 0 && rows.length > 0 && (
        <Text className="mb-3 text-sm text-muted-foreground">
          <Text className="text-sm font-medium text-foreground">{pluralize(rows.length, t.category, t.categories)}</Text> · totals for {periodLabel} · by {sortLabel} {asc ? "↑" : "↓"}
        </Text>
      )}
    </View>
  );

  const body = isLoading ? (
    <View className="gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-48 rounded-xl" />
      ))}
    </View>
  ) : error ? (
    <ErrorState error={error} onRetry={() => refetch()} />
  ) : all.length === 0 ? (
    <Card>
      <EmptyState
        icon={Shapes}
        title={`No ${t.categories} yet`}
        description={
          t.business ? "Start with ledgers like Rent, Electricity, Staff salaries or Raw materials." : "Start with categories like Train Tickets, Bus Tickets or Food Expenses."
        }
        action={
          <Button icon={Plus} onPress={() => openCategory({ type: "NORMAL" })}>
            {`Create your first ${t.category}`}
          </Button>
        }
      />
    </Card>
  ) : (
    <Card>
      <EmptyState compact icon={Search} title={`No ${t.categories} match`} description="Try a different search or type filter." />
    </Card>
  );

  return (
    <View className="flex-1">
      {/* A plain scroll view: a person has tens of categories, and FlashList v2 looped
          re-measuring this header (search box + tabs) without ever drawing. */}
      <Screen period={period}>
        {header}
        {isLoading || error || rows.length === 0 ? (
          body
        ) : (
          <View className="gap-4">
            {rows.map((r) => (
              <Motion key={r.category.id}><CategoryCard stat={r} byId={byId} all={all} dim={isFetching} /></Motion>
            ))}
          </View>
        )}
      </Screen>

      {/* "New": both kinds (the website's phone dropdown) */}
      <Dialog open={newMenu} onOpenChange={setNewMenu} size="sm" title={`New ${t.category}`}>
        {/* Two choices side by side, each a card with an icon, a name and what it's for. */}
        <View className="flex-row gap-3 pb-3">
          <NewKind icon={Plus} title={t.Category} hint="Record spending in it" onPress={() => pick("NORMAL")} />
          <NewKind
            icon={Calculator}
            title={t.Calculated}
            hint={normalCount ? `Adds up ${t.categories} with a formula` : `Create a ${t.category} first`}
            disabled={!normalCount}
            onPress={() => pick("CALCULATED")}
          />
        </View>
      </Dialog>

      {/* Sort & period */}
      <Dialog
        open={sheet}
        onOpenChange={setSheet}
        title="Sort & period"
        bodyClassName="gap-5 pb-5"
        footer={
          <>
            <Button
              variant="ghost"
              disabled={!changed}
              onPress={() => {
                setSort("code");
                setAsc(true);
                setRange({ preset: settings.dashboard.defaultRange, from: null, to: null });
              }}
            >
              Reset
            </Button>
            <Button onPress={() => setSheet(false)}>Done</Button>
          </>
        }
      >
        <View className="gap-2">
          <Text className="text-sm font-medium">Sort by</Text>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {SORTS.map((s) => (
              <Pressable
                key={s.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: sort === s.value }}
                onPress={() => setSort(s.value)}
                className={cn("h-11 w-[48.5%] flex-row items-center justify-between rounded-lg border border-border px-3", sort === s.value ? "border-primary bg-primary/10" : "active:bg-accent")}
              >
                <Text className={cn("text-sm font-medium", sort === s.value && "text-primary")}>{s.label}</Text>
                {sort === s.value ? <Icon as={Check} size={16} className="text-primary" /> : null}
              </Pressable>
            ))}
          </View>
        </View>
        <View className="gap-2">
          <Text className="text-sm font-medium">Order</Text>
          <Segmented
            value={asc ? "asc" : "desc"}
            onChange={(v) => setAsc(v === "asc")}
            options={[
              { value: "asc", label: "Ascending", icon: ArrowUpNarrowWide },
              { value: "desc", label: "Descending", icon: ArrowDownWideNarrow },
            ]}
          />
        </View>
        <View className="gap-2">
          <Text className="text-sm font-medium">Period for totals</Text>
          <DateRangeFilter state={rangeState} range={range} onChange={setRange} />
        </View>
      </Dialog>
    </View>
  );
}

const CategoryCard = React.memo(function CategoryCard({ stat, byId, all, dim }: { stat: CategoryStat; byId: Map<string, Category>; all: Category[]; dim: boolean }) {
  const { category: c, total, count, share, error: calcError } = stat;
  const { money, date } = useFormat();
  const refs = c.formula ? new Set(c.formula.filter((x) => x.kind === "category").map((x) => (x as { categoryId: string }).categoryId)).size : 0;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={c.name} onPress={() => openCategoryDetail(c.id)} className={cn("active:opacity-90", dim && "opacity-70")}>
      <Card className="p-4">
        <View className="flex-row items-start gap-3">
          <CategoryIcon icon={c.icon} color={c.color} size="md" />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="font-semibold">
              {c.name}
            </Text>
            <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
              <Text className="font-mono text-[12px] text-muted-foreground">{c.code}</Text>
              {c.type === "CALCULATED" ? (
                <Badge icon={Calculator}>Grouped</Badge>
              ) : (
                <Badge variant="secondary">Normal</Badge>
              )}
            </View>
          </View>
          <CategoryActions category={c} all={all} />
        </View>

        {c.type === "CALCULATED" ? (
          <Text numberOfLines={1} className="mt-3 rounded-lg bg-muted/60 px-2.5 py-1.5 font-mono text-xs text-muted-foreground">
            = {formulaToString(c.formula, (id) => byId.get(id)?.code ?? "?", { pretty: true }) || "no formula yet"}
          </Text>
        ) : c.description ? (
          <Text numberOfLines={2} className="mt-3 text-sm text-muted-foreground">
            {c.description}
          </Text>
        ) : null}

        <View className="pt-4">
          <View className="flex-row items-end justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-xs text-muted-foreground">{c.type === "CALCULATED" ? "Grouped total" : "Total spent"}</Text>
              <Text numberOfLines={1} className={cn("text-xl font-semibold", calcError && "text-sm font-medium text-destructive")}>
                {calcError ? calcError : money(total)}
              </Text>
            </View>
            <View className="items-end">
              <Text className="text-xs text-muted-foreground">{c.type === "NORMAL" ? pluralize(count, "entry", "entries") : `${refs} refs`}</Text>
              <Text className="text-xs font-medium">{formatPercent(share)}</Text>
            </View>
          </View>
          <View className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted" accessibilityLabel={`${formatPercent(share)} of total expenses`}>
            <View className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, share))}%`, backgroundColor: c.color }} />
          </View>
          <Text className="mt-2.5 text-[12px] text-muted-foreground">Created {date(c.createdAt.slice(0, 10))}</Text>
        </View>
      </Card>
    </Pressable>
  );
});

/** One choice in the "New" sheet: a tappable card with an icon tile, a name and a one-line hint. */
function NewKind({ icon, title, hint, disabled, onPress }: { icon: React.ComponentProps<typeof Icon>["as"]; title: string; hint: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn("flex-1 items-center gap-2.5 rounded-2xl border border-border bg-card px-3 py-5 active:bg-accent", disabled && "opacity-50")}
    >
      <View className="h-12 w-12 items-center justify-center rounded-full bg-primary/10">
        <Icon as={icon} size={22} className="text-primary" />
      </View>
      <View className="items-center gap-0.5">
        <Text className="text-[15px] font-semibold">{title}</Text>
        <Text className="text-center text-xs text-muted-foreground">{hint}</Text>
      </View>
    </Pressable>
  );
}
