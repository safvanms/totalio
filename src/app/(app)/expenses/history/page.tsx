"use client";

import { useEffect, useMemo, useState } from "react";
import { Calculator, Check, Filter, Plus, Receipt, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, Skeleton } from "@/components/ui/primitives";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/overlays";
import { CategoryIcon, EmptyState, ErrorState, PageHeader } from "@/components/shared/common";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ExportMenu } from "@/components/shared/export-menu";
import { DateRangeField } from "@/components/shared/date-field";
import { ImportDataButton } from "@/components/data/data-transfer";
import { Pagination } from "@/components/shared/pagination";
import { ExpensesNav } from "@/components/expenses/expenses-nav";
import { ExpenseTable, type SortKey, type SortState } from "@/components/expenses/expense-table";
import { fetchExpenseRows, useCategories, useDeleteExpenses, useExpenses, type ExpenseQuery } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { describeRange } from "@/lib/dates";
import { cn, pluralize } from "@/lib/utils";
import { useAddExpenses } from "@/hooks/use-add-expenses";
import type { ExportTable } from "@/lib/export";
import type { Expense } from "@/lib/types";
import { useTerms } from "@/hooks/use-terms";
import { normalLeaves } from "@/lib/formula";

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** An active filter, styled like "Clear all": plain text with an ✕, no border or background. Click to remove it. */
function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onRemove}
      title={`Remove filter: ${label}`}
      aria-label={`Remove filter ${label}`}
      className="h-8 max-w-full gap-1 border-0 bg-transparent px-1.5 text-xs text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground sm:gap-1.5 sm:px-2 sm:text-sm"
    >
      <X className="shrink-0" />
      <span className="truncate">{label}</span>
    </Button>
  );
}

export default function ExpenseHistoryPage() {
  const { data: categories = [] } = useCategories();
  const normal = useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const grouped = useMemo(() => categories.filter((c) => c.type === "CALCULATED"), [categories]);
  const t = useTerms();
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const { money, date, dateFormat } = useFormat();
  const addExpenses = useAddExpenses();
  const del = useDeleteExpenses();

  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [minS, setMin] = useState("");
  const [maxS, setMax] = useState("");
  const min = useDebounced(minS);
  const max = useDebounced(maxS);
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useState<SortState>({ sort: "expenseDate", order: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{ ids: string[]; label: string } | null>(null);

  const expandedIds = useMemo(() => {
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
    // A grouped ledger (e.g. Salary = Person A + Person B) lists the entries of the ledgers it is built from.
    categoryIds: expandedIds,
    from: rangeError ? undefined : from || undefined,
    to: rangeError ? undefined : to || undefined,
    min: amountError || min === "" ? null : Number(min),
    max: amountError || max === "" ? null : Number(max),
    sort: sort.sort,
    order: sort.order,
    page,
    pageSize,
  };
  const { data, isLoading, error, refetch, isFetching } = useExpenses(query);

  // Reset to page 1 and clear selection whenever filters change.
  const filterKey = JSON.stringify([q, categoryIds, from, to, min, max, sort, pageSize]);
  useEffect(() => {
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

  const onSort = (k: SortKey) => setSort((s) => ({ sort: k, order: s.sort === k && s.order === "desc" ? "asc" : "desc" }));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAll = (checked: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      for (const e of data?.items ?? []) {
        if (checked) n.add(e.id);
        else n.delete(e.id);
      }
      return n;
    });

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

  return (
    <>
      <PageHeader title="Expense history">
        {/* Tabs first (full width on phones), then Import / Export underneath. */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <ExpensesNav />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center [&_button]:w-full sm:[&_button]:w-auto">
            <ImportDataButton label="Import" />
            <ExportMenu getTables={exportTables} filename="totalio-expenses" heading="Expense history" period={from || to ? describeRange({ from: from || null, to: to || null }, dateFormat) : undefined} disabled={!data?.total} />
          </div>
        </div>
      </PageHeader>

      <Card className="min-w-0 overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b p-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by particular…" className="pl-9 pr-9" aria-label="Search expenses" />
              {search && (
                <button type="button" onClick={() => setSearch("")} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted" aria-label="Clear search">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="flex-1 sm:flex-none">
                    <Filter /> {t.Categories}
                    {categoryIds.length > 0 && <Badge className="ml-0.5 px-1.5">{categoryIds.length}</Badge>}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto">
                  <DropdownMenuLabel>Filter by {t.category}</DropdownMenuLabel>
                  {normal.map((c) => (
                    <DropdownMenuCheckboxItem
                      key={c.id}
                      checked={categoryIds.includes(c.id)}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(v) => setCategoryIds((ids) => (v ? [...ids, c.id] : ids.filter((i) => i !== c.id)))}
                    >
                      <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                      <span className="truncate">{c.name}</span>
                    </DropdownMenuCheckboxItem>
                  ))}
                  {grouped.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Grouped {t.categories}</DropdownMenuLabel>
                      {grouped.map((c) => (
                        <DropdownMenuCheckboxItem
                          key={c.id}
                          checked={categoryIds.includes(c.id)}
                          onSelect={(e) => e.preventDefault()}
                          onCheckedChange={(v) => setCategoryIds((ids) => (v ? [...ids, c.id] : ids.filter((i) => i !== c.id)))}
                        >
                          <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                          <span className="truncate">{c.name}</span>
                          <Calculator className="ml-auto h-3.5 w-3.5 shrink-0 text-primary" aria-label="Grouped" />
                        </DropdownMenuCheckboxItem>
                      ))}
                    </>
                  )}
                  {categoryIds.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuCheckboxItem checked={false} onCheckedChange={() => setCategoryIds([])}>
                        Clear selection
                      </DropdownMenuCheckboxItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant={showFilters ? "secondary" : "outline"} onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} className="flex-1 sm:flex-none">
                <SlidersHorizontal /> More filters
              </Button>
            </div>
          </div>

          {showFilters && (
            <div className="grid grid-cols-2 gap-x-2 gap-y-3 rounded-xl border bg-muted/30 p-3 animate-fade-in sm:gap-x-3 lg:grid-cols-4">
              {/* One date-range field (full row), then min / max amount side by side; all in one row on large screens. */}
              <Field label="Date range" htmlFor="f-range" className="col-span-2 min-w-0">
                <DateRangeField
                  id="f-range"
                  from={from}
                  to={to}
                  onChange={(f, t) => {
                    setFrom(f);
                    setTo(t);
                  }}
                />
              </Field>
              <Field label="Min amount" htmlFor="f-min" error={amountError ?? undefined} className="min-w-0">
                <Input id="f-min" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" value={minS} onChange={(e) => setMin(e.target.value)} className="min-w-0" />
              </Field>
              <Field label="Max amount" htmlFor="f-max" className="min-w-0">
                <Input id="f-max" type="number" inputMode="decimal" min="0" step="0.01" placeholder="Any" value={maxS} onChange={(e) => setMax(e.target.value)} className="min-w-0" />
              </Field>
              <div className="col-span-2 flex sm:hidden">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowFilters(false)}
                  disabled={!!rangeError || !!amountError}
                  className="w-full"
                >
                  <Check /> Apply filter
                </Button>
              </div>
            </div>
          )}

        </div>

        {/* Filtered results summary */}
        {(activeFilters > 0 || q) && (
          <div className="border-b bg-primary/[0.06] px-4 py-3 animate-fade-in" role="status" aria-live="polite">
            {/* Row 1: count | amount badge | clear all — centred */}
            {/* Phones: badge 50% wide × 50px (gives way first if space is short); everything on one line. sm+: badge 200px. */}
            <div className="flex items-center justify-center gap-1.5 whitespace-nowrap sm:gap-3">
              {data ? (
                <>
                  <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold">
                    <Filter className="hidden h-3.5 w-3.5 text-primary sm:block" />
                    <span className="tabular">{data.total.toLocaleString()}</span>
                    <span className="font-medium text-muted-foreground sm:font-semibold sm:text-foreground">{data.total === 1 ? "expense" : "expenses"}</span>
                  </span>
                  <span className="hidden h-5 w-px shrink-0 bg-border sm:block" aria-hidden />
                  <span className="tabular inline-flex h-[50px] w-1/2 min-w-0 shrink items-center justify-center overflow-hidden whitespace-nowrap rounded-full bg-primary px-3 text-lg font-semibold text-primary-foreground shadow-sm sm:h-10 sm:w-[200px] sm:text-base">
                    {money(data.sum)}
                  </span>
                  <span className="hidden h-5 w-px shrink-0 bg-border sm:block" aria-hidden />
                </>
              ) : (
                <span className="text-sm text-muted-foreground">Filtering…</span>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-[50px] shrink-0 gap-1 whitespace-nowrap px-1.5 text-xs text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-10 sm:gap-1.5 sm:px-2 sm:text-sm"
              >
                <X /> Clear all
              </Button>
            </div>
            {/* Row 2: active filters — centred */}
            <div className="mt-1.5 flex flex-wrap justify-center gap-x-2 gap-y-0.5">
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
              {q && <FilterChip label={`Search: “${q}”`} onRemove={() => setSearch("")} />}
            </div>
          </div>
        )}

        {/* Bulk bar */}
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-primary/5 px-4 py-2.5 animate-fade-in">
            <p className="text-sm font-medium">{pluralize(selected.size, "expense")} selected</p>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
              <Button variant="destructive" size="sm" onClick={() => setConfirm({ ids: [...selected], label: pluralize(selected.size, "expense") })}>
                <Trash2 /> Delete selected
              </Button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} onRetry={() => refetch()} />
          </div>
        ) : !data?.items.length ? (
          <EmptyState
            icon={Receipt}
            title={activeFilters || q ? "No expenses match these filters" : "No expenses yet"}
            description={activeFilters || q ? "Try widening the date range or clearing filters." : "Add your first expense to get started."}
            action={
              activeFilters || q ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Button onClick={() => addExpenses()}>
                  <Plus /> Add expenses
                </Button>
              )
            }
          />
        ) : (
          <div className={cn("transition-opacity", isFetching && "opacity-70")}>
            <ExpenseTable
              items={data.items}
              categoriesById={byId}
              sort={sort}
              onSort={onSort}
              selected={selected}
              onToggle={toggle}
              onToggleAll={toggleAll}
              onDelete={(e) => setConfirm({ ids: [e.id], label: `"${e.particular}"` })}
              footerTotal={data.sum}
              footerLabel={`Total of ${pluralize(data.total, "filtered entry", "filtered entries")}`}
            />
            <Pagination page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={setPageSize} />
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm && confirm.ids.length > 1 ? `Delete ${confirm.ids.length} expenses?` : "Delete expense?"}
        description={`${confirm?.label} will be permanently removed. This can't be undone.`}
        loading={del.isPending}
        onConfirm={async () => {
          if (!confirm) return;
          await del.mutateAsync(confirm.ids);
          setSelected((s) => {
            const n = new Set(s);
            confirm.ids.forEach((id) => n.delete(id));
            return n;
          });
          setConfirm(null);
        }}
      />
    </>
  );
}
