"use client";

import { useState } from "react";
import { CalendarClock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlays";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Segmented } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/*
 * A date and time, picked on the app's calendar (the same one as the dashboard's
 * "Custom" range) plus hour / minute / am-pm. Value: "yyyy-MM-ddTHH:mm" in this
 * browser's time zone, or "" for none (see lib/local-datetime).
 */

const pad = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 12 }, (_, i) => pad(i * 5));

function parse(v: string): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
const toValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** "Sat, 5 Dec 2026 · 10:30 pm" */
function describe(d: Date) {
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  return `${day} · ${time}`;
}

export function DateTimeField({
  id,
  value,
  onChange,
  placeholder = "Pick a date and time",
  clearable = true,
  min,
  className,
  invalid,
  weekStartsOn = 0,
}: {
  /** First day of the week in the calendar (0 = Sunday). Passed in, so it also works on admin pages without a user. */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Show × to empty the field */
  clearable?: boolean;
  /** Days before this can't be picked */
  min?: Date;
  className?: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = parse(value);
  const [draft, setDraft] = useState<Date>(() => current ?? new Date());

  const openPicker = (o: boolean) => {
    if (o) {
      const base = current ?? new Date();
      // New values start at the next 5 minutes.
      if (!current) base.setMinutes(Math.ceil(base.getMinutes() / 5) * 5, 0, 0);
      setDraft(base);
    }
    setOpen(o);
  };

  const h24 = draft.getHours();
  const pm = h24 >= 12;
  const h12 = String(h24 % 12 || 12);
  const minute = pad(draft.getMinutes());
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort();
  const update = (f: (d: Date) => void) =>
    setDraft((d) => {
      const x = new Date(d);
      f(x);
      return x;
    });

  const minDay = min ? new Date(min.getFullYear(), min.getMonth(), min.getDate()) : undefined;

  return (
    <Popover open={open} onOpenChange={openPicker}>
      <div className={cn("relative min-w-0", className)}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            aria-invalid={invalid || undefined}
            className={cn(
              "flex h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-background px-3 text-left text-sm ring-offset-background transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              clearable && current && "pr-9",
              invalid && "border-destructive",
            )}
          >
            <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className={cn("truncate", !current && "text-muted-foreground")}>{current ? describe(current) : placeholder}</span>
          </button>
        </PopoverTrigger>
        {clearable && current && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Clear"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <PopoverContent align="start" className="w-auto p-3" onFocusOutside={(e) => e.preventDefault()}>
        <Calendar
          mode="single"
          selected={draft}
          onSelect={(d) => d && update((x) => x.setFullYear(d.getFullYear(), d.getMonth(), d.getDate()))}
          defaultMonth={draft}
          startMonth={minDay}
          disabled={minDay ? { before: minDay } : undefined}
          weekStartsOn={weekStartsOn}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t px-1 pt-3">
          <span className="mr-1 text-xs font-medium text-muted-foreground">Time</span>
          <Select value={h12} onValueChange={(h) => update((x) => x.setHours((Number(h) % 12) + (pm ? 12 : 0)))}>
            <SelectTrigger className="h-9 w-[4.25rem]" aria-label="Hour">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HOURS.map((h) => (
                <SelectItem key={h} value={h}>
                  {h}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground">:</span>
          <Select value={minute} onValueChange={(m) => update((x) => x.setMinutes(Number(m)))}>
            <SelectTrigger className="h-9 w-[4.25rem]" aria-label="Minute">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {minutes.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Segmented
            size="xs"
            ariaLabel="AM or PM"
            value={pm ? "pm" : "am"}
            onChange={(v) => update((x) => x.setHours((x.getHours() % 12) + (v === "pm" ? 12 : 0)))}
            options={[
              { value: "am", label: "AM" },
              { value: "pm", label: "PM" },
            ]}
          />
        </div>
        <div className="mt-3 flex flex-col gap-2 border-t pt-3 xs:flex-row xs:items-center xs:justify-between">
          <p className="px-1 text-xs text-muted-foreground">{describe(draft)}</p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                onChange(toValue(draft));
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
