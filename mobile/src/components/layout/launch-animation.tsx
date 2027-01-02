import * as React from "react";
import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import * as SplashScreen from "expo-splash-screen";
import { useIsRestoring } from "@tanstack/react-query";
import Animated, { Easing, FadeIn, interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { Fingerprint } from "lucide-react-native";
import { Button, Text } from "~/components/ui";
import { systemDarkAtLaunch } from "~/lib/theme-preference";
import { useLock } from "~/stores/lock-store";
import { useAuth } from "~/stores/auth-store";

/** The native splash's look (app.config.ts → expo-splash-screen), so the hand-over is invisible. */
const SPLASH_BG = { light: "#f8f9fc", dark: "#0b0d14" };
const LOGO = 120;
/** How far the logo rises to make room for the name under it. */
const LIFT = 26;
/** The logo rising and the name fading in. */
const RISE_MS = 720;
/** The intro plays for at least this long before the app is revealed. */
const INTRO_MS = 900;
const EXIT_MS = 320;
/** After the app has mounted behind the overlay, a beat for its first layout (and its cards' fade-in) before the exit. */
const SETTLE_MS = 180;
/** The longest the hand-over from the native splash waits for the logo to be drawn. */
const LOGO_WAIT_MS = 600;

/** The standard iOS ease. */
const ease = Easing.bezier(0.25, 0.1, 0.25, 1);
/** A soft ease-out for the rise: starts gently, settles with no bounce. */
const rise = Easing.bezier(0.33, 0, 0.15, 1);

/*
 * The native splash fades into this overlay (instead of vanishing in one frame), so a slight
 * difference in the logo's size or place between the two is never seen as a jump.
 */
SplashScreen.setOptions({ fade: true, duration: 300 });

/**
 * Opening animation, played once per launch over the first screen.
 * Starts exactly like the native splash, then the logo eases up a little as "Totalio" fades in under it,
 * and finally the whole thing fades out with a slight zoom into the app.
 * Waits for `ready` (fonts + session) before revealing, so nothing half-loaded shows behind it.
 *
 * App lock on: `hold` keeps it still on the splash look while Face ID / fingerprint is asked
 * (the prompt is started by <LockOverlay> underneath), with Unlock / Sign out if that's cancelled.
 * Only after a successful unlock does the intro play and the dashboard appear.
 *
 * Theme: the native splash follows the phone's light/dark, so the backdrop starts in that colour
 * and fades into the theme chosen in Settings, rather than switching all at once.
 *
 * No flash: the native splash is only hidden once this overlay's logo has actually been drawn (an image
 * still decoding showed a blank frame, then the logo popping in), and the app is only revealed once the
 * saved data has been read back (otherwise it showed empty placeholders that then filled in).
 *
 * Smoothness: building the app's screens is heavy work on both threads, so the intro settles within
 * INTRO_MS, only then is the app mounted behind the overlay (`onIntroDone`) while the logo holds still,
 * and the exit starts a few frames later, once those screens are on screen and the threads are free again.
 */
export function LaunchAnimation({
  ready: appReady,
  fontsReady,
  dark,
  hold = false,
  onIntroDone,
  onDone,
}: {
  ready: boolean;
  /** The name is drawn in Geist: the intro waits for it, or the name appears in the phone's font and then switches (a blink). */
  fontsReady: boolean;
  dark: boolean;
  hold?: boolean;
  onIntroDone?: () => void;
  onDone: () => void;
}) {
  const [introDone, setIntroDone] = React.useState(false);
  // Saved data still being read back: keep the overlay up, so the first screen shows filled in.
  const restoring = useIsRestoring();
  const ready = appReady && !restoring;
  // The logo is on screen (or we stopped waiting for it): only then does the native splash go.
  const [logoShown, setLogoShown] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setLogoShown(true), LOGO_WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  const reduceMotion = useReducedMotion();

  const intro = useSharedValue(0);
  const exit = useSharedValue(0);
  /** 0 = the native splash's colour (phone theme), 1 = the chosen theme's. */
  const tone = useSharedValue(0);

  // First frame on screen (it looks exactly like the native splash): hand over from the native one,
  // and ease the backdrop into the chosen theme.
  React.useEffect(() => {
    if (!logoShown) return;
    const id = requestAnimationFrame(() => {
      void SplashScreen.hideAsync().catch(() => {});
      tone.set(withTiming(1, { duration: reduceMotion ? 0 : 420, easing: ease }));
    });
    return () => cancelAnimationFrame(id);
  }, [logoShown, tone, reduceMotion]);

  // The intro itself: as soon as nothing holds it (after unlocking, when the app lock is on).
  React.useEffect(() => {
    if (hold || !logoShown || !fontsReady) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = requestAnimationFrame(() => {
      intro.set(withDelay(reduceMotion ? 0 : 160, withTiming(1, { duration: reduceMotion ? 200 : RISE_MS, easing: rise })));
      timer = setTimeout(() => setIntroDone(true), reduceMotion ? 300 : INTRO_MS);
    });
    return () => {
      cancelAnimationFrame(id);
      if (timer) clearTimeout(timer);
    };
  }, [hold, logoShown, fontsReady, intro, reduceMotion]);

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

  const from = systemDarkAtLaunch ? SPLASH_BG.dark : SPLASH_BG.light;
  const to = dark ? SPLASH_BG.dark : SPLASH_BG.light;
  const overlayStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.value }));
  const bgStyle = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(tone.value, [0, 1], [from, to]) }));
  const contentStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + exit.value * 0.12 }] }));
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -LIFT * intro.value }] }));
  // The name fades in once the logo has started making room for it, so the two never overlap.
  const nameStyle = useAnimatedStyle(() => ({
    opacity: interpolate(intro.value, [0.2, 0.9], [0, 1], "clamp"),
    transform: [{ translateY: LOGO / 2 - LIFT * intro.value + 34 + (1 - intro.value) * 10 }],
  }));

  return (
    <Animated.View pointerEvents={introDone && ready ? "none" : "auto"} style={[StyleSheet.absoluteFill, overlayStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, bgStyle]} />
      <Animated.View style={[styles.center, contentStyle]}>
        <Animated.View style={[styles.layer, logoStyle]}>
          <Image source={require("../../../assets/splash-icon.png")} style={{ width: LOGO, height: LOGO }} contentFit="contain" priority="high" transition={0} onDisplay={() => setLogoShown(true)} />
        </Animated.View>
        {/* Not drawn until its font is in, so no frame ever shows it in the wrong font */}
        {fontsReady ? <Animated.View style={[styles.layer, nameStyle]}>
          <Text className="text-[30px] font-bold tracking-tight text-foreground">
            Total<Text className="text-[30px] font-bold tracking-tight text-primary">io</Text>
          </Text>
        </Animated.View> : null}
      </Animated.View>
      {hold ? <LaunchUnlock /> : null}
    </Animated.View>
  );
}

/** Under the logo while the app is locked at launch, once Face ID / fingerprint was cancelled or failed. */
function LaunchUnlock() {
  const failed = useLock((s) => s.failed);
  const unlock = useLock((s) => s.unlock);
  const signOut = useAuth((s) => s.signOut);
  if (!failed) return null;
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.unlock}>
      <Text className="text-center text-sm text-muted-foreground">Totalio is locked. Unlock to see your money data.</Text>
      <Button icon={Fingerprint} size="lg" onPress={() => void unlock()} className="w-full">
        Unlock
      </Button>
      <Button variant="ghost" onPress={() => void signOut()}>
        Sign out instead
      </Button>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  layer: { position: "absolute" },
  unlock: { position: "absolute", left: 32, right: 32, bottom: 72, alignItems: "center", gap: 12 },
});
