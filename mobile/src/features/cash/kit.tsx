import * as React from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { Dialog, Icon, Input, Text } from "~/components/ui";
import { cn } from "~/lib/utils";

/* Small pieces shared by the Account and Budgets screens (the website's MoneyInput, pill chips, row menus). */

/** Amount field with the currency symbol inside (the website's MoneyInput). */
export const MoneyInput = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { currencySymbol: string; invalid?: boolean }>(
  ({ currencySymbol, ...props }, ref) => (
    <View className="relative justify-center">
      <Text className="absolute left-3 z-10 text-sm text-muted-foreground" pointerEvents="none">
        {currencySymbol}
      </Text>
      <Input ref={ref} keyboardType="decimal-pad" inputMode="decimal" placeholder="0.00" className="pl-9" {...props} />
    </View>
  ),
);
MoneyInput.displayName = "MoneyInput";

/**
 * The big centred amount (Add money, Transfer, quick add): the symbol and the digits share one line.
 * Sizes are set in style with no line height: iOS puts extra line height above the glyph, which
 * pushed the symbol below the digits.
 */
export const BigAmountInput = React.forwardRef<
  React.ComponentRef<typeof TextInput>,
  Omit<TextInputProps, "style" | "className"> & { symbol: string; color: string; symbolColor?: string; size?: number; weight?: "font-bold" | "font-semibold" }
>(({ symbol, color, symbolColor, size = 36, weight = "font-bold", ...props }, ref) => (
  <View className="flex-row items-center justify-center gap-1">
    <Text className="font-semibold" style={{ fontSize: Math.round(size * 0.66), lineHeight: undefined, color: symbolColor ?? color }} maxFontSizeMultiplier={1.2}>
      {symbol}
    </Text>
    <TextInput
      ref={ref}
      keyboardType="decimal-pad"
      inputMode="decimal"
      placeholder="0"
      maxFontSizeMultiplier={1.2}
      className={weight}
      style={{ fontSize: size, color, minWidth: 40, height: Math.round(size * 1.3), paddingVertical: 0, paddingHorizontal: 0, textAlign: "center", textAlignVertical: "center", includeFontPadding: false }}
      {...props}
    />
  </View>
));
BigAmountInput.displayName = "BigAmountInput";

/** Only digits and one decimal point (what the web's number input allows). */
export const cleanAmount = (t: string) => {
  const s = t.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const [a, ...rest] = s.split(".");
  return rest.length ? `${a}.${rest.join("").slice(0, 2)}` : a;
};

/** Rounded pill used for quick picks ("Salary", "This month", bank names). */
export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: LucideIcon }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      hitSlop={4}
      className={cn("flex-row items-center gap-1.5 rounded-full border border-border px-2.5 py-1 active:bg-accent", active && "border-primary bg-primary/10")}
    >
      {icon ? <Icon as={icon} size={14} className={active ? "text-primary" : "text-foreground"} /> : null}
      <Text className={cn("text-xs font-medium", active ? "text-primary" : "text-foreground")}>{label}</Text>
    </Pressable>
  );
}

/** Two big radio buttons side by side ("Cash in hand / Bank", "I borrowed / I lent"). */
export function RadioTiles<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon: LucideIcon }[]; label: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row gap-2">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(o.value)}
            className={cn("h-11 flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-border active:bg-accent", active && "border-primary bg-primary/10")}
          >
            <Icon as={o.icon} size={16} className={active ? "text-primary" : "text-foreground"} />
            <Text className={cn("text-sm font-medium", active ? "text-primary" : "text-foreground")}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SheetAction {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  destructive?: boolean;
}

/** The website's "⋯" dropdown menu, as a bottom sheet of actions. */
export function ActionSheet({ open, onOpenChange, title, actions }: { open: boolean; onOpenChange: (o: boolean) => void; title?: string; actions: SheetAction[] }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} size="sm" bodyClassName="gap-1 pb-2">
      {actions.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="menuitem"
          onPress={() => {
            onOpenChange(false);
            // Let the sheet close before the next one (or an alert) opens.
            setTimeout(a.onPress, 320);
          }}
          className="h-12 flex-row items-center gap-3 rounded-lg px-2 active:bg-accent"
        >
          <Icon as={a.icon} size={18} className={a.destructive ? "text-destructive" : "text-muted-foreground"} />
          <Text className={cn("text-[15px]", a.destructive && "text-destructive")}>{a.label}</Text>
        </Pressable>
      ))}
    </Dialog>
  );
}

/** Root error box under a form (the website's role="alert" paragraph). */
export function FormAlert({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View accessibilityRole="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
      <Text className="text-sm text-destructive">{message}</Text>
    </View>
  );
}

/** Thin progress track with a coloured fill. */
export function Meter({ pct, fillClassName, className, label }: { pct: number; fillClassName: string; className?: string; label?: string }) {
  const w = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 100));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(w) }}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <View className={cn("h-full rounded-full", fillClassName)} style={{ width: `${w}%` }} />
    </View>
  );
}

/**
 * Remounts a dialog's form each time it opens (the website's form.reset on open),
 * without a frame of stale values: the key changes during the render that opens it.
 */
export function useOpenSession(open: boolean) {
  const [prev, setPrev] = React.useState(open);
  const [session, setSession] = React.useState(0);
  if (open !== prev) {
    setPrev(open);
    if (open) setSession((s) => s + 1);
  }
  return session;
}
