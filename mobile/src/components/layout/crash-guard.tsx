import * as React from "react";
import { Pressable, Text, View } from "react-native";
import type { ErrorBoundaryProps } from "expo-router";
import { kv } from "~/lib/storage";
import { useTheme } from "~/lib/theme";

/** The last error caught (message, where, when): kept on the phone to help find the cause. */
export const LAST_ERROR_KEY = "totalio.last-error";

function remember(error: unknown, where: string) {
  try {
    const e = error instanceof Error ? error : new Error(String(error));
    kv.set(LAST_ERROR_KEY, JSON.stringify({ where, message: e.message, stack: (e.stack ?? "").slice(0, 2000), at: new Date().toISOString() }));
  } catch {
    // Never let recording an error cause another one.
  }
}

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
interface ErrorUtilsLike {
  getGlobalHandler(): GlobalHandler;
  setGlobalHandler(h: GlobalHandler): void;
}

let installed = false;
let lastNotice = 0;

/**
 * In a release build React Native closes the app on any JavaScript error that
 * nothing caught (in a button handler, a timer, a callback...). Most of them only
 * break the one action, so keep the app open instead: record the error and tell
 * the user that action didn't work. Errors while drawing a screen are caught by
 * <AppErrorBoundary> instead. In development the usual red screen still shows.
 */
export function installCrashGuard(notify: (title: string) => void) {
  if (installed || __DEV__) return;
  const eu = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (!eu) return;
  installed = true;
  eu.setGlobalHandler((error, isFatal) => {
    remember(error, isFatal ? "fatal" : "error");
    const now = Date.now();
    if (now - lastNotice > 4000) {
      lastNotice = now;
      try {
        notify("Something went wrong. Please try that again.");
      } catch {
        // ignore
      }
    }
  });
}

/**
 * Shown by expo-router in place of a layout whose screen threw while drawing
 * (exported as `ErrorBoundary` from the layouts). Tries again by itself a few
 * times, so a passing glitch fixes itself; then waits for a tap. Uses only plain
 * React Native, so it still works when the error came from the app's own UI kit.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();
  const tries = React.useRef(0);
  React.useEffect(() => {
    remember(error, "render");
  }, [error]);
  React.useEffect(() => {
    if (tries.current >= 3) return;
    const t = setTimeout(() => {
      tries.current += 1;
      void retry();
    }, 1500 * (tries.current + 1));
    return () => clearTimeout(t);
  }, [error, retry]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: colors.background }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.foreground, textAlign: "center" }}>Something went wrong</Text>
      <Text style={{ marginTop: 10, fontSize: 15, lineHeight: 22, color: colors.mutedForeground, textAlign: "center" }}>
        We hit a problem showing this screen. We&apos;re trying again. Your data is safe.
      </Text>
      <Pressable
        onPress={() => void retry()}
        accessibilityRole="button"
        style={({ pressed }) => ({ marginTop: 24, height: 48, paddingHorizontal: 28, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 })}
      >
        <Text style={{ color: colors.primaryForeground, fontSize: 16, fontWeight: "600" }}>Try again</Text>
      </Pressable>
    </View>
  );
}
