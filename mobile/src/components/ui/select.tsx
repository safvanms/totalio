import * as React from "react";
import { FlatList, Pressable, View } from "react-native";
import { Check, ChevronDown, Search } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { Dialog } from "./dialog";
import { Input } from "./input";
import { Text } from "./text";
import { Icon } from "./icon";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  /** Rendered before the label (category icon, colour dot…) */
  left?: React.ReactNode;
  disabled?: boolean;
}

/** The website's Select: a field that opens a list (with search when long). */
export function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder = "Select…",
  title,
  className,
  invalid,
  disabled,
  searchable,
  renderValue,
}: {
  value: T | null | undefined;
  onChange: (v: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  title?: string;
  className?: string;
  invalid?: boolean;
  disabled?: boolean;
  searchable?: boolean;
  renderValue?: (o: SelectOption<T>) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const current = options.find((o) => o.value === value);
  const search = searchable ?? options.length > 8;
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <>
      <Pressable
        accessibilityRole="combobox"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        className={cn("h-11 flex-row items-center gap-2 rounded-lg border border-input bg-card px-3", invalid && "border-destructive", disabled && "opacity-50", className)}
      >
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          {current ? (
            renderValue ? (
              renderValue(current)
            ) : (
              <>
                {current.left}
                <Text numberOfLines={1} className="flex-1 text-base">
                  {current.label}
                </Text>
              </>
            )
          ) : (
            <Text numberOfLines={1} className="flex-1 text-base text-muted-foreground/70">
              {placeholder}
            </Text>
          )}
        </View>
        <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
      </Pressable>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(""); }} title={title ?? placeholder} size={options.length > 8 ? "full" : "md"} scroll={false}>
        {search && (
          <View className="mb-2 flex-row items-center">
            <View className="absolute left-3 z-10">
              <Icon as={Search} size={16} className="text-muted-foreground" />
            </View>
            <Input value={q} onChangeText={setQ} placeholder="Search" autoCorrect={false} className="pl-9" />
          </View>
        )}
        <View className={options.length > 8 ? "flex-1" : "min-h-[60px]"} style={options.length > 8 ? undefined : { height: Math.min(shown.length, 8) * 52 + 8 }}>
          <FlatList
            data={shown}
            keyExtractor={(o) => o.value}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item: o }) => {
              const on = o.value === value;
              return (
                <Pressable
                  disabled={o.disabled}
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                    setQ("");
                  }}
                  className={cn("min-h-[52px] flex-row items-center gap-3 rounded-lg px-2 active:bg-accent", on && "bg-accent", o.disabled && "opacity-40")}
                >
                  {o.left}
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className={cn("text-[15px]", on && "font-medium text-primary")}>
                      {o.label}
                    </Text>
                    {o.description ? <Text numberOfLines={1} className="text-xs text-muted-foreground">{o.description}</Text> : null}
                  </View>
                  {on && <Icon as={Check} size={18} className="text-primary" />}
                </Pressable>
              );
            }}
          />
        </View>
      </Dialog>
    </>
  );
}
