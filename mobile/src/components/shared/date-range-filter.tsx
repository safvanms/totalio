import * as React from "react";
import { View } from "react-native";
import { CalendarRange } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { useFormat } from "~/hooks/use-settings";
import { Button, Dialog, Field, Icon, Select, Text } from "~/components/ui";
import { DateField } from "./date-field";
import type { RangeState } from "~/stores/ui-store";
import { describeRange, PRESET_LABELS, RETENTION_MONTHS, retentionCutoffKey, todayKey } from "@/lib/dates";
import type { DateRange, RangePreset } from "@/lib/types";

const PRESETS: RangePreset[] = ["prev_month", "today", "week", "month", "year", "all"];

/** The website's DateRangeFilter as it is on phones: a select of presets, and a custom range sheet. */
export function DateRangeFilter({ state, range, onChange, className, leading }: { state: RangeState; range: DateRange; onChange: (s: RangeState) => void; className?: string; leading?: React.ReactNode }) {
  const { dateFormat } = useFormat();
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
          options={[...PRESETS, "custom" as const].map((p) => ({ value: p, label: p === "custom" && state.preset === "custom" ? customLabel : PRESET_LABELS[p] }))}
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
