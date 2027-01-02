import "~/lib/crypto-polyfill"; // Web Crypto for end-to-end encrypted accounts (before anything that encrypts)
import "../global.css";
import "~/lib/sync"; // defines the background sync task (must run at startup)
import * as React from "react";
import { View } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import {
  useFonts,
  Geist_100Thin,
  Geist_200ExtraLight,
  Geist_300Light,
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
  Geist_700Bold,
  Geist_800ExtraBold,
  Geist_900Black,
} from "@expo-google-fonts/geist";
import { ThemeProvider, DarkTheme, DefaultTheme } from "expo-router";
import { onAppStart, queryClient, persistOptions, persister } from "~/lib/query-client";
import { useAuth, onSignOut, onSessionReset } from "~/stores/auth-store";
import { resetOutbox } from "~/lib/outbox";
import { useVaultStore } from "@/stores/vault-store";
import { useLock, watchAppLock } from "~/stores/lock-store";
import { on } from "~/lib/events";
import { applyThemePreference } from "~/lib/theme-preference";
import { useTheme } from "~/lib/theme";
import { openFromNotification, unregisterPush } from "~/lib/notifications";
import { unregisterBackgroundSync } from "~/lib/sync";
import { cancelEmiReminders } from "~/features/emis/emi-notifications";
import { cancelMoneyReminders } from "~/features/reminders/money-reminders";
import { Toaster, toast } from "~/components/ui";
import { LockOverlay } from "~/components/layout/lock-screen";
import { LaunchAnimation } from "~/components/layout/launch-animation";
import { EmergencyGate } from "~/components/layout/emergency-screen";
import { WelcomeLoader } from "~/components/layout/welcome-loader";
import { endVaultSession } from "~/lib/vault";
import { clearWidgets } from "~/widgets";
import { AppErrorBoundary, installCrashGuard } from "~/components/layout/crash-guard";

// A screen that throws while drawing shows a "try again" screen instead of closing the app.
export { AppErrorBoundary as ErrorBoundary };

void SplashScreen.preventAutoHideAsync().catch(() => {});
// Release builds: an uncaught JavaScript error no longer closes the app.
installCrashGuard((title) => toast.error(title));
applyThemePreference();

// Signing out: this phone stops getting the account's notifications and forgets its data.
onSignOut(async () => {
  await unregisterPush();
  await cancelEmiReminders();
  await cancelMoneyReminders();
  await unregisterBackgroundSync();
  await queryClient.cancelQueries();
  queryClient.clear();
  persister.removeClient();
  useLock.setState({ locked: false });
  await endVaultSession();
});

// A new session (sign-in, demo, or the end of a sign-out): wipe everything held for the previous
// account, so the next one starts from nothing: no cached data, no encryption state, no queued saves.
onSessionReset(async () => {
  await queryClient.cancelQueries();
  queryClient.clear();
  persister.removeClient();
  resetOutbox();
  clearWidgets(); // the previous account's numbers leave the home screen
  useVaultStore.setState({ userId: null, mode: "off", meta: null, pending: 0, downgrade: false, key: null, restoring: false });
});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Geist_100Thin,
    Geist_200ExtraLight,
    Geist_300Light,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    Geist_800ExtraBold,
    Geist_900Black,
  });
  const status = useAuth((s) => s.status);
  const bootstrap = useAuth((s) => s.bootstrap);
  const signOut = useAuth((s) => s.signOut);
  const { dark, colors } = useTheme();
  const lastResponse = Notifications.useLastNotificationResponse();
  const [launching, setLaunching] = React.useState(true);
  const endLaunch = React.useCallback(() => setLaunching(false), []);
  // The screens mount only once the opening animation has stopped moving (see LaunchAnimation).
  const [introDone, setIntroDone] = React.useState(false);
  const endIntro = React.useCallback(() => setIntroDone(true), []);
  const ready = fontsLoaded && status !== "loading";
  // App lock on: unlock first (Face ID / fingerprint over the still splash), then the intro, then the app.
  const locked = useLock((s) => s.locked && s.prefs.enabled);
  const hold = locked && status !== "signedOut";

  React.useEffect(() => {
    void bootstrap();
    const stopLock = watchAppLock();
    // A request refused for emergency mode: fetch the config now, so the message shows straight away.
    const stopEmergency = on("emergency", () => void queryClient.invalidateQueries({ queryKey: ["mobile-config"] }));
    const stopExpired = on("session-expired", () => {
      toast.info("Your session ended. Please sign in again.");
      void signOut({ local: true });
    });
    return () => {
      stopLock();
      stopEmergency();
      stopExpired();
    };
  }, [bootstrap, signOut]);

  // The native splash is hidden by <LaunchAnimation>, which starts looking exactly like it.
  React.useEffect(() => {
    if (ready && !launching) void SplashScreen.hideAsync().catch(() => {});
  }, [ready, launching]);

  // A tapped notification opens its screen once the screens are mounted.
  const mounted = ready && (introDone || !launching);
  React.useEffect(() => {
    if (mounted && status === "signedIn" && lastResponse) openFromNotification(lastResponse);
  }, [mounted, status, lastResponse]);

  // Signing in, out or confirming the email swaps the Stack.Protected groups; the
  // index route's <Redirect> can fire while that swap is still settling and get
  // dropped (a blank screen after sign-in). So on every change after launch, go to
  // the new home explicitly once the navigator has caught up.
  const segments = useSegments();
  const segmentsRef = React.useRef(segments);
  React.useEffect(() => {
    segmentsRef.current = segments;
  }, [segments]);
  const prevStatus = React.useRef(status);
  React.useEffect(() => {
    const prev = prevStatus.current;
    prevStatus.current = status;
    if (prev === status || prev === "loading" || status === "loading") return;
    const group = status === "signedIn" ? "(app)" : status === "verify" ? "verify-email" : "(auth)";
    const home = status === "signedIn" ? "/dashboard" : status === "verify" ? "/verify-email" : "/login";
    const t = setTimeout(() => {
      if (segmentsRef.current[0] !== group) router.replace(home);
    }, 0);
    return () => clearTimeout(t);
  }, [status]);

  if (!fontsLoaded) return null;

  const navTheme = {
    ...(dark ? DarkTheme : DefaultTheme),
    colors: { ...(dark ? DarkTheme : DefaultTheme).colors, background: colors.background, card: colors.card, text: colors.foreground, border: colors.border, primary: colors.primary },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions} onSuccess={onAppStart}>
        <ThemeProvider value={navTheme}>
          <View className={dark ? "dark flex-1 bg-background" : "flex-1 bg-background"}>
            <StatusBar style={dark ? "light" : "dark"} />
            {/* Emergency mode: only its message, no screens (so nothing to navigate to). */}
            <EmergencyGate>
              {mounted ? (
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
                <Stack.Protected guard={status === "signedIn"}>
                  <Stack.Screen name="(app)" />
                </Stack.Protected>
                <Stack.Protected guard={status === "verify"}>
                  <Stack.Screen name="verify-email" />
                </Stack.Protected>
                <Stack.Protected guard={status === "signedOut"}>
                  <Stack.Screen name="(auth)" />
                </Stack.Protected>
              </Stack>
              ) : null}
              <WelcomeLoader />
              <LockOverlay />
            </EmergencyGate>
            <Toaster />
            {launching ? <LaunchAnimation ready={ready} fontsReady={fontsLoaded} dark={dark} hold={hold} onIntroDone={endIntro} onDone={endLaunch} /> : null}
          </View>
        </ThemeProvider>
      </PersistQueryClientProvider>
    </GestureHandlerRootView>
  );
}
