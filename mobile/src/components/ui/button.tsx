import * as React from "react";
import { ActivityIndicator, Pressable, View, type PressableProps } from "react-native";
import * as Haptics from "expo-haptics";
import type { LucideIcon } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { Text } from "./text";
import { Icon } from "./icon";

/* Every variant sets a shadow class (shadow-none included): NativeWind shadows use CSS
   variables, and a view that starts using variables after its first render must remount
   (a dev-only crash when NativeWind prints its warning). */
/* Same variants and sizes as the website's Button (src/components/ui/button.tsx), phone sizes. */
const VARIANT = {
  default: { box: "bg-primary shadow-sm", text: "text-primary-foreground", spinner: "#fff" },
  destructive: { box: "bg-destructive shadow-sm", text: "text-destructive-foreground", spinner: "#fff" },
  success: { box: "bg-success shadow-sm", text: "text-success-foreground", spinner: "#fff" },
  /* Light: crisp white with a hairline border and a soft 1px lift (OUTLINE_LIFT), pressing tints it grey
     (fading a white button just looks washed out). Dark: the card colour, as before. */
  outline: { box: "border border-black/[0.09] bg-white shadow-none active:bg-slate-100 dark:border-input dark:bg-card dark:active:bg-accent", text: "text-foreground", spinner: undefined },
  secondary: { box: "bg-secondary shadow-none", text: "text-secondary-foreground", spinner: undefined },
  ghost: { box: "shadow-none", text: "text-foreground", spinner: undefined },
  link: { box: "shadow-none", text: "text-primary underline", spinner: undefined },
} as const;

const SIZE = {
  default: { box: "h-11 px-4 rounded-lg", text: "text-[15px]", icon: 16 },
  sm: { box: "h-10 px-3 rounded-lg", text: "text-[14px]", icon: 16 },
  xs: { box: "h-8 px-2.5 rounded-md", text: "text-xs", icon: 14 },
  lg: { box: "h-12 px-6 rounded-lg", text: "text-[15px]", icon: 18 },
  icon: { box: "h-11 w-11 rounded-lg", text: "text-sm", icon: 18 },
  "icon-sm": { box: "h-10 w-10 rounded-lg", text: "text-sm", icon: 16 },
} as const;

const OUTLINE_LIFT = { shadowColor: "#1e1b4b", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 } as const;

export type ButtonVariant = keyof typeof VARIANT;
export type ButtonSize = keyof typeof SIZE;

export interface ButtonProps extends Omit<PressableProps, "children"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  className?: string;
  textClassName?: string;
  /** Light tap feedback (default on for primary actions) */
  haptic?: boolean;
  children?: React.ReactNode;
}

export const Button = React.forwardRef<React.ComponentRef<typeof View>, ButtonProps>(
  ({ variant = "default", size = "default", loading, disabled, icon, iconRight, className, textClassName, haptic, children, onPress, style, ...props }, ref) => {
    const { dark } = useTheme();
    const v = VARIANT[variant];
    const s = SIZE[size];
    const off = disabled || loading;
    return (
      <Pressable
        ref={ref}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!off, busy: !!loading }}
        disabled={off}
        onPress={(e) => {
          if (haptic ?? variant === "default") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onPress?.(e);
        }}
        className={cn("flex-row items-center justify-center gap-2", variant !== "outline" && "active:opacity-80", s.box, v.box, off && "opacity-50", className)}
        style={variant === "outline" && !dark && typeof style !== "function" ? [OUTLINE_LIFT, style] : style}
        {...props}
      >
        {loading ? (
          <ActivityIndicator size="small" color={v.spinner} />
        ) : icon ? (
          <Icon as={icon} size={s.icon} className={v.text} />
        ) : null}
        {typeof children === "string" || typeof children === "number" ? (
          <Text numberOfLines={1} className={cn("font-medium", s.text, v.text, textClassName)}>
            {children}
          </Text>
        ) : (
          children
        )}
        {iconRight && !loading && <Icon as={iconRight} size={s.icon} className={v.text} />}
      </Pressable>
    );
  },
);
Button.displayName = "Button";
