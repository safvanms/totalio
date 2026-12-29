import * as React from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useIsFetching } from "@tanstack/react-query";
import { alpha, useTheme } from "~/lib/theme";
import { useWelcome } from "~/stores/welcome-store";

/** Shown at least this long, so it never just flickers */
const MIN_MS = 900;
/** And never longer than this, whatever is still loading */
const MAX_MS = 6000;
const SIZE = 72;
const FADE_MS = 200;

/**
 * The animated logo over the whole screen right after a successful sign-in,
 * until the first data has loaded. Drawn natively (the logo breathing, with a
 * soft brand glow), not in a web view, and faded out with a plain timing rather
 * than a layout animation: both were sources of iOS crashes.
 */
export function WelcomeLoader() {
  const since = useWelcome((s) => s.since);
  const done = useWelcome((s) => s.done);
  const fetching = useIsFetching();
  const { colors } = useTheme();
  const [tick, setTick] = React.useState(0);
  // Kept on screen for the fade after the loading ends.
  const [prevSince, setPrevSince] = React.useState(since);
  const [fading, setFading] = React.useState(false);
  if (prevSince !== since) {
    setPrevSince(since);
    setFading(since === null);
  }
  const shown = since !== null || fading;

  React.useEffect(() => {
    if (since === null) return;
    const elapsed = Date.now() - since;
    if ((fetching === 0 && elapsed >= MIN_MS) || elapsed >= MAX_MS) {
      done();
      return;
    }
    const t = setTimeout(() => setTick((n) => n + 1), fetching === 0 ? MIN_MS - elapsed : Math.min(MAX_MS - elapsed, 500));
    return () => clearTimeout(t);
  }, [since, fetching, tick, done]);

  const opacity = useSharedValue(since !== null ? 1 : 0);
  const pulse = useSharedValue(0);

  React.useEffect(() => {
    if (since !== null) {
      opacity.set(withTiming(1, { duration: 120 }));
      pulse.set(0);
      pulse.set(withRepeat(withSequence(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 700, easing: Easing.inOut(Easing.quad) })), -1));
      return;
    }
    opacity.set(withTiming(0, { duration: FADE_MS }));
    const t = setTimeout(() => {
      cancelAnimation(pulse);
      setFading(false);
    }, FADE_MS + 30);
    return () => clearTimeout(t);
  }, [since, opacity, pulse]);

  const wrapStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ scale: 0.94 + pulse.value * 0.08 }] }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.35 + pulse.value * 0.4, transform: [{ scale: 0.9 + pulse.value * 0.35 }] }));

  if (!shown) return null;
  return (
    <Animated.View
      pointerEvents={since !== null ? "auto" : "none"}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, alignItems: "center", justifyContent: "center", zIndex: 90, elevation: 90 }, wrapStyle]}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
    >
      <View style={{ width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" }} pointerEvents="none">
        <Animated.View style={[{ position: "absolute", width: SIZE * 1.6, height: SIZE * 1.6, borderRadius: SIZE * 0.8, backgroundColor: alpha("#8b5cf6", 0.22) }, glowStyle]} />
        <Animated.View style={[{ width: SIZE, height: SIZE, borderRadius: SIZE * 0.22, overflow: "hidden" }, logoStyle]}>
          <Image source={require("../../../assets/brand-logo.png")} style={{ width: SIZE, height: SIZE }} contentFit="contain" />
        </Animated.View>
      </View>
    </Animated.View>
  );
}
