"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Plus, Receipt, Shapes, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { CategoryIcon, EmptyState, ErrorState, PageHeader } from "@/components/shared/common";
import { CategorySelect } from "@/components/shared/pickers";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { Pagination } from "@/components/shared/pagination";
import { ExpensesNav } from "@/components/expenses/expenses-nav";
import { ExpenseTable, type SortKey, type SortState } from "@/components/expenses/expense-table";
import { InlineAddRow } from "@/components/expenses/inline-add-row";
import { useCategories, useDeleteExpenses, useExpensePoints, useExpenses } from "@/hooks/use-data";
import { useDateRange } from "@/hooks/use-date-range";
import { useFormat } from "@/hooks/use-settings";
import { baseTotals, countByCategory, totalOf } from "@/lib/analytics";
import { describeRange } from "@/lib/dates";
import { cn, formatPercent, pluralize } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";
import type { Expense } from "@/lib/types";
import { useTerms } from "@/hooks/use-terms";
import { LoadingDots } from "@/components/shared/loading-dots";

export default function ExpensesByCategoryPage() {
  const { data: categories, isLoading, error, refetch } = useCategories();
  const { state: rangeState, range, setState: setRange } = useDateRange("expenses");
  const pointsQ = useExpensePoints(range);
  const points = useMemo(() => pointsQ.data ?? [], [pointsQ.data]);
  // New time frame still loading: the totals on screen belong to the old one, so show dots instead.
  const totalsLoading = pointsQ.isPlaceholderData || pointsQ.isLoading;
  const { money, dateFormat } = useFormat();
  const { openExpense, openQuickAdd, openCategory } = useDialogs();
  const del = useDeleteExpenses();

  const normal = useMemo(() => (categories ?? []).filter((c) => c.type === "NORMAL"), [categories]);
  const t = useTerms();
  const byId = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories]);
  const totals = useMemo(() => baseTotals(points), [points]);
  const counts = useMemo(() => countByCategory(points), [points]);
  const grand = totalOf(points);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState>({ sort: "expenseDate", order: "desc" });
  const [toDelete, setToDelete] = useState<Expense | null>(null);

  useEffect(() => {
    if (normal.length && (!selectedId || !normal.some((c) => c.id === selectedId))) setSelectedId(normal[0].id);
  }, [normal, selectedId]);
  useEffect(() => setPage(1), [selectedId, range.from, range.to]);

  const selected = selectedId ? byId.get(selectedId) : undefined;
  const list = useExpenses({
    categoryIds: selectedId ? [selectedId] : [],
    from: range.from,
    to: range.to,
    page,
    pageSize: 25,
    sort: sort.sort,
    order: sort.order,
  });

  const onSort = (k: SortKey) => setSort((s) => ({ sort: k, order: s.sort === k && s.order === "desc" ? "asc" : "desc" }));

  const header = (
    <PageHeader
      title="Expenses"
      // Phones/tablets: the floating Add button is on every page.
      actionsClassName="hidden md:flex"
      actions={
        <>
          <Button variant="outline" onClick={() => openQuickAdd(selectedId)} disabled={!normal.length}>
            <Zap /> Quick add
          </Button>
          <Button onClick={() => openExpense({ categoryId: selectedId })}>
            <Plus /> Add expense
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <ExpensesNav />
        <DateRangeFilter state={rangeState} range={range} onChange={setRange} />
      </div>
    </PageHeader>
  );

  if (isLoading) {
    return (
      <>
        {header}
        {/* Same shape as the page, so nothing jumps when the data arrives. */}
        <div className="grid min-w-0 gap-4 sm:gap-5 lg:grid-cols-[300px_minmax(0,1fr)] 2xl:grid-cols-[340px_minmax(0,1fr)]">
          <Card className="self-start overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-7 w-24 rounded-lg" />
            </div>
            <div className="space-y-1 p-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-2.5 py-2.5">
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <div className="flex justify-between gap-2">
                      <Skeleton className="h-3.5 w-24" />
                      <Skeleton className="h-3.5 w-14" />
                    </div>
                    <Skeleton className="h-1 w-full" />
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b p-4">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-xl" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-40" />
                </div>
              </div>
              <Skeleton className="h-14 w-32 rounded-xl" />
            </div>
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          </Card>
        </div>
      </>
    );
  }
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  if (!normal.length) {
    return (
      <>
        {header}
        <Card>
          <EmptyState
            icon={Shapes}
            title={`No ${t.business ? "ledgers" : "expense categories"} yet`}
            description={t.business ? "Create a ledger such as Rent or Staff salaries, then start adding entries to it." : "Create a category such as Train Tickets, then start adding expenses to it."}
            action={<Button onClick={() => openCategory({ type: "NORMAL" })}>Create {t.category}</Button>}
          />
        </Card>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="grid min-w-0 gap-4 sm:gap-5 lg:grid-cols-[300px_minmax(0,1fr)] 2xl:grid-cols-[340px_minmax(0,1fr)]">
        {/* Category totals */}
        <Card className="min-w-0 self-start overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t.Category} totals</p>
              <p className="truncate text-xs text-muted-foreground">{describeRange(range, dateFormat)}</p>
            </div>
            <p className="tabular shrink-0 rounded-lg bg-primary/10 px-2.5 py-1 text-sm font-bold text-primary ring-1 ring-inset ring-primary/20">{totalsLoading ? <LoadingDots /> : money(grand)}</p>
          </div>
          {/* phones/tablets: select */}
          <div className="p-3 lg:hidden">
            <CategorySelect categories={normal} value={selectedId} onChange={setSelectedId} />
          </div>
          <ul className="hidden max-h-[calc(100dvh-18rem)] overflow-y-auto p-2 scrollbar-thin lg:block" role="listbox" aria-label={t.Categories}>
            {normal.map((c) => {
              const t = totals.get(c.id) ?? 0;
              const share = grand ? (t / grand) * 100 : 0;
              const active = c.id === selectedId;
              return (
                <li key={c.id} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active && "bg-accent",
                    )}
                  >
                    <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium" title={c.name}>
                          {c.name}
                        </span>
                        <span className={cn("tabular shrink-0 text-sm font-semibold", active && "text-primary")}>{totalsLoading ? <LoadingDots className="text-muted-foreground" /> : money(t, true)}</span>
                      </span>
                      <span className="mt-1.5 flex items-center gap-2">
                        <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                          <span className="block h-full rounded-full transition-[width] duration-300" style={{ width: `${totalsLoading ? 0 : share}%`, backgroundColor: c.color }} />
                        </span>
                        <span className="tabular w-16 text-right text-[11px] text-muted-foreground">
                          {totalsLoading ? <LoadingDots className="scale-75" /> : pluralize(counts.get(c.id) ?? 0, "entry", "entries")}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* Selected category entries */}
        {selected && (
          <Card className="min-w-0 overflow-hidden">
            {/* Name on the left, the highlighted total on the right (on every screen size). */}
            <div className="flex items-start justify-between gap-3 border-b p-4">
              <div className="flex min-w-0 items-start gap-3">
                <CategoryIcon icon={selected.icon} color={selected.color} size="md" />
                <div className="min-w-0">
                  <p className="truncate font-semibold" title={selected.name}>
                    <span className="mr-1.5 font-mono text-xs text-muted-foreground">{selected.code}</span>
                    {selected.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {totalsLoading ? (
                      <LoadingDots className="scale-75" label="Loading totals" />
                    ) : (
                      <>
                        {pluralize(counts.get(selected.id) ?? 0, "entry", "entries")} · {formatPercent(grand ? ((totals.get(selected.id) ?? 0) / grand) * 100 : 0)} of spending
                      </>
                    )}
                  </p>
                  <Link
                    href={`/categories/${selected.id}`}
                    className="mt-1.5 inline-flex items-center gap-1 rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Details <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
              {/* The category total, highlighted */}
              <div
                className="shrink-0 rounded-xl border px-3 py-1.5 text-right shadow-sm sm:px-3.5 sm:py-2"
                style={{ borderColor: `${selected.color}55`, background: `linear-gradient(135deg, ${selected.color}1f, ${selected.color}0a)` }}
              >
                <p className="flex items-center justify-end gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:text-[11px]">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: selected.color }} aria-hidden />
                  Total
                </p>
                <p className="tabular flex min-h-7 items-center justify-end text-lg font-bold leading-tight sm:min-h-8 sm:text-2xl">
                  {totalsLoading ? <LoadingDots className="text-muted-foreground" label="Loading total" /> : money(totals.get(selected.id) ?? 0)}
                </p>
              </div>
            </div>

            {list.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : list.error ? (
              <div className="p-4">
                <ErrorState error={list.error} onRetry={() => list.refetch()} />
              </div>
            ) : !list.data?.items.length ? (
              <EmptyState compact icon={Receipt} title="No expenses in this period" description="Add the first one below, or change the date range." />
            ) : (
              <div className={cn("transition-opacity", list.isFetching && "opacity-70")}>
                <ExpenseTable
                  items={list.data.items}
                  categoriesById={byId}
                  sort={sort}
                  onSort={onSort}
                  onDelete={setToDelete}
                  showCategory={false}
                  footerTotal={list.data.sum}
                  footerLoading={list.isPlaceholderData}
                  footerLabel={list.data.pageCount > 1 ? `Total (${list.data.total} entries)` : "Total"}
                />
                {list.data.pageCount > 1 && (
                  <Pagination page={list.data.page} pageCount={list.data.pageCount} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
                )}
              </div>
            )}
            <InlineAddRow categoryId={selected.id} />
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Delete expense?"
        description={`"${toDelete?.particular}" will be permanently removed. Totals and formulas update immediately.`}
        loading={del.isPending}
        onConfirm={async () => {
          if (toDelete) await del.mutateAsync([toDelete.id]);
          setToDelete(null);
        }}
      />
    </>
  );
}
