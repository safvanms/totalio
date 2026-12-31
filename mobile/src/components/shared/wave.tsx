import * as React from "react";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";

const STEP = 180; // 10% of the website's 1.8 s wave
const ease = Easing.inOut(Easing.ease);
const to = (deg: number) => withTiming(deg, { duration: STEP, easing: ease });

/**
 * 👋 that waves when it appears, like the website's dashboard greeting (tailwind `animate-wave`:
 * 1.8 s, twice, turning from near the wrist). Waits a beat so it plays after the opening animation.
 */
export function WavingHand({ size = 24, delay = 650 }: { size?: number; delay?: number }) {
  const reduceMotion = useReducedMotion();
  const deg = useSharedValue(0);
  React.useEffect(() => {
    if (reduceMotion) return;
    // 0 → 14 → −8 → 14 → −4 → 10 → 0, then rest for the remaining 40% of the cycle.
    deg.set(withDelay(delay, withRepeat(withSequence(to(14), to(-8), to(14), to(-4), to(10), to(0), withTiming(0, { duration: STEP * 4 })), 2)));
  }, [deg, delay, reduceMotion]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${deg.value}deg` }] }));
  return (
    <Animated.Text accessible={false} importantForAccessibility="no" style={[{ fontSize: size, lineHeight: size * 1.3, transformOrigin: "70% 70%" }, style]}>
      👋
    </Animated.Text>
  );
}
