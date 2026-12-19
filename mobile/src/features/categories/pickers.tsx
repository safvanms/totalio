import * as React from "react";
import { Pressable, View } from "react-native";
import { Check, type LucideIcon } from "lucide-react-native";
import { CATEGORY_COLORS, CATEGORY_ICONS, ICON_NAMES } from "@/lib/constants";
import { suggestIcons } from "@/lib/icon-match";
import { Icon, Input, Text } from "~/components/ui";
import { cn } from "~/lib/utils";

const HEX = /^#[0-9a-fA-F]{6}$/;

/** The website's ColorPicker: preset swatches plus a custom colour (typed as #rrggbb on the phone). */
export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const custom = !CATEGORY_COLORS.includes(value.toLowerCase());
  const [editing, setEditing] = React.useState(false);
  const [hex, setHex] = React.useState(value);
  React.useEffect(() => setHex(value), [value]);
  return (
    <View className="gap-2.5">
      <View className="flex-row flex-wrap items-center gap-2" accessibilityRole="radiogroup" accessibilityLabel="Colour">
        {CATEGORY_COLORS.map((c) => {
          const active = value.toLowerCase() === c;
          return (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={c}
              onPress={() => onChange(c)}
              hitSlop={2}
              className="h-10 w-10 items-center justify-center rounded-full"
              style={active ? { borderWidth: 2, borderColor: c } : undefined}
            >
              <View className={cn("items-center justify-center rounded-full", active ? "h-7 w-7" : "h-9 w-9")} style={{ backgroundColor: c }}>
                {active ? <Check color="#fff" size={15} strokeWidth={3} /> : null}
              </View>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Custom colour"
          onPress={() => setEditing((e) => !e)}
          className="h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-input"
        >
          {custom ? <View className="h-7 w-7 rounded-full" style={{ backgroundColor: value }} /> : <Text className="text-xs font-medium text-muted-foreground">+</Text>}
        </Pressable>
      </View>
      {editing ? (
        <View className="flex-row items-center gap-2">
          <View className="h-9 w-9 rounded-lg border border-border" style={{ backgroundColor: HEX.test(hex) ? hex : "transparent" }} />
          <Input
            value={hex}
            onChangeText={(t) => {
              const v = (t.startsWith("#") ? t : `#${t}`).slice(0, 7);
              setHex(v);
              if (HEX.test(v)) onChange(v.toLowerCase());
            }}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={7}
            placeholder="#257de0"
            invalid={!HEX.test(hex)}
            className="flex-1 font-mono"
            accessibilityLabel="Custom colour (hex)"
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Every category icon, as on the website. With `name` (the category's name as typed), the icons that fit
 * it come first under "Suggested", and the rest follow under "All icons".
 */
export function IconPicker({ value, onChange, color, name = "" }: { value: string; onChange: (i: string) => void; color: string; name?: string }) {
  const suggested = suggestIcons(name, ICON_NAMES);
  const rest = suggested.length ? ICON_NAMES.filter((n) => !suggested.includes(n)) : ICON_NAMES;
  const tile = (icon: string) => {
    const I = CATEGORY_ICONS[icon] as unknown as LucideIcon;
    const active = value === icon;
    return (
      <Pressable
        key={icon}
        accessibilityRole="radio"
        accessibilityState={{ checked: active }}
        accessibilityLabel={icon}
        onPress={() => onChange(icon)}
        className={cn("h-11 w-11 items-center justify-center rounded-lg border border-transparent active:bg-accent")}
        style={active ? { borderColor: color, backgroundColor: `${color}1a` } : undefined}
      >
        {active ? <I color={color} size={18} /> : <Icon as={I} size={18} className="text-muted-foreground" />}
      </Pressable>
    );
  };
  return (
    <View className="gap-3" accessibilityRole="radiogroup" accessibilityLabel="Icon">
      {suggested.length > 0 && (
        <View className="rounded-xl bg-muted/50 p-2">
          <Text className="mb-1.5 px-1 text-xs font-medium text-muted-foreground">Suggested</Text>
          <View className="flex-row flex-wrap gap-1.5">{suggested.map(tile)}</View>
        </View>
      )}
      <View>
        {suggested.length > 0 && <Text className="mb-1.5 px-1 text-xs font-medium text-muted-foreground">All icons</Text>}
        <View className="flex-row flex-wrap gap-1.5">{rest.map(tile)}</View>
      </View>
    </View>
  );
}

