import { useSyncExternalStore } from "react";
import { colorScheme } from "nativewind";
import { kv, KEYS } from "./storage";

/** Light / dark / system, like the website's theme toggle; remembered on the phone. */
export type ThemePreference = "system" | "light" | "dark";
const KEY = `${KEYS.prefs}.theme`;
const listeners = new Set<() => void>();
let current: ThemePreference = (kv.get(KEY) as ThemePreference | null) ?? "system";

export function applyThemePreference() {
  colorScheme.set(current);
}

export function setThemePreference(p: ThemePreference) {
  current = p;
  kv.set(KEY, p);
  colorScheme.set(p);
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
