import * as React from "react";
import { formatDateKey } from "@/lib/dates";
import type { DateRange } from "@/lib/types";
import type { RangeState } from "~/stores/ui-store";

/**
 * The chosen date range in words, to finish a sentence: "today", "this week", "this month", "last month",
 * "this year", "yet" (all time), or for a custom range "on 05 Jan 2027" / "between 01 Jan 2027 and 05 Jan 2027".
 * Empty charts and lists say "No expenses this month" instead of "No expenses in this period".
 */
export function periodWords(state: RangeState, range: DateRange): string {
  switch (state.preset) {
    case "today":
      return "today";
    case "week":
      return "this week";
    case "month":
      return "this month";
    case "prev_month":
      return "last month";
    case "year":
      return "this year";
    case "all":
      return "yet";
  }
  const { from, to } = range;
  if (from && to) return from === to ? `on ${formatDateKey(from)}` : `between ${formatDateKey(from)} and ${formatDateKey(to)}`;
  if (from) return `since ${formatDateKey(from)}`;
  if (to) return `until ${formatDateKey(to)}`;
  return "yet";
}

const PeriodContext = React.createContext("in this period");

/** Gives the charts and empty states inside it the page's period in words (see periodWords). */
export function PeriodProvider({ words, children }: { words?: string; children: React.ReactNode }) {
  if (!words) return <>{children}</>;
  return <PeriodContext.Provider value={words}>{children}</PeriodContext.Provider>;
}

/** The page's period in words; "in this period" outside a PeriodProvider. */
export const usePeriodWords = () => React.useContext(PeriodContext);
