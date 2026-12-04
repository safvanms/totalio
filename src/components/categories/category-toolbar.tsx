"use client";

import { useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { Segmented, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { cn } from "@/lib/utils";
import type { RangeState } from "@/stores/ui-store";
import type { DateRange } from "@/lib/types";
import { useTerms } from "@/hooks/use-terms";

export type SortKey = "code" | "name" | "total" | "count" | "createdAt";
export type TypeFilter = "all" | "NORMAL" | "CALCULATED";

export const SORTS: { value: SortKey; label: string }[] = [
  { value: "code", label: "Code" },
  { value: "name", label: "Name" },
  { value: "total", label: "Total amount" },
  { value: "count", label: "Entries" },
  { value: "createdAt", label: "Date created" },
];

interface ToolbarProps {
  q: string;
  setQ: (v: string) => void;
  type: TypeFilter;
  setType: (v: TypeFilter) => void;
  counts: { all: number; NORMAL: number; CALCULATED: number };
  sort: SortKey;
  setSort: (v: SortKey) => void;
  asc: boolean;
  setAsc: (v: boolean) => void;
  rangeState: RangeState;
  range: DateRange;
  setRange: (r: RangeState) => void;
  /** default period, so the filter button can show when something else is chosen */
  defaultPreset: RangeState["preset"];
}

function SearchBox({ q, setQ, className }: { q: string; setQ: (v: string) => void; className?: string }) {
  const t = useTerms();
  return (
    <div className={cn("relative min-w-0", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search name or code"
        className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
        aria-label={`Search ${t.categories}`}
        autoComplete="off"
      />
      {q && (
        <button
          type="button"
          onClick={() => setQ("")}
          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          aria-label="Clear search"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function TypeTabs({ type, setType, counts, className }: Pick<ToolbarProps, "type" | "setType" | "counts"> & { className?: string }) {
  const t = useTerms();
  const label = (text: string, n: number) => (
    <span className="inline-flex items-center gap-1.5">
      {text}
      <span className="rounded-full bg-foreground/[0.07] px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">{n}</span>
    </span>
  );
  return (
    <Segmented
      ariaLabel={`${t.Category} type`}
      value={type}
      onChange={setType}
      className={className}
      options={[
        { value: "all", label: label("All", counts.all) },
        { value: "NORMAL", label: label(t.business ? "Ledgers" : "Normal", counts.NORMAL) },
        { value: "CALCULATED", label: label(t.business ? "Groups" : "Calculated", counts.CALCULATED) },
      ]}
    />
  );
}

function SortControl({ sort, setSort, asc, setAsc, className }: Pick<ToolbarProps, "sort" | "setSort" | "asc" | "setAsc"> & { className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center", className)}>
      <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
        <SelectTrigger className="h-10 min-w-0 flex-1 rounded-r-none sm:h-9" aria-label="Sort by">
          <span className="!flex-none shrink-0 text-muted-foreground">Sort:</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORTS.map((s) => (
            <SelectItem key={s.value} value={s.value}>
              {s.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="icon"
        className="h-10 w-10 shrink-0 rounded-l-none border-l-0 sm:h-9 sm:w-9"
        onClick={() => setAsc(!asc)}
        aria-label={asc ? "Ascending order (tap for descending)" : "Descending order (tap for ascending)"}
        title={asc ? "Ascending" : "Descending"}
      >
        {asc ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
      </Button>
    </div>
  );
}

/** Search, type, sort and period for the Categories page. */
export function CategoryToolbar(props: ToolbarProps) {
  const { q, setQ, type, setType, counts, sort, setSort, asc, setAsc, rangeState, range, setRange, defaultPreset } = props;
  const [sheet, setSheet] = useState(false);
  const changed = (sort !== "code" ? 1 : 0) + (!asc ? 1 : 0) + (rangeState.preset !== defaultPreset ? 1 : 0);

  return (
    <>
      {/* Phones / tablets */}
      <div className="space-y-2.5 md:hidden">
        <div className="flex items-center gap-2">
          <SearchBox q={q} setQ={setQ} className="flex-1" />
          <Button
            variant="outline"
            size="icon"
            className="relative h-11 w-11 shrink-0"
            onClick={() => setSheet(true)}
            aria-label={`Sort and period${changed ? ` (${changed} changed)` : ""}`}
          >
            <SlidersHorizontal />
            {changed > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                {changed}
              </span>
            )}
          </Button>
        </div>
        <TypeTabs type={type} setType={setType} counts={counts} className="grid w-full grid-cols-3" />
      </div>

      {/* Larger screens: one toolbar row */}
      {/*
        Tablets / small laptops: two balanced rows (search + type, then sort + period).
        Wide screens (xl): everything on one row.
      */}
      <div className="hidden flex-col gap-2 rounded-xl border bg-card p-2 shadow-sm md:flex xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <SearchBox q={q} setQ={setQ} className="min-w-0 flex-1 xl:max-w-sm [&_input]:h-9" />
          <TypeTabs type={type} setType={setType} counts={counts} className="shrink-0" />
        </div>
        <div className="grid grid-cols-2 gap-2 xl:flex xl:shrink-0">
          <SortControl sort={sort} setSort={setSort} asc={asc} setAsc={setAsc} className="xl:w-52" />
          <DateRangeFilter state={rangeState} range={range} onChange={setRange} variant="select" className="min-w-0 flex-nowrap xl:w-44" selectClassName="h-9" />
        </div>
      </div>

      <Dialog open={sheet} onOpenChange={setSheet}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Sort &amp; period</DialogTitle>
            <DialogDescription>Choose the order and which period&apos;s totals to show.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5 pb-5">
            <div className="space-y-2">
              <p className="text-sm font-medium">Sort by</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Sort by">
                {SORTS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={sort === s.value}
                    onClick={() => setSort(s.value)}
                    className={cn(
                      "flex h-11 items-center justify-between rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      sort === s.value ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent",
                    )}
                  >
                    {s.label}
                    {sort === s.value && <Check className="h-4 w-4" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Order</p>
              <Segmented
                ariaLabel="Order"
                value={asc ? "asc" : "desc"}
                onChange={(v) => setAsc(v === "asc")}
                className="grid w-full grid-cols-2"
                options={[
                  {
                    value: "asc",
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <ArrowUpNarrowWide className="h-4 w-4" /> Ascending
                      </span>
                    ),
                  },
                  {
                    value: "desc",
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <ArrowDownWideNarrow className="h-4 w-4" /> Descending
                      </span>
                    ),
                  },
                ]}
              />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Period for totals</p>
              <DateRangeFilter state={rangeState} range={range} onChange={setRange} variant="select" />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={!changed}
              onClick={() => {
                setSort("code");
                setAsc(true);
                setRange({ preset: defaultPreset, from: null, to: null });
              }}
            >
              Reset
            </Button>
            <Button onClick={() => setSheet(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
