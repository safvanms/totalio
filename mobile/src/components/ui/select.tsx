import * as React from "react";
import { FlatList, Pressable, View } from "react-native";
import { Check, ChevronDown, Search, type LucideIcon } from "lucide-react-native";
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
  /** An icon in a tinted tile before the label (filled in when selected); use instead of left */
  icon?: LucideIcon;
  /** In a grid picker: the bigger picture on the card (falls back to left) */
  tile?: React.ReactNode;
  disabled?: boolean;
}

const CARD_H = 76;
const CARD_GAP = 10;

/** Height a short grid needs to show every card without scrolling (up to 5 rows). */
export const gridHeight = (n: number) => Math.min(Math.ceil(n / 2), 5) * (CARD_H + CARD_GAP) + 4;

/**
 * Two cards a row: picture, name and second line, a tick on the chosen one. Used to choose a
 * category or ledger (the list grows long, and a grid shows twice as many at a glance).
 */
export function OptionGrid<T extends string>({ options, value, onPick }: { options: SelectOption<T>[]; value: T | null | undefined; onPick: (v: T) => void }) {
  // An odd last card keeps half the width instead of stretching across.
  const data: (SelectOption<T> | null)[] = options.length % 2 ? [...options, null] : options;
  return (
    <FlatList
      data={data}
      numColumns={2}
      keyExtractor={(o, i) => o?.value ?? `gap-${i}`}
      keyboardShouldPersistTaps="handled"
      columnWrapperStyle={{ gap: CARD_GAP }}
      ItemSeparatorComponent={() => <View style={{ height: CARD_GAP }} />}
      contentContainerStyle={{ paddingBottom: 8 }}
      renderItem={({ item: o }) => {
        if (!o) return <View className="flex-1" />;
        const on = o.value === value;
        return (
          <Pressable
            disabled={o.disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: on, disabled: o.disabled }}
            accessibilityLabel={o.description ? `${o.label}, ${o.description}` : o.label}
            onPress={() => onPick(o.value)}
            style={{ minHeight: CARD_H }}
            className={cn(
              "min-w-0 flex-1 flex-row items-center gap-3 rounded-2xl border px-3 py-2.5",
              on ? "border-primary/50 bg-primary/10" : "border-border bg-card active:bg-accent",
              o.disabled && "opacity-40",
            )}
          >
            {o.tile ?? o.left}
            <View className="min-w-0 flex-1">
              <Text numberOfLines={2} className={cn("text-[15px] leading-5", on ? "font-semibold" : "font-medium")}>
                {o.label}
              </Text>
              {o.description ? <Text numberOfLines={1} className="mt-0.5 text-xs text-muted-foreground">{o.description}</Text> : null}
            </View>
            {on && (
              <View className="h-6 w-6 items-center justify-center rounded-full bg-primary">
                <Icon as={Check} size={14} strokeWidth={3} className="text-primary-foreground" />
              </View>
            )}
          </Pressable>
        );
      }}
    />
  );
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
  grid,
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
  /** Show the choices as a two-column grid of cards (categories, ledgers) instead of a list. */
  grid?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const current = options.find((o) => o.value === value);
  const search = searchable ?? options.length > 8;
  const shown = q ? options.filter((o) => `${o.label} ${o.description ?? ""}`.toLowerCase().includes(q.toLowerCase())) : options;
  const pick = (v: T) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };
  const long = grid ? options.length > 10 : options.length > 8;
  // Rows with a second line or an icon tile are taller; a short list is sized to fit its rows exactly.
  const rowH = options.some((o) => o.description || o.icon) ? 60 : 52;
  const GAP = 4;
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
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(""); }} title={title ?? placeholder} size={long ? "full" : "md"} scroll={false}>
        {search && (
          <View className="mb-2 flex-row items-center">
            <View className="absolute left-3 z-10">
              <Icon as={Search} size={16} className="text-muted-foreground" />
            </View>
            <Input value={q} onChangeText={setQ} placeholder="Search" autoCorrect={false} className="pl-9" />
          </View>
        )}
        {grid ? (
          <View className={long ? "flex-1" : "min-h-[60px]"} style={long ? undefined : { height: gridHeight(shown.length) }}>
            <OptionGrid options={shown} value={value} onPick={pick} />
          </View>
        ) : (
        <View className={long ? "flex-1" : "min-h-[60px]"} style={long ? undefined : { height: Math.min(shown.length, 8) * (rowH + GAP) + 8 }}>
          <FlatList
            data={shown}
            keyExtractor={(o) => o.value}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => <View style={{ height: GAP }} />}
            renderItem={({ item: o }) => {
              const on = o.value === value;
              return (
                <Pressable
                  disabled={o.disabled}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: o.disabled }}
                  onPress={() => pick(o.value)}
                  style={{ minHeight: rowH }}
                  className={cn(
                    "flex-row items-center gap-3 rounded-xl border px-3",
                    on ? "border-primary/25 bg-primary/10" : "border-transparent active:bg-accent",
                    o.disabled && "opacity-40",
                  )}
                >
                  {o.icon ? (
                    <View className={cn("h-9 w-9 items-center justify-center rounded-lg", on ? "bg-primary" : "bg-primary/10")}>
                      <Icon as={o.icon} size={18} className={on ? "text-primary-foreground" : "text-primary"} />
                    </View>
                  ) : (
                    o.left
                  )}
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className={cn("text-[15px]", on ? "font-semibold text-primary" : "font-medium")}>
                      {o.label}
                    </Text>
                    {o.description ? <Text numberOfLines={1} className="text-xs text-muted-foreground">{o.description}</Text> : null}
                  </View>
                  {on && (
                    <View className="h-6 w-6 items-center justify-center rounded-full bg-primary">
                      <Icon as={Check} size={14} strokeWidth={3} className="text-primary-foreground" />
                    </View>
                  )}
                </Pressable>
              );
            }}
          />
        </View>
        )}
      </Dialog>
    </>
  );
}
