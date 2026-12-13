import * as React from "react";
import { View } from "react-native";
import { CalendarSearch } from "lucide-react-native";
import { Button, Icon, Text } from "~/components/ui";
import { useExpensePoints } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { cn, pluralize } from "~/lib/utils";
import type { RangeState } from "~/stores/ui-store";
import { retentionCutoffKey, todayKey } from "@/lib/dates";
import type { DateRange } from "@/lib/types";

/* The website's src/components/shared/earlier-entries.tsx. */

/** Expenses kept by the app (last 13 months) that fall outside the selected period. */
export function useEntriesOutside(range: DateRange) {
  const all = useExpensePoints({ from: retentionCutoffKey(), to: todayKey() });
  return React.useMemo(() => {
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
    <View className={cn("items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3", className)} accessibilityRole="summary">
      <Icon as={CalendarSearch} size={20} className="text-primary" />
      <Text className="text-center text-sm">
        <Text className="text-sm font-medium">
          {pluralize(found.count, "expense")} {found.count === 1 ? "is" : "are"} outside this period
        </Text>{" "}
        <Text className="text-sm text-muted-foreground">({span}).</Text>
      </Text>
      <Button
        size="sm"
        onPress={() =>
          onShow({
            preset: "custom",
            from: found.earliest < (range.from ?? today) ? found.earliest : range.from,
            to: found.latest > (range.to ?? today) ? found.latest : (range.to ?? today),
          })
        }
      >
        Show them
      </Button>
    </View>
  );
}
