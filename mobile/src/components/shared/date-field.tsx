import * as React from "react";
import { Platform, Pressable, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { CalendarDays, ChevronDown } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { useFormat } from "~/hooks/use-settings";
import { Button, Dialog, Icon, Text } from "~/components/ui";
import { fromDateKey, toDateKey } from "@/lib/dates";

/**
 * A date field (YYYY-MM-DD value, shown in the user's date format) using the
 * platform's own calendar: Android's dialog, iOS's inline calendar in a sheet.
 */
export function DateField({
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  invalid,
  className,
  chevron,
  clearable,
  title = "Choose a date",
}: {
  value: string | null | undefined;
  onChange: (key: string | null) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
  /** A picker look: bold date, dark calendar icon and a chevron (Add expense rows). */
  chevron?: boolean;
  clearable?: boolean;
  title?: string;
}) {
  const { date } = useFormat();
  const { dark } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<Date>(new Date());
  const current = value ? fromDateKey(value) : new Date();
  const bounds = { minimumDate: min ? fromDateKey(min) : undefined, maximumDate: max ? fromDateKey(max) : undefined };

  const show = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({ value: current, mode: "date", ...bounds, onChange: (e, d) => e.type === "set" && d && onChange(toDateKey(d)) });
    } else {
      setDraft(current);
      setOpen(true);
    }
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `Date, ${date(value)}` : placeholder}
        onPress={show}
        className={cn("h-11 flex-row items-center gap-2 rounded-lg border border-input bg-card px-3", invalid && "border-destructive", className)}
      >
        <Icon as={CalendarDays} size={16} className={chevron ? "text-foreground" : "text-muted-foreground"} />
        <Text numberOfLines={1} className={cn("flex-1 text-base", chevron && "text-[15px] font-semibold", !value && "font-normal text-muted-foreground/70")}>
          {value ? date(value) : placeholder}
        </Text>
        {chevron ? <Icon as={ChevronDown} size={16} className="text-muted-foreground" /> : null}
      </Pressable>
      {Platform.OS === "ios" && (
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title={title}
          footer={
            <>
              {clearable && value ? (
                <Button variant="ghost" onPress={() => { onChange(null); setOpen(false); }}>
                  Clear
                </Button>
              ) : null}
              <Button variant="outline" onPress={() => setOpen(false)}>Cancel</Button>
              <Button onPress={() => { onChange(toDateKey(draft)); setOpen(false); }}>Done</Button>
            </>
          }
        >
          <View className="items-center">
            <DateTimePicker value={draft} mode="date" display="inline" themeVariant={dark ? "dark" : "light"} onChange={(_, d) => d && setDraft(d)} {...bounds} />
          </View>
        </Dialog>
      )}
    </>
  );
}
