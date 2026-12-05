"use client";

import { useMemo } from "react";
import { CalendarSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useExpensePoints } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { retentionCutoffKey, todayKey } from "@/lib/dates";
import { cn, pluralize } from "@/lib/utils";
import type { DateRange } from "@/lib/types";
import type { RangeState } from "@/stores/ui-store";

/**
 * Expenses kept by the app (last 13 months) that fall outside the selected period.
 * Used when a period is empty, e.g. a bank statement from last month while the page shows "This month".
 */
export function useEntriesOutside(range: DateRange) {
  const all = useExpensePoints({ from: retentionCutoffKey(), to: todayKey() });
  return useMemo(() => {
    const outside = (all.data ?? []).filter((p) => (range.from && p.expenseDate < range.from) || (range.to && p.expenseDate > range.to));
    if (!outside.length) return null;
    const dates = outside.map((p) => p.expenseDate).sort();
    return { count: outside.length, earliest: dates[0], latest: dates[dates.length - 1] };
  }, [all.data, range.from, range.to]);
}

/** "15 expenses are outside this period (2 Nov 2026 – 30 Nov 2026). [Show them]" */
export function EarlierEntriesHint({ range, onShow, className }: { range: DateRange; onShow: (r: RangeState) => void; className?: string }) {
  const found = useEntriesOutside(range);
  const { date } = useFormat();
  if (!found) return null;
  const today = todayKey();
  const span = found.earliest === found.latest ? date(found.earliest) : `${date(found.earliest)} – ${date(found.latest)}`;
  return (
    <div className={cn("flex flex-col items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-center text-sm sm:flex-row sm:text-left", className)} role="status">
      <CalendarSearch className="hidden h-5 w-5 shrink-0 text-primary sm:block" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">{pluralize(found.count, "expense")} {found.count === 1 ? "is" : "are"} outside this period</span>{" "}
        <span className="text-muted-foreground">({span}).</span>
      </p>
      <Button
        size="sm"
        className="shrink-0"
        onClick={() => onShow({ preset: "custom", from: found.earliest < (range.from ?? today) ? found.earliest : range.from, to: found.latest > (range.to ?? today) ? found.latest : (range.to ?? today) })}
      >
        Show them
      </Button>
    </div>
  );
}
