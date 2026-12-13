import * as React from "react";
import { Text as RNText, type TextProps } from "react-native";
import { cn } from "~/lib/utils";

/**
 * Text in Geist with the theme colour. Unlike the web, React Native text doesn't
 * inherit colour or size from its parent, so every Text carries its own classes.
 */
export const Text = React.forwardRef<React.ComponentRef<typeof RNText>, TextProps & { className?: string }>(({ className, ...props }, ref) => (
  <RNText ref={ref} className={cn("font-normal text-[15px] text-foreground", className)} maxFontSizeMultiplier={1.6} {...props} />
));
Text.displayName = "Text";
