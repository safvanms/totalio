import * as React from "react";
import { Platform, Text as RNText, type TextProps } from "react-native";
import { cn } from "~/lib/utils";

/**
 * How far the phone's font-size setting may enlarge text. Android phones often
 * ship with a larger font scale, which made every screen look oversized and
 * clipped text inside inputs, so Android keeps the sizes the app was designed at
 * (as iOS shows them at its default size). iOS still follows Dynamic Type up to 1.6×.
 */
export const MAX_FONT_SCALE = Platform.OS === "android" ? 1 : 1.6;

/**
 * Text in Geist with the theme colour. Unlike the web, React Native text doesn't
 * inherit colour or size from its parent, so every Text carries its own classes.
 */
export const Text = React.forwardRef<React.ComponentRef<typeof RNText>, TextProps & { className?: string }>(({ className, ...props }, ref) => (
  <RNText ref={ref} className={cn("font-normal text-[16px] text-foreground", className)} maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />
));
Text.displayName = "Text";
