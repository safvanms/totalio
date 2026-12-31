import * as React from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import * as SplashScreen from "expo-splash-screen";
import Animated, { Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Text } from "~/components/ui";
import { alpha, PALETTES } from "~/lib/theme";

/** The native splash's look (app.config.ts → expo-splash-screen), so the hand-over is invisible. */
const SPLASH_BG = { light: "#f8f9fc", dark: "#0b0d14" };
const LOGO = 120;
/** How far the logo rises to make room for the name under it. */
const LIFT = 34;
const NAME = ["T", "o", "t", "a", "l", "i", "o"];
/** Letter reveal: each letter starts STAGGER s after the previous and takes LETTER s. */
const STAGGER = 0.045;
const LETTER = 0.28;
const WORD_S = STAGGER * (NAME.length - 1) + LETTER;
/** The intro plays for at least this long before the app is revealed. */
const INTRO_MS = 900;
const EXIT_MS = 420;
/** After the app has mounted behind the overlay, a beat for its first layout before the exit. */
const SETTLE_MS = 120;

const easeOut = Easing.bezier(0.22, 1, 0.36, 1);
const clamp01 = (v: number) => {
  "worklet";
  return Math.min(1, Math.max(0, v));
};

/**
 * Opening animation, played once per launch over the first screen.
 * Starts exactly like the native splash, then: the logo breathes in and springs up,
 * brand-coloured ripples and a soft glow spread behind it, "Totalio" rises in letter by letter,
 * and finally the logo zooms through the screen as the backdrop dissolves into the app.
 * Waits for `ready` (fonts + session) before revealing, so nothing half-loaded shows behind it.
 *
 * Smoothness: building the app's screens is heavy work on both threads, and doing it while the logo
 * moves made the intro stutter. So every intro motion settles within INTRO_MS, only then is the app
 * mounted behind the overlay (`onIntroDone`) while the logo holds still, and the exit starts a few
 * frames later, once those screens are on screen and the threads are free again.
 */
export function LaunchAnimation({ ready, dark, onIntroDone, onDone }: { ready: boolean; dark: boolean; onIntroDone?: () => void; onDone: () => void }) {
  const [introDone, setIntroDone] = React.useState(false);
  const reduceMotion = useReducedMotion();
  const primary = PALETTES[dark ? "dark" : "light"].primary;

  const logoScale = useSharedValue(1);
  const lift = useSharedValue(0);
  const glow = useSharedValue(0);
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);
  const word = useSharedValue(0);
  const exit = useSharedValue(0);

  // Start on the first frame the overlay is on screen (it looks exactly like the native splash).
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = requestAnimationFrame(() => {
      void SplashScreen.hideAsync().catch(() => {});
      if (reduceMotion) {
        for (const v of [lift, glow, ring1, ring2, word]) v.set(withTiming(1, { duration: 250 }));
        timer = setTimeout(() => setIntroDone(true), 350);
        return;
      }
      logoScale.set(withSequence(withTiming(0.86, { duration: 180, easing: Easing.inOut(Easing.quad) }), withSpring(1, { damping: 9, stiffness: 170, mass: 0.8 })));
      lift.set(withDelay(180, withSpring(1, { damping: 15, stiffness: 120 })));
      glow.set(withDelay(170, withTiming(1, { duration: 550, easing: easeOut })));
      ring1.set(withDelay(180, withTiming(1, { duration: 640, easing: Easing.out(Easing.cubic) })));
      ring2.set(withDelay(260, withTiming(1, { duration: 640, easing: Easing.out(Easing.cubic) })));
      word.set(withDelay(280, withTiming(1, { duration: WORD_S * 1000, easing: Easing.linear })));
      timer = setTimeout(() => setIntroDone(true), INTRO_MS);
    });
    return () => {
      cancelAnimationFrame(id);
      if (timer) clearTimeout(timer);
    };
    // Runs once per launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (introDone) onIntroDone?.();
  }, [introDone, onIntroDone]);

  React.useEffect(() => {
    if (!ready || !introDone) return;
    // The app mounts in this same commit: let two frames go by (and a beat for its first layout)
    // so the exit doesn't share frames with building the screens.
    let raf = 0;
    let start: ReturnType<typeof setTimeout> | undefined;
    let done: ReturnType<typeof setTimeout> | undefined;
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        start = setTimeout(() => {
          exit.set(withTiming(1, { duration: EXIT_MS, easing: Easing.in(Easing.cubic) }));
          done = setTimeout(onDone, EXIT_MS + 20);
        }, SETTLE_MS);
      });
    });
    return () => {
      cancelAnimationFrame(raf);
      if (start) clearTimeout(start);
      if (done) clearTimeout(done);
    };
  }, [ready, introDone, exit, onDone]);

  // Never get stuck on the splash: if something keeps the app from loading, still hide the native one.
  React.useEffect(() => {
    const t = setTimeout(() => void SplashScreen.hideAsync().catch(() => {}), 4000);
    return () => clearTimeout(t);
  }, []);

  const stageStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -LIFT * lift.value }] }));
  const logoStyle = useAnimatedStyle(() => ({
    // Zoom through the screen on exit.
    transform: [{ scale: logoScale.value * (1 + exit.value * exit.value * 9) }],
    opacity: 1 - clamp01(exit.value * 1.5),
  }));
  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.4 + glow.value * 0.6 + exit.value * 1.5 }],
    opacity: glow.value * (1 - exit.value),
  }));
  const ring1Style = useAnimatedStyle(() => ({ transform: [{ scale: 0.7 + ring1.value * 1.9 }], opacity: ring1.value > 0 ? (1 - ring1.value) * 0.55 : 0 }));
  const ring2Style = useAnimatedStyle(() => ({ transform: [{ scale: 0.7 + ring2.value * 1.9 }], opacity: ring2.value > 0 ? (1 - ring2.value) * 0.4 : 0 }));
  const nameStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: LOGO / 2 - LIFT * lift.value + 38 - exit.value * 10 }],
    opacity: 1 - clamp01(exit.value * 2.2),
  }));
  const bgStyle = useAnimatedStyle(() => ({ opacity: 1 - clamp01((exit.value - 0.3) / 0.7) }));

  const ring = { width: LOGO, height: LOGO, borderRadius: LOGO / 2, borderWidth: 2, borderColor: primary };

  return (
    <View pointerEvents={introDone && ready ? "none" : "auto"} style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? SPLASH_BG.dark : SPLASH_BG.light }, bgStyle]} />
      <View style={styles.center}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, stageStyle]}>
          <Animated.View style={[styles.layer, { width: 220, height: 220, borderRadius: 110, backgroundColor: alpha(primary, dark ? 0.22 : 0.13) }, glowStyle]} />
          <Animated.View style={[styles.layer, ring, ring1Style]} />
          <Animated.View style={[styles.layer, ring, ring2Style]} />
          <Animated.View style={[styles.layer, logoStyle]}>
            <Image source={require("../../../assets/splash-icon.png")} style={{ width: LOGO, height: LOGO }} contentFit="contain" />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.layer, styles.row, nameStyle]}>
          {NAME.map((ch, i) => (
            <Letter key={i} ch={ch} index={i} accent={i >= 5} progress={word} />
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

/** One letter of the name, rising and fading in on its own slot of the shared progress. */
function Letter({ ch, index, accent, progress }: { ch: string; index: number; accent: boolean; progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const p = clamp01((progress.value * WORD_S - index * STAGGER) / LETTER);
    const e = 1 - (1 - p) ** 3;
    return { opacity: e, transform: [{ translateY: (1 - e) * 18 }, { scale: 0.85 + e * 0.15 }] };
  });
  return (
    <Animated.View style={style}>
      <Text className={`text-[34px] font-bold tracking-tight ${accent ? "text-primary" : "text-foreground"}`}>{ch}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  layer: { position: "absolute" },
  row: { flexDirection: "row" },
});
