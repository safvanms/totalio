"use client";

import { useState } from "react";
import type { DateRange as DayRange } from "react-day-picker";
import { ChevronDown, CalendarDays, CalendarRange, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlays";
import { useFormat } from "@/hooks/use-settings";
import { describeRange, fromDateKey, RETENTION_MONTHS, retentionCutoffKey, toDateKey, todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

/**
 * One field for a date range ("yyyy-MM-dd" keys), picked on a single range
 * calendar like the dashboard's "Custom" range: tap the start day, then the
 * end day, then Apply. Limited to the 13 months Totalio keeps.
 */
export function DateRangeField({
  id,
  from,
  to,
  onChange,
  placeholder = "Pick a date range",
  className,
}: {
  id?: string;
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const { dateFormat, weekStartsOn } = useFormat();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DayRange | undefined>();
  const oldest = fromDateKey(retentionCutoffKey());
  const latest = fromDateKey(todayKey());
  const has = !!(from || to);

  const openPicker = (o: boolean) => {
    setOpen(o);
    if (o) setDraft(from ? { from: fromDateKey(from), to: to ? fromDateKey(to) : undefined } : undefined);
  };
  const apply = () => {
    if (!draft?.from) return;
    onChange(toDateKey(draft.from), toDateKey(draft.to ?? draft.from));
    setOpen(false);
  };
  const clear = () => {
    onChange("", "");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={openPicker}>
      <div className={cn("relative min-w-0", className)}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            className="flex h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-background px-3 pr-9 text-left text-sm ring-offset-background transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CalendarRange className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className={cn("truncate", !has && "text-muted-foreground")}>{has ? describeRange({ from: from || to, to: to || from }, dateFormat) : placeholder}</span>
          </button>
        </PopoverTrigger>
        {has && (
          <button
            type="button"
            onClick={clear}
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Clear date range"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <PopoverContent align="start" className="w-auto p-3" onFocusOutside={(e) => e.preventDefault()}>
        <Calendar
          mode="range"
          selected={draft}
          onSelect={setDraft}
          numberOfMonths={typeof window !== "undefined" && window.innerWidth >= 768 ? 2 : 1}
          defaultMonth={draft?.from ?? (typeof window !== "undefined" && window.innerWidth >= 768 ? new Date(latest.getFullYear(), latest.getMonth() - 1, 1) : latest)}
          startMonth={oldest}
          endMonth={latest}
          disabled={[{ before: oldest }, { after: latest }]}
          weekStartsOn={weekStartsOn}
        />
        <p className="mt-1 px-1 text-[11px] text-muted-foreground">Totalio keeps the last {RETENTION_MONTHS} months of history.</p>
        <div className="mt-3 flex flex-col gap-2 border-t pt-3 xs:flex-row xs:items-center xs:justify-between">
          <p className="text-xs text-muted-foreground">
            {draft?.from ? describeRange({ from: toDateKey(draft.from), to: toDateKey(draft.to ?? draft.from) }, dateFormat) : "Pick a start and end date"}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={apply} disabled={!draft?.from}>
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * One date ("yyyy-MM-dd", or "" for none) picked on the app's calendar, the same
 * one as the dashboard's "Custom" range. Tapping a day picks it and closes.
 * Used for every date field in the app, so they all look and work alike.
 */
export function DateField({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  clearable = false,
  invalid,
  className,
  chevron,
  triggerClassName,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** Earliest day that can be picked ("yyyy-MM-dd") */
  min?: string;
  /** Latest day that can be picked ("yyyy-MM-dd") */
  max?: string;
  placeholder?: string;
  /** Show an ✕ that empties the field */
  clearable?: boolean;
  invalid?: boolean;
  className?: string;
  /** A picker look: bold date, dark calendar icon and a chevron (Add expense rows on phones). */
  chevron?: boolean;
  triggerClassName?: string;
  "aria-label"?: string;
}) {
  const { date, weekStartsOn } = useFormat();
  const [open, setOpen] = useState(false);
  const picked = value ? fromDateKey(value) : undefined;
  const first = min ? fromDateKey(min) : undefined;
  const last = max ? fromDateKey(max) : undefined;
  const disabled = [...(first ? [{ before: first }] : []), ...(last ? [{ after: last }] : [])];
  const showClear = clearable && !!value;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative min-w-0", className)}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            aria-label={ariaLabel}
            aria-invalid={invalid || undefined}
            className={cn(
              "flex h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-background px-3 text-left text-sm ring-offset-background transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              showClear && "pr-9",
              invalid && "border-destructive focus-visible:ring-destructive",
              triggerClassName,
            )}
          >
            <CalendarDays className={cn("h-4 w-4 shrink-0", chevron ? "text-foreground" : "text-muted-foreground")} />
            <span className={cn("truncate", chevron && "flex-1 font-semibold", !value && "font-normal text-muted-foreground")}>{value ? date(value) : placeholder}</span>
            {chevron && !showClear && <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
          </button>
        </PopoverTrigger>
        {showClear && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Clear date"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <PopoverContent align="start" className="w-auto p-3" onFocusOutside={(e) => e.preventDefault()}>
        <Calendar
          mode="single"
          selected={picked}
          onSelect={(d) => {
            if (!d) return;
            onChange(toDateKey(d));
            setOpen(false);
          }}
          defaultMonth={picked ?? (last && last < new Date() ? last : first && first > new Date() ? first : new Date())}
          startMonth={first}
          endMonth={last}
          disabled={disabled}
          weekStartsOn={weekStartsOn}
        />
        <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2">
          {(!first || first <= new Date()) && (!last || last >= fromDateKey(todayKey())) ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(todayKey());
                setOpen(false);
              }}
            >
              Today
            </Button>
          ) : (
            <span />
          )}
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
