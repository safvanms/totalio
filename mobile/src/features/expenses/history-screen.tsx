import * as React from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { IOS_MOTION, MOVE, Motion, MotionScope } from "~/components/ui/motion";
import { router } from "expo-router";
import { Calculator, Check, Download, FileSpreadsheet, FileText, Filter, Plus, Receipt, Search, SlidersHorizontal, Table2, Trash2, Upload, X, type LucideIcon } from "lucide-react-native";
import { Badge, Button, Card, Checkbox, Dialog, Field, Icon, Input, Skeleton, Text, confirm, toast } from "~/components/ui";
import { CategoryIcon, EmptyState, ErrorState } from "~/components/shared/common";
import { DateField } from "~/components/shared/date-field";
import { AppRefreshControl, useCompactOnScroll, useGlideToTop, useTabTopInset } from "~/components/layout/screen";
import { fetchExpenseRows, useCategories, useDeleteExpenses, useExpenses, type ExpenseQuery } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { useAddExpenses } from "~/hooks/use-add-expenses";
import { errorMessage } from "~/lib/api";
import { cn, pluralize } from "~/lib/utils";
import { describeRange, retentionCutoffKey, todayKey } from "@/lib/dates";
import { normalLeaves } from "@/lib/formula";
import type { ExportTable } from "@/lib/export";
import type { Expense } from "@/lib/types";
import { ExpenseRow, RowActionsSheet, TotalRow } from "./expense-list";
import { runExport, type ExportFormat } from "./export";
import { cleanAmount, ExpensesNav, Pagination, useDebounced } from "./parts";

/** An active filter, styled like "Clear all": plain text with an ✕. Tap to remove it. */
function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Remove filter ${label}`} onPress={onRemove} hitSlop={4} className="h-8 max-w-full flex-row items-center gap-1 px-1.5">
      <Icon as={X} size={14} className="text-muted-foreground" />
      <Text numberOfLines={1} className="shrink text-xs text-muted-foreground">
        {label}
      </Text>
    </Pressable>
  );
}

/** The website's ExportMenu: CSV, Excel or PDF of the filtered rows. */
function ExportButton({ getTables, filename, heading, period, disabled }: { getTables: () => Promise<ExportTable[]>; filename: string; heading: string; period?: string; disabled?: boolean }) {
  const { money, currency } = useFormat();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<ExportFormat | null>(null);
  const run = async (format: ExportFormat) => {
    setBusy(format);
    try {
      const tables = await getTables();
      const stamp = todayKey();
      setOpen(false);
      await runExport(format, tables, `${filename}-${stamp}`, { formatMoney: (n) => money(n), currencySymbol: currency.symbol, heading, period });
    } catch (e) {
      toast.error(`Export failed: ${errorMessage(e)}`);
    } finally {
      setBusy(null);
    }
  };
  const opt = (format: ExportFormat, icon: LucideIcon, label: string, sub: string) => (
    <Pressable key={format} disabled={!!busy} onPress={() => run(format)} className="flex-row items-center gap-3 rounded-lg px-2 py-3 active:bg-accent">
      <Icon as={icon} size={20} className="text-primary" />
      <View className="min-w-0 flex-1">
        <Text className="text-[15px] font-medium">{label}</Text>
        <Text className="text-xs text-muted-foreground">{sub}</Text>
      </View>
      {busy === format ? <Text className="text-xs text-muted-foreground">Preparing…</Text> : null}
    </Pressable>
  );
  return (
    <>
      <Button variant="outline" size="sm" icon={Download} className="flex-1" disabled={disabled} onPress={() => setOpen(true)}>
        Export
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)} size="sm" title="Export" bodyClassName="gap-0 pb-6">
        {opt("csv", Table2, "CSV", "Opens in any spreadsheet app")}
        {opt("xlsx", FileSpreadsheet, "Excel", "A formatted .xlsx workbook")}
        {opt("pdf", FileText, "PDF", "A printable report")}
      </Dialog>
    </>
  );
}

/** Every expense, searchable and filterable, with bulk delete and export (the website's /expenses/history). */
export function ExpenseHistoryScreen() {
  const onScroll = useCompactOnScroll();
  const { ref: glideRef, track, stop } = useGlideToTop();
  const topInset = useTabTopInset();
  const { data: categories = [] } = useCategories();
  const normal = React.useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const grouped = React.useMemo(() => categories.filter((c) => c.type === "CALCULATED"), [categories]);
  const t = useTerms();
  const byId = React.useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const { money, date, dateFormat } = useFormat();
  const addExpenses = useAddExpenses();
  const del = useDeleteExpenses();

  const [search, setSearch] = React.useState("");
  const q = useDebounced(search.trim());
  const [categoryIds, setCategoryIds] = React.useState<string[]>([]);
  const [catOpen, setCatOpen] = React.useState(false);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [minS, setMin] = React.useState("");
  const [maxS, setMax] = React.useState("");
  const min = useDebounced(minS);
  const max = useDebounced(maxS);
  const [showFilters, setShowFilters] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [actionsFor, setActionsFor] = React.useState<Expense | null>(null);

  // A grouped ledger (e.g. Salary = Person A + Person B) lists the entries of the ledgers it is built from.
  const expandedIds = React.useMemo(() => {
    if (!categoryIds.some((id) => byId.get(id)?.type === "CALCULATED")) return categoryIds;
    const nodes = categories.map((c) => ({ id: c.id, type: c.type, formula: c.formula }));
    const ids = [...new Set(categoryIds.flatMap((id) => normalLeaves(nodes, id)))];
    // A grouped ledger with no ledgers in it matches nothing, rather than everything.
    return ids.length ? ids : ["none"];
  }, [categoryIds, categories, byId]);

  const rangeError = from && to && from > to ? "Start date is after end date" : null;
  const amountError = min && max && Number(min) > Number(max) ? "Min is greater than max" : null;

  const query: ExpenseQuery = {
    q: q || undefined,
    categoryIds: expandedIds,
    from: rangeError ? undefined : from || undefined,
    to: rangeError ? undefined : to || undefined,
    min: amountError || min === "" ? null : Number(min),
    max: amountError || max === "" ? null : Number(max),
    sort: "expenseDate",
    order: "desc",
    page,
    pageSize,
  };
  const { data, isLoading, error, refetch, isFetching } = useExpenses(query);

  const filterKey = JSON.stringify([q, categoryIds, from, to, min, max, pageSize]);
  React.useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [filterKey]);

  const activeFilters = (categoryIds.length ? 1 : 0) + (from || to ? 1 : 0) + (min || max ? 1 : 0);
  const clearFilters = () => {
    setSearch("");
    setCategoryIds([]);
    setFrom("");
    setTo("");
    setMin("");
    setMax("");
  };

  const toggle = React.useCallback(
    (id: string) =>
      setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    [],
  );
  const items = data?.items ?? [];
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));
  const toggleAll = (checked: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      for (const e of items) {
        if (checked) n.add(e.id);
        else n.delete(e.id);
      }
      return n;
    });

  const deleteIds = async (ids: string[], label: string) => {
    const ok = await confirm({
      title: ids.length > 1 ? `Delete ${ids.length} expenses?` : "Delete expense?",
      message: `${label} will be permanently removed. This can't be undone.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await del.mutateAsync(ids);
      setSelected((s) => {
        const n = new Set(s);
        ids.forEach((id) => n.delete(id));
        return n;
      });
    } catch {
      /* the hook shows the error */
    }
  };

  const exportTables = async (): Promise<ExportTable[]> => {
    const { page: _p, pageSize: _s, ...rest } = query;
    const rows: Expense[] = await fetchExpenseRows(rest);
    return [
      {
        title: "Expense history",
        subtitle: `${pluralize(rows.length, "entry", "entries")}${activeFilters || q ? " (filtered)" : ""}`,
        columns: [
          { key: "date", header: "Date" },
          { key: "code", header: "Code" },
          { key: "category", header: t.Category },
          { key: "particular", header: "Particular" },
          { key: "amount", header: "Amount", money: true },
          { key: "description", header: "Description" },
          { key: "notes", header: "Notes" },
        ],
        rows: rows.map((e) => ({
          date: date(e.expenseDate),
          code: byId.get(e.categoryId)?.code ?? "",
          category: byId.get(e.categoryId)?.name ?? "",
          particular: e.particular,
          amount: e.amount,
          description: e.description,
          notes: e.notes,
        })),
        footer: { date: "Total", amount: rows.reduce((s, e) => s + Math.round(e.amount * 100), 0) / 100 },
      },
    ];
  };

  const filtering = activeFilters > 0 || !!q;
  const selectable = selected.size > 0;

  const header = (
    <View className="gap-4 pb-4">
      <View className="gap-3">
        <ExpensesNav />
        <View className="flex-row gap-2">
          <Button variant="outline" size="sm" icon={Upload} className="flex-1" onPress={() => router.push("/settings?s=data")}>
            Import
          </Button>
          <ExportButton getTables={exportTables} filename="totalio-expenses" heading="Expense history" period={from || to ? describeRange({ from: from || null, to: to || null }, dateFormat) : undefined} disabled={!data?.total} />
        </View>
      </View>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <View className="gap-3 p-4">
          <View className="relative justify-center">
            <View className="absolute left-3 z-10" pointerEvents="none">
              <Icon as={Search} size={16} className="text-muted-foreground" />
            </View>
            <Input value={search} onChangeText={setSearch} placeholder="Search by particular…" accessibilityLabel="Search expenses" returnKeyType="search" className="pl-9 pr-9" />
            {search ? (
              <Pressable onPress={() => setSearch("")} accessibilityLabel="Clear search" hitSlop={8} className="absolute right-2 h-7 w-7 items-center justify-center rounded-md">
                <Icon as={X} size={16} className="text-muted-foreground" />
              </Pressable>
            ) : null}
          </View>
          <View className="flex-row gap-2">
            <Button variant="outline" className="flex-1" icon={Filter} onPress={() => setCatOpen(true)}>
              <Text className="text-[15px] font-medium">{t.Categories}</Text>
              {categoryIds.length > 0 && <Badge className="ml-0.5 px-1.5">{String(categoryIds.length)}</Badge>}
            </Button>
            <Button variant={showFilters ? "secondary" : "outline"} className="flex-1" icon={SlidersHorizontal} accessibilityState={{ expanded: showFilters }} onPress={() => setShowFilters((s) => !s)}>
              More filters
            </Button>
          </View>

          {showFilters && (
            <View className="gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <Field label="Date range" error={rangeError ?? undefined}>
                <View className="flex-row items-center gap-2">
                  <View className="min-w-0 flex-1">
                    <DateField value={from || null} onChange={(v) => setFrom(v ?? "")} min={retentionCutoffKey()} max={todayKey()} placeholder="From" clearable title="From" />
                  </View>
                  <Text className="text-muted-foreground">–</Text>
                  <View className="min-w-0 flex-1">
                    <DateField value={to || null} onChange={(v) => setTo(v ?? "")} min={retentionCutoffKey()} max={todayKey()} placeholder="To" clearable title="To" />
                  </View>
                </View>
              </Field>
              <View className="flex-row gap-2">
                <Field label="Min amount" error={amountError ?? undefined} className="flex-1">
                  <Input keyboardType="decimal-pad" placeholder="0" value={minS} onChangeText={(v) => setMin(cleanAmount(v))} />
                </Field>
                <Field label="Max amount" className="flex-1">
                  <Input keyboardType="decimal-pad" placeholder="Any" value={maxS} onChangeText={(v) => setMax(cleanAmount(v))} />
                </Field>
              </View>
              <Button size="sm" icon={Check} disabled={!!rangeError || !!amountError} onPress={() => setShowFilters(false)}>
                Apply filter
              </Button>
            </View>
          )}
        </View>

        {/* Filtered results summary */}
        {filtering && (
          <View accessibilityLiveRegion="polite" className="border-t border-border bg-primary/[0.06] px-4 py-3">
            <View className="flex-row items-center justify-center gap-1.5">
              {data ? (
                <>
                  <Text className="text-sm font-semibold">
                    {data.total.toLocaleString()} <Text className="text-sm font-medium text-muted-foreground">{data.total === 1 ? "expense" : "expenses"}</Text>
                  </Text>
                  <View className="h-[50px] w-1/2 min-w-0 shrink items-center justify-center rounded-full bg-primary px-3 shadow-sm">
                    <Text numberOfLines={1} adjustsFontSizeToFit className="text-lg font-semibold text-primary-foreground">
                      {money(data.sum)}
                    </Text>
                  </View>
                </>
              ) : (
                <Text className="text-sm text-muted-foreground">Filtering…</Text>
              )}
              <Pressable onPress={clearFilters} className="h-[50px] flex-row items-center gap-1 px-1.5">
                <Icon as={X} size={14} className="text-muted-foreground" />
                <Text className="text-xs text-muted-foreground">Clear all</Text>
              </Pressable>
            </View>
            <View className="mt-1.5 flex-row flex-wrap justify-center gap-x-2 gap-y-0.5">
              {(from || to) && (
                <FilterChip
                  label={from && to ? `${date(from)} – ${date(to)}` : from ? `From ${date(from)}` : `Until ${date(to)}`}
                  onRemove={() => {
                    setFrom("");
                    setTo("");
                  }}
                />
              )}
              {categoryIds.map((id) => (
                <FilterChip key={id} label={byId.get(id)?.name ?? t.Category} onRemove={() => setCategoryIds((ids) => ids.filter((i) => i !== id))} />
              ))}
              {(min || max) && (
                <FilterChip
                  label={min && max ? `${money(Number(min))} – ${money(Number(max))}` : min ? `≥ ${money(Number(min))}` : `≤ ${money(Number(max))}`}
                  onRemove={() => {
                    setMin("");
                    setMax("");
                  }}
                />
              )}
              {q ? <FilterChip label={`Search: “${q}”`} onRemove={() => setSearch("")} /> : null}
            </View>
          </View>
        )}

        {/* Bulk bar */}
        {items.length > 0 && (
          <View className={cn("flex-row flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5", selectable && "bg-primary/5")}>
            <Checkbox checked={allSelected ? true : selectable ? "indeterminate" : false} onCheckedChange={(c) => toggleAll(c)} label={selectable ? `${pluralize(selected.size, "expense")} selected` : "Select all on this page"} />
            {selectable && (
              <View className="flex-row gap-2">
                <Button variant="ghost" size="sm" onPress={() => setSelected(new Set())}>
                  Clear
                </Button>
                <Button variant="destructive" size="sm" icon={Trash2} loading={del.isPending} onPress={() => deleteIds([...selected], pluralize(selected.size, "expense"))}>
                  Delete
                </Button>
              </View>
            )}
          </View>
        )}
      </Card>
    </View>
  );

  const empty = isLoading ? (
    <Card className="gap-2 p-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <Skeleton key={i} className="h-11" />
      ))}
    </Card>
  ) : error ? (
    <ErrorState error={error} onRetry={() => refetch()} />
  ) : (
    <Card>
      <EmptyState
        icon={Receipt}
        title={filtering ? "No expenses match these filters" : "No expenses yet"}
        description={filtering ? "Try widening the date range or clearing filters." : "Add your first expense to get started."}
        action={
          filtering ? (
            <Button variant="outline" onPress={clearFilters}>
              Clear filters
            </Button>
          ) : (
            <Button icon={Plus} onPress={() => addExpenses()}>
              Add expenses
            </Button>
          )
        }
      />
    </Card>
  );

  return (
    <View className="flex-1">
      <MotionScope>
      <Animated.FlatList
        ref={glideRef as never}
        itemLayoutAnimation={IOS_MOTION ? MOVE : undefined}
        data={isLoading || error ? [] : items}
        keyExtractor={(e) => e.id}
        extraData={selected}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 20 + topInset, paddingBottom: 160 }}
        onScroll={(e) => {
          track(e);
          onScroll(e);
        }}
        onScrollBeginDrag={stop}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled"
        refreshControl={<AppRefreshControl progressViewOffset={topInset} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item, index }) => (
          <Motion className={cn("border-x border-border bg-card", index === 0 && "rounded-t-xl border-t", isFetching && "opacity-70")}>
            <ExpenseRow expense={item} category={byId.get(item.categoryId)} showCategory selected={selected.has(item.id)} onToggle={toggle} onActions={setActionsFor} first={index === 0} />
          </Motion>
        )}
        ListFooterComponent={
          data && items.length > 0 ? (
            <View className="overflow-hidden rounded-b-xl border-x border-b border-border bg-card">
              <TotalRow label={`Total of ${pluralize(data.total, "filtered entry", "filtered entries")}`} total={data.sum} />
              <Pagination page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={setPageSize} />
            </View>
          ) : undefined
        }
      />
      </MotionScope>

      <Dialog
        open={catOpen}
        onOpenChange={setCatOpen}
        size={normal.length + grouped.length > 8 ? "full" : "md"}
        title={`Filter by ${t.category}`}
        footer={
          <>
            {categoryIds.length > 0 && (
              <Button variant="ghost" onPress={() => setCategoryIds([])}>
                Clear selection
              </Button>
            )}
            <Button onPress={() => setCatOpen(false)}>Done</Button>
          </>
        }
        bodyClassName="gap-0"
      >
        {[...normal, ...grouped].map((c, i) => {
          const on = categoryIds.includes(c.id);
          const first = c.type === "CALCULATED" && i === normal.length;
          return (
            <React.Fragment key={c.id}>
            {first && <Text className="mt-3 px-1 pb-1 text-xs font-medium text-muted-foreground">Grouped {t.categories}</Text>}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => setCategoryIds((ids) => (on ? ids.filter((i) => i !== c.id) : [...ids, c.id]))}
              className="flex-row items-center gap-3 rounded-lg px-1 py-2.5 active:bg-accent"
            >
              <Checkbox checked={on} onCheckedChange={() => setCategoryIds((ids) => (on ? ids.filter((i) => i !== c.id) : [...ids, c.id]))} />
              <CategoryIcon icon={c.icon} color={c.color} size="xs" />
              <Text numberOfLines={1} className="flex-1 text-[15px]">
                {c.name}
              </Text>
              {c.type === "CALCULATED" && <Icon as={Calculator} size={14} className="text-primary" />}
            </Pressable>
            </React.Fragment>
          );
        })}
      </Dialog>

      <RowActionsSheet expense={actionsFor} onClose={() => setActionsFor(null)} onDelete={(e) => deleteIds([e.id], `"${e.particular}"`)} />
    </View>
  );
}
