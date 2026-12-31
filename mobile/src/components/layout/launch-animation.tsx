import * as React from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import * as SplashScreen from "expo-splash-screen";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { Text } from "~/components/ui";

/** The native splash's look (app.config.ts → expo-splash-screen), so the hand-over is invisible. */
const SPLASH_BG = { light: "#f8f9fc", dark: "#0b0d14" };
const LOGO = 120;
/** How far the logo rises to make room for the name under it. */
const LIFT = 26;
/** The intro plays for at least this long before the app is revealed. */
const INTRO_MS = 650;
const EXIT_MS = 320;
/** After the app has mounted behind the overlay, a beat for its first layout before the exit. */
const SETTLE_MS = 80;

/** The standard iOS ease. */
const ease = Easing.bezier(0.25, 0.1, 0.25, 1);

/**
 * Opening animation, played once per launch over the first screen.
 * Starts exactly like the native splash, then the logo eases up a little as "Totalio" fades in under it,
 * and finally the whole thing fades out with a slight zoom into the app.
 * Waits for `ready` (fonts + session) before revealing, so nothing half-loaded shows behind it.
 *
 * Smoothness: building the app's screens is heavy work on both threads, so the intro settles within
 * INTRO_MS, only then is the app mounted behind the overlay (`onIntroDone`) while the logo holds still,
 * and the exit starts a few frames later, once those screens are on screen and the threads are free again.
 */
export function LaunchAnimation({ ready, dark, onIntroDone, onDone }: { ready: boolean; dark: boolean; onIntroDone?: () => void; onDone: () => void }) {
  const [introDone, setIntroDone] = React.useState(false);
  const reduceMotion = useReducedMotion();

  const intro = useSharedValue(0);
  const exit = useSharedValue(0);

  // Start on the first frame the overlay is on screen (it looks exactly like the native splash).
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = requestAnimationFrame(() => {
      void SplashScreen.hideAsync().catch(() => {});
      intro.set(withDelay(reduceMotion ? 0 : 120, withTiming(1, { duration: reduceMotion ? 200 : 480, easing: ease })));
      timer = setTimeout(() => setIntroDone(true), reduceMotion ? 300 : INTRO_MS);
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
          exit.set(withTiming(1, { duration: EXIT_MS, easing: ease }));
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

  const overlayStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.value }));
  const contentStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + exit.value * 0.12 }] }));
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -LIFT * intro.value }] }));
  const nameStyle = useAnimatedStyle(() => ({
    opacity: intro.value,
    transform: [{ translateY: LOGO / 2 - LIFT * intro.value + 34 + (1 - intro.value) * 8 }],
  }));

  return (
    <Animated.View pointerEvents={introDone && ready ? "none" : "auto"} style={[StyleSheet.absoluteFill, overlayStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? SPLASH_BG.dark : SPLASH_BG.light }]} />
      <Animated.View style={[styles.center, contentStyle]}>
        <Animated.View style={[styles.layer, logoStyle]}>
          <Image source={require("../../../assets/splash-icon.png")} style={{ width: LOGO, height: LOGO }} contentFit="contain" />
        </Animated.View>
        <Animated.View style={[styles.layer, nameStyle]}>
          <Text className="text-[30px] font-bold tracking-tight text-foreground">
            Total<Text className="text-[30px] font-bold tracking-tight text-primary">io</Text>
          </Text>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  layer: { position: "absolute" },
});
