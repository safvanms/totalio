import * as React from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { alpha, useTheme } from "~/lib/theme";

const ease = Easing.bezier(0.25, 0.1, 0.25, 1);
/** Card corners (rounded-xl) plus the ring's gap, so the ring hugs the card. */
const GAP = 4;
const RADIUS = 12 + GAP;

/**
 * Wraps a section and, each time `pulse` changes to a new number, briefly draws a ring and a soft tint
 * around it: shows which card you were brought to (e.g. "Savings" from the More page).
 * Fades in, holds a moment, fades out. Never blocks touches.
 */
export function Spotlight({ pulse, children, ...props }: ViewProps & { pulse: number }) {
  const { colors, dark } = useTheme();
  const reduceMotion = useReducedMotion();
  const glow = useSharedValue(0);

  React.useEffect(() => {
    if (!pulse) return;
    glow.set(0);
    glow.set(
      withSequence(
        withDelay(reduceMotion ? 0 : 280, withTiming(1, { duration: reduceMotion ? 0 : 220, easing: ease })),
        withDelay(1100, withTiming(0, { duration: reduceMotion ? 0 : 600, easing: ease })),
      ),
    );
  }, [pulse, glow, reduceMotion]);

  const ring = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ scale: 0.985 + glow.value * 0.015 }] }));

  return (
    <View {...props}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            borderColor: alpha(colors.primary, dark ? 0.75 : 0.6),
            backgroundColor: alpha(colors.primary, dark ? 0.08 : 0.05),
            shadowColor: colors.primary,
          },
          ring,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    position: "absolute",
    top: -GAP,
    left: -GAP,
    right: -GAP,
    bottom: -GAP,
    borderRadius: RADIUS,
    borderWidth: 2,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
});
