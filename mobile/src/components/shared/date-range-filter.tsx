import * as React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Check, ChevronDown, ChevronLeft, ChevronRight, CalendarDays } from "lucide-react-native";
import { addMonths, endOfMonth, format, startOfMonth } from "date-fns";
import { cn } from "~/lib/utils";
import { useFormat } from "~/hooks/use-settings";
import { Button, Dialog, Field, Icon, Text } from "~/components/ui";
import { DateField } from "./date-field";
import type { RangeState } from "~/stores/ui-store";
import { describeRange, fromDateKey, PRESET_LABELS, rangeForPreset, RETENTION_MONTHS, retentionCutoffKey, toDateKey, todayKey } from "@/lib/dates";
import type { DateRange, RangePreset } from "@/lib/types";

/** The chips along the top of the sheet: the same periods as before. */
type Chip = RangePreset;
const CHIPS: Chip[] = ["prev_month", "today", "week", "month", "year", "all", "custom"];
const CHIP_LABELS = PRESET_LABELS;

const monthRange = (m: Date): DateRange => ({ from: toDateKey(startOfMonth(m)), to: toDateKey(endOfMonth(m)) });
const same = (a: DateRange, b: DateRange) => a.from === b.from && a.to === b.to;

/** Which chip a range state stands for. */
const chipOf = (s: RangeState): Chip => s.preset;

/** The one whole calendar month a range covers, if it is exactly that ("2026-12"). */
function monthOf(r: DateRange): string | null {
  if (!r.from || !r.to) return null;
  const m = fromDateKey(r.from);
  return same(r, monthRange(m)) ? format(m, "yyyy-MM") : null;
}

const VISIBLE = 4;

/**
 * The period picker on every page: a soft box showing the period, which opens
 * a "Select Period" sheet (quick chips, a month strip, a custom range) with Apply.
 */
export function DateRangeFilter({ state, range, onChange, className, leading }: { state: RangeState; range: DateRange; onChange: (s: RangeState) => void; className?: string; leading?: React.ReactNode }) {
  const { dateFormat, weekStartsOn } = useFormat();
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<RangeState>(state);
  const [custom, setCustom] = React.useState(false);

  const month = monthOf(range);
  const chip = chipOf(state);
  const label = chip !== "custom" ? CHIP_LABELS[chip] : month ? format(fromDateKey(`${month}-01`), "MMMM yyyy") : describeRange(range, dateFormat);

  const show = () => {
    setDraft(state);
    setCustom(chipOf(state) === "custom" && !monthOf(range));
    setOpen(true);
  };

  return (
    <View className={cn("flex-row items-center gap-2", leading ? "justify-between" : "", className)}>
      {leading}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Period: ${label}. Change period`}
        onPress={show}
        className={cn(
          "h-12 min-w-0 flex-row items-center gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-4 active:bg-primary/10",
          leading ? "w-52" : "flex-1",
        )}
      >
        <Icon as={CalendarDays} size={18} className="text-foreground/80" />
        <Text numberOfLines={1} className="flex-1 text-[15px] font-medium">
          {label}
        </Text>
        <Icon as={ChevronDown} size={18} className="text-foreground/70" />
      </Pressable>

      <PeriodSheet
        open={open}
        onOpenChange={setOpen}
        draft={draft}
        setDraft={setDraft}
        custom={custom}
        setCustom={setCustom}
        weekStartsOn={weekStartsOn}
        dateFormat={dateFormat}
        onApply={(s) => {
          onChange(s);
          setOpen(false);
        }}
      />
    </View>
  );
}

function PeriodSheet({
  open,
  onOpenChange,
  draft,
  setDraft,
  custom,
  setCustom,
  weekStartsOn,
  dateFormat,
  onApply,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  draft: RangeState;
  setDraft: (s: RangeState) => void;
  custom: boolean;
  setCustom: (c: boolean) => void;
  weekStartsOn: 0 | 1;
  dateFormat: string;
  onApply: (s: RangeState) => void;
}) {
  const oldest = retentionCutoffKey();
  const today = todayKey();
  const draftRange: DateRange = draft.preset === "custom" ? { from: draft.from, to: draft.to } : rangeForPreset(draft.preset, weekStartsOn);
  // A past month picked in the strip is stored as a custom range, but no chip lights up for it.
  const selectedChip = custom ? "custom" : draft.preset === "custom" ? null : draft.preset;
  const selectedMonth = custom ? null : monthOf(draftRange);

  // The months that still have history: the oldest kept month up to this one.
  const months = React.useMemo(() => {
    const first = startOfMonth(fromDateKey(oldest));
    return Array.from({ length: RETENTION_MONTHS }, (_, i) => addMonths(first, i));
  }, [oldest]);
  const maxStart = months.length - VISIBLE;
  const [start, setStart] = React.useState(maxStart);
  // Each time the sheet opens, show the chosen month (or this month) in the strip.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const i = selectedMonth ? months.findIndex((m) => format(m, "yyyy-MM") === selectedMonth) : -1;
      setStart(i < 0 ? maxStart : Math.min(maxStart, Math.max(0, i - 1)));
    }
  }

  const pickChip = (c: Chip) => {
    if (c === "custom") {
      setCustom(true);
      // Start from the current period, but never past today: expenses can't be dated in the future.
      if (draft.preset !== "custom") setDraft({ preset: "custom", from: notAfterToday(draftRange.from ?? oldest), to: notAfterToday(draftRange.to ?? today) });
      return;
    }
    setCustom(false);
    setDraft({ preset: c, from: null, to: null });
  };

  const pickMonth = (m: Date) => {
    setCustom(false);
    const now = new Date();
    if (format(m, "yyyy-MM") === format(now, "yyyy-MM")) setDraft({ preset: "month", from: null, to: null });
    else if (format(m, "yyyy-MM") === format(addMonths(now, -1), "yyyy-MM")) setDraft({ preset: "prev_month", from: null, to: null });
    else setDraft({ preset: "custom", ...monthRange(m) });
  };

  const notAfterToday = (k: string) => (k > today ? today : k);
  const valid = draft.preset !== "custom" || !!draft.from;
  const apply = () => {
    if (draft.preset === "custom") {
      const a = notAfterToday(draft.from!);
      const b = notAfterToday(draft.to && draft.to >= a ? draft.to : a);
      onApply({ preset: "custom", from: a, to: b });
    } else onApply({ preset: draft.preset, from: null, to: null });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <View className="flex-row items-center gap-3">
          <Icon as={CalendarDays} size={24} strokeWidth={2.2} className="text-primary" />
          <Text className="text-xl font-semibold">Select Period</Text>
        </View>
      }
      bodyClassName="gap-5 pb-5 pt-1"
    >
      {/* Quick periods */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5" contentContainerClassName="gap-2 px-5">
        {CHIPS.map((c) => {
          const on = selectedChip === c;
          return (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => pickChip(c)}
              className={cn("h-10 items-center justify-center rounded-full border px-4", on ? "border-primary bg-primary" : "border-border bg-card active:bg-accent")}
            >
              <Text className={cn("text-[14px] font-medium", on ? "text-primary-foreground" : "text-foreground")}>{CHIP_LABELS[c]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {custom ? (
        <View className="gap-3">
          <Text className="text-[14px] font-medium text-muted-foreground">Custom range</Text>
          <View className="flex-row gap-3">
            <Field label="From" className="flex-1">
              <DateField value={draft.from} onChange={(v) => setDraft({ preset: "custom", from: v, to: draft.to })} min={oldest} max={today} title="Start date" />
            </Field>
            <Field label="To" className="flex-1">
              <DateField value={draft.to} onChange={(v) => setDraft({ preset: "custom", from: draft.from, to: v })} min={draft.from ?? oldest} max={today} title="End date" />
            </Field>
          </View>
          <Text className="text-xs text-muted-foreground">Totalio keeps the last {RETENTION_MONTHS} months of history.</Text>
        </View>
      ) : (
        <View className="gap-3">
          <Text className="text-[14px] font-medium text-muted-foreground">Choose Month</Text>
          <View className="flex-row items-center gap-2">
            <Arrow icon={ChevronLeft} label="Earlier months" disabled={start <= 0} onPress={() => setStart(Math.max(0, start - 1))} />
            <View className="min-w-0 flex-1 flex-row gap-2">
              {months.slice(start, start + VISIBLE).map((m) => {
                const key = format(m, "yyyy-MM");
                const on = key === selectedMonth;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={format(m, "MMMM yyyy")}
                    onPress={() => pickMonth(m)}
                    className={cn("h-[68px] min-w-0 flex-1 items-center justify-center rounded-2xl border", on ? "border-primary bg-primary/10" : "border-border bg-card active:bg-accent")}
                  >
                    <Text className="text-[15px] font-semibold">{format(m, "MMM")}</Text>
                    <Text className="text-[13px] text-muted-foreground">{format(m, "yyyy")}</Text>
                    {on ? (
                      <View className="absolute -right-1.5 -top-1.5 h-5 w-5 items-center justify-center rounded-full bg-primary">
                        <Icon as={Check} size={12} strokeWidth={3} className="text-primary-foreground" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
            <Arrow icon={ChevronRight} label="Later months" disabled={start >= maxStart} onPress={() => setStart(Math.min(maxStart, start + 1))} />
          </View>
        </View>
      )}

      <View className="gap-2">
        <Text className="text-center text-xs text-muted-foreground">{valid ? describeRange(draftRange, dateFormat) : "Pick a start and end date"}</Text>
        <Button size="lg" className="w-full rounded-2xl" disabled={!valid} onPress={apply}>
          Apply
        </Button>
      </View>
    </Dialog>
  );
}

function Arrow({ icon, label, disabled, onPress }: { icon: typeof ChevronLeft; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      className={cn("h-10 w-10 items-center justify-center rounded-full bg-primary/10 active:bg-primary/20", disabled && "opacity-35")}
    >
      <Icon as={icon} size={18} strokeWidth={2.4} className="text-foreground" />
    </Pressable>
  );
}
