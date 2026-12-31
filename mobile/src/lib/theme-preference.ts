import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import { colorScheme } from "nativewind";
import { kv, KEYS } from "./storage";

/** Light / dark / system, like the website's theme toggle; remembered on the phone. */
export type ThemePreference = "system" | "light" | "dark";
const KEY = `${KEYS.prefs}.theme`;
const listeners = new Set<() => void>();
let current: ThemePreference = (kv.get(KEY) as ThemePreference | null) ?? "system";

/**
 * The phone's own light/dark at launch, read before the app overrides it: the native splash
 * (drawn before any JavaScript runs) always follows it, so the opening animation starts in it.
 */
export const systemDarkAtLaunch = Appearance.getColorScheme() === "dark";

/**
 * NativeWind only learns about colorScheme.set() when the native side reports the change back,
 * a few frames later, so the first screens were drawn in the phone's theme and then flipped to
 * the chosen one. Tell it the resolved scheme straight away.
 */
function syncNow(p: ThemePreference) {
  const resolved = p === "system" ? (systemDarkAtLaunch ? "dark" : "light") : p;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const obs = require("react-native-css-interop/dist/runtime/native/appearance-observables") as { systemColorScheme?: { set: (v: "light" | "dark") => void } };
    obs.systemColorScheme?.set(resolved);
  } catch {
    // Not available (web, tests): the native round trip still applies it.
  }
}

export function applyThemePreference() {
  colorScheme.set(current);
  syncNow(current);
}

export function setThemePreference(p: ThemePreference) {
  current = p;
  kv.set(KEY, p);
  colorScheme.set(p);
  // Back to "system": the native side reports the phone's current scheme itself.
  if (p !== "system") syncNow(p);
  listeners.forEach((l) => l());
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}
