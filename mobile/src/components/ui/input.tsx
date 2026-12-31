import * as React from "react";
import { Platform, TextInput, View, type TextInputProps } from "react-native";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { MAX_FONT_SCALE, Text } from "./text";

/** Android pads text inside an input for accents, which pushed the text off-centre and clipped it in a 44px box. */
const ANDROID_INPUT = Platform.OS === "android" ? { includeFontPadding: false, paddingVertical: 0, textAlignVertical: "center" as const } : null;

/* Input / Textarea / Label / Field, styled like the website's primitives. */
export const Input = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { className?: string; invalid?: boolean }>(
  ({ className, invalid, editable = true, ...props }, ref) => {
    const { colors } = useTheme();
    const [focused, setFocused] = React.useState(false);
    return (
      <TextInput
        ref={ref}
        editable={editable}
        placeholderTextColor={colors.mutedForeground + "b3"}
        selectionColor={colors.primary}
        maxFontSizeMultiplier={Platform.OS === "android" ? MAX_FONT_SCALE : undefined}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        className={cn(
          "h-11 w-full rounded-lg border border-input bg-card px-3 font-normal text-base text-foreground",
          focused && "border-primary",
          invalid && "border-destructive",
          !editable && "opacity-50",
          className,
        )}
        {...props}
        style={props.multiline ? [ANDROID_INPUT && { includeFontPadding: false }, props.style] : [ANDROID_INPUT, props.style]}
      />
    );
  },
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { className?: string }>(({ className, ...props }, ref) => (
  <Input ref={ref} multiline textAlignVertical="top" className={cn("h-auto min-h-[80px] py-2", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Label = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <Text className={cn("text-[14px] font-medium leading-none text-foreground/90", className)}>{children}</Text>
);

/** Label + control + error/hint, consistent spacing for every form (as on the website). */
export function Field({
  label,
  error,
  hint,
  required,
  className,
  children,
}: {
  label?: React.ReactNode;
  error?: string;
  hint?: React.ReactNode;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <View className={cn("min-w-0 gap-1.5", className)}>
      {label ? (
        <Label>
          {label}
          {required ? <Text className="text-[14px] text-destructive"> *</Text> : null}
        </Label>
      ) : null}
      {children}
      {error ? (
        <Text accessibilityRole="alert" className="text-xs font-medium text-destructive">
          {error}
        </Text>
      ) : hint ? (
        typeof hint === "string" ? <Text className="text-xs text-muted-foreground">{hint}</Text> : hint
      ) : null}
    </View>
  );
}
