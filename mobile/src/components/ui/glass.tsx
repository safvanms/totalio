import * as React from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";

/** iOS 26+: Apple's own Liquid Glass (UIGlassEffect) is available. */
export const LIQUID_GLASS = Platform.OS === "ios" && isLiquidGlassAvailable();

/**
 * A "liquid glass" surface. On iOS 26+ it is the system Liquid Glass material (as in the iOS Settings
 * and tab bars), which refracts and lights up under the finger when `interactive`. Elsewhere it falls back
 * to a frosted blur (`blur`) or a translucent card, with a light top edge.
 */
export function Glass({
  children,
  radius,
  interactive,
  blur,
  tint,
  className,
  style,
}: {
  children?: React.ReactNode;
  radius: number;
  /** Lights up and flexes when touched (iOS 26+). */
  interactive?: boolean;
  /** Frosted blur on the fallback (for surfaces floating over content, like the tab bar). */
  blur?: boolean;
  tint?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { dark } = useTheme();
  if (LIQUID_GLASS) {
    // Layout classes go on a plain wrapper (NativeWind styles core views); the glass fills it.
    return (
      <View className={className} style={style}>
        <GlassView
          glassEffectStyle="regular"
          isInteractive={interactive}
          tintColor={tint}
          colorScheme={dark ? "dark" : "light"}
          style={{ flexGrow: 1, borderRadius: radius, overflow: "hidden" }}
        >
          {children}
        </GlassView>
      </View>
    );
  }
  return (
    <View
      className={cn("overflow-hidden border", dark ? "border-white/[0.08]" : "border-white/70", className)}
      style={[{ borderRadius: radius }, style]}
    >
      {blur ? (
        <>
          <BlurView intensity={Platform.OS === "ios" ? 60 : 90} tint={dark ? "systemThinMaterialDark" : "systemThinMaterialLight"} style={{ position: "absolute", inset: 0 }} />
          <View pointerEvents="none" className={cn("absolute inset-0", dark ? "bg-[#1c1f2e]/40" : "bg-white/40")} />
        </>
      ) : (
        <View pointerEvents="none" className={cn("absolute inset-0", dark ? "bg-white/[0.05]" : "bg-white/70")} />
      )}
      {tint ? <View pointerEvents="none" style={{ position: "absolute", inset: 0, backgroundColor: tint }} /> : null}
      {children}
    </View>
  );
}
