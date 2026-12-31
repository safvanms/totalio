import { AppState } from "react-native";
import { create } from "zustand";
import * as LocalAuthentication from "expo-local-authentication";
import { kv, KEYS } from "~/lib/storage";

/*
 * App lock (Settings → Security): when on, Face ID / Touch ID / fingerprint
 * (or the device passcode) is needed to open the app, and again after it has
 * been in the background for longer than the chosen grace period.
 */
export interface LockPrefs {
  enabled: boolean;
  /** Seconds in the background before asking again (0 = every time) */
  graceSeconds: number;
  /** Hide the app's content in the app switcher */
  privacyScreen: boolean;
}
const PREFS_KEY = `${KEYS.prefs}.lock`;
const DEFAULTS: LockPrefs = { enabled: false, graceSeconds: 60, privacyScreen: true };

interface LockState {
  prefs: LockPrefs;
  locked: boolean;
  /** App in the background/inactive (privacy cover shown) */
  covered: boolean;
  /** The last unlock was cancelled or failed: wait for a tap on Unlock instead of asking again by itself. */
  failed: boolean;
  setPrefs: (p: Partial<LockPrefs>) => void;
  unlock: () => Promise<boolean>;
}

export const useLock = create<LockState>()((set, get) => {
  const prefs = { ...DEFAULTS, ...kv.getJSON<Partial<LockPrefs>>(PREFS_KEY, {}) };
  return {
    prefs,
    locked: prefs.enabled,
    covered: false,
    failed: false,
    setPrefs: (p) => {
      const next = { ...get().prefs, ...p };
      kv.setJSON(PREFS_KEY, next);
      set({ prefs: next });
    },
    unlock: async () => {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock Totalio", cancelLabel: "Cancel", disableDeviceFallback: false });
      set(r.success ? { locked: false, failed: false } : { failed: true });
      return r.success;
    },
  };
});

/** What this device supports, for the Settings switch. */
export async function biometricSupport(): Promise<{ available: boolean; label: string }> {
  const [hw, enrolled, types] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
    LocalAuthentication.supportedAuthenticationTypesAsync(),
  ]);
  const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  return { available: hw && enrolled, label: face ? "Face ID" : "Fingerprint" };
}

/** Watches the app going to the background; call once at the root. */
export function watchAppLock(): () => void {
  let leftAt = 0;
  const sub = AppState.addEventListener("change", (state) => {
    const { prefs, locked } = useLock.getState();
    if (state === "active") {
      const away = leftAt ? (Date.now() - leftAt) / 1000 : 0;
      const relock = !locked && prefs.enabled && leftAt > 0 && away >= prefs.graceSeconds;
      useLock.setState(relock ? { covered: false, locked: true, failed: false } : { covered: false });
      leftAt = 0;
      return;
    }
    // "inactive" (app switcher, control centre) only covers the screen; "background" starts the timer.
    useLock.setState({ covered: prefs.privacyScreen });
    if (state === "background" && !leftAt) leftAt = Date.now();
  });
  return () => sub.remove();
}
