import * as React from "react";
import { Pressable, Switch as RNSwitch, View, type ViewProps } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { Check, Minus } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { Text } from "./text";
import { Icon } from "./icon";

/* Badge, Separator, Skeleton, Checkbox, Switch, Segmented: the website's primitives on the phone. */

const BADGE = {
  default: ["bg-primary/10", "text-primary"],
  secondary: ["bg-secondary", "text-secondary-foreground"],
  success: ["bg-success/10", "text-success"],
  warning: ["bg-warning/15", "text-warning"],
  destructive: ["bg-destructive/10", "text-destructive"],
  outline: ["border border-border", "text-foreground"],
} as const;

export function Badge({ variant = "default", className, textClassName, icon, children }: { variant?: keyof typeof BADGE; className?: string; textClassName?: string; icon?: React.ComponentProps<typeof Icon>["as"]; children: React.ReactNode }) {
  const [box, text] = BADGE[variant];
  return (
    <View className={cn("flex-row items-center gap-1 self-start rounded-md px-2 py-0.5", box, className)}>
      {icon ? <Icon as={icon} size={12} className={text} /> : null}
      <Text className={cn("text-xs font-medium", text, textClassName)}>{children}</Text>
    </View>
  );
}

export const Separator = ({ className, vertical }: { className?: string; vertical?: boolean }) => (
  <View className={cn("bg-border", vertical ? "h-full w-px" : "h-px w-full", className)} />
);

export function Skeleton({ className, style, ...props }: ViewProps & { className?: string }) {
  const o = useSharedValue(1);
  React.useEffect(() => {
    o.value = withRepeat(withTiming(0.45, { duration: 900 }), -1, true);
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View className={cn("rounded-md bg-muted", className)} style={[anim, style]} {...props} />;
}

export function Checkbox({ checked, onCheckedChange, disabled, className, label }: { checked: boolean | "indeterminate"; onCheckedChange?: (v: boolean) => void; disabled?: boolean; className?: string; label?: React.ReactNode }) {
  const on = checked === true || checked === "indeterminate";
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: checked === "indeterminate" ? "mixed" : checked, disabled }}
      hitSlop={12}
      disabled={disabled}
      onPress={() => onCheckedChange?.(!(checked === true))}
      className={cn("flex-row items-center gap-2.5", disabled && "opacity-50", className)}
    >
      <View className={cn("h-[20px] w-[20px] items-center justify-center rounded-[6px] border", on ? "border-primary bg-primary" : "border-input bg-card")}>
        {on ? <Icon as={checked === "indeterminate" ? Minus : Check} size={14} strokeWidth={3} className="text-primary-foreground" /> : null}
      </View>
      {typeof label === "string" ? <Text className="flex-1 text-sm">{label}</Text> : label}
    </Pressable>
  );
}

export function Switch({ checked, onCheckedChange, disabled, accessibilityLabel }: { checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  return (
    <RNSwitch
      value={checked}
      onValueChange={onCheckedChange}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      trackColor={{ true: colors.primary, false: colors.input }}
      thumbColor="#ffffff"
      ios_backgroundColor={colors.input}
    />
  );
}

/** Tabs / segmented control (the website's Tabs, as a pill row). */
export function Segmented<T extends string>({ value, onChange, options, className, size = "default" }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: React.ComponentProps<typeof Icon>["as"] }[]; className?: string; size?: "default" | "sm" }) {
  return (
    <View className={cn("flex-row rounded-lg bg-muted p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            className={cn("flex-1 flex-row items-center justify-center gap-1.5 rounded-md", size === "sm" ? "h-8 px-2" : "h-9 px-3", active ? "bg-card shadow-sm" : "shadow-none")}
          >
            {o.icon ? <Icon as={o.icon} size={14} className={active ? "text-foreground" : "text-muted-foreground"} /> : null}
            <Text numberOfLines={1} className={cn("text-[13px] font-medium", active ? "text-foreground" : "text-muted-foreground")}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
