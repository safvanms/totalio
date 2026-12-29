import * as React from "react";
import { View } from "react-native";
import { Calendar, CalendarDays, CalendarRange, History, Infinity as InfinityIcon, SlidersHorizontal, Sun, type LucideIcon } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { useFormat } from "~/hooks/use-settings";
import { Button, Dialog, Field, Icon, Select, Text } from "~/components/ui";
import { DateField } from "./date-field";
import type { RangeState } from "~/stores/ui-store";
import { describeRange, PRESET_LABELS, rangeForPreset, RETENTION_MONTHS, retentionCutoffKey, todayKey } from "@/lib/dates";
import type { DateRange, RangePreset } from "@/lib/types";

// Nearest first, then wider spans.
const PRESETS: RangePreset[] = ["today", "week", "month", "prev_month", "year", "all"];
const PRESET_ICONS: Record<RangePreset, LucideIcon> = {
  today: Sun,
  week: CalendarDays,
  month: Calendar,
  prev_month: History,
  year: CalendarRange,
  all: InfinityIcon,
  custom: SlidersHorizontal,
};

/** The website's DateRangeFilter as it is on phones: a select of presets, and a custom range sheet. */
export function DateRangeFilter({ state, range, onChange, className, leading }: { state: RangeState; range: DateRange; onChange: (s: RangeState) => void; className?: string; leading?: React.ReactNode }) {
  const { dateFormat, weekStartsOn } = useFormat();
  const [open, setOpen] = React.useState(false);
  const [from, setFrom] = React.useState<string | null>(null);
  const [to, setTo] = React.useState<string | null>(null);
  const openCustom = () => {
    setFrom(range.from);
    setTo(range.to);
    setOpen(true);
  };
  const customLabel = state.preset === "custom" ? describeRange(range, dateFormat) : "Custom";
  const oldest = retentionCutoffKey();
  const today = todayKey();

  return (
    <View className={cn("flex-row items-center gap-2", leading ? "justify-between" : "", className)}>
      {leading}
      <View className={cn("min-w-0 flex-row items-center gap-2", leading ? "w-48" : "flex-1")}>
        <Select<RangePreset>
          title="Date range"
          value={state.preset}
          className="flex-1"
          // Wait for the list sheet to finish closing: iOS drops a sheet opened while another is still animating out.
          onChange={(v) => (v === "custom" ? setTimeout(openCustom, 400) : onChange({ preset: v, from: null, to: null }))}
          // Each option shows the dates it covers, so "This Week" or "Last Month" needs no guessing.
          options={[...PRESETS, "custom" as const].map((p) => ({
            value: p,
            label: PRESET_LABELS[p],
            icon: PRESET_ICONS[p],
            description:
              p === "custom"
                ? state.preset === "custom"
                  ? customLabel
                  : "Pick a start and end date"
                : p === "all"
                  ? `Everything from the last ${RETENTION_MONTHS} months`
                  : describeRange(rangeForPreset(p, weekStartsOn), dateFormat),
          }))}
          renderValue={(o) => (
            <>
              <Icon as={CalendarRange} size={16} className="text-muted-foreground" />
              <Text numberOfLines={1} className="flex-1 text-[15px]">
                {o.value === "custom" ? customLabel : o.label}
              </Text>
            </>
          )}
        />
        {state.preset === "custom" && <Button variant="outline" size="icon" icon={CalendarRange} accessibilityLabel="Edit custom range" onPress={openCustom} />}
      </View>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Custom range"
        description={`Totalio keeps the last ${RETENTION_MONTHS} months of history.`}
        footer={
          <>
            <Button variant="ghost" onPress={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={!from}
              onPress={() => {
                const a = from!;
                const b = to && to >= a ? to : a;
                onChange({ preset: "custom", from: a, to: b });
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </>
        }
      >
        <Field label="From">
          <DateField value={from} onChange={setFrom} min={oldest} max={today} title="Start date" />
        </Field>
        <Field label="To">
          <DateField value={to} onChange={setTo} min={from ?? oldest} max={today} title="End date" />
        </Field>
        <Text className="text-xs text-muted-foreground">{from ? describeRange({ from, to: to && to >= from ? to : from }, dateFormat) : "Pick a start and end date"}</Text>
      </Dialog>
    </View>
  );
}
