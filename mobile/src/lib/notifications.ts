import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { router } from "expo-router";
import { api } from "./api";
import { APP_VERSION, EAS_PROJECT_ID } from "./config";
import { kv, KEYS } from "./storage";

/*
 * Notifications:
 *  - push from the server (Expo push → APNs/FCM): budget alerts, plan reminders,
 *    payment confirmations. The device token is registered with POST /api/devices
 *    after sign-in and removed on sign-out.
 *  - a local daily reminder to log expenses (scheduled on the phone, works offline);
 *  - local EMI & bill reminders before each due date (features/emis/emi-notifications.ts).
 * Tapping a notification opens data.url (e.g. "/budgets").
 */

export type PushPrefs = { budget: boolean; plan: boolean; account: boolean };
export interface NotificationPrefs extends PushPrefs {
  /** Daily "log today's spending" reminder at hour:minute, or null when off */
  daily: { hour: number; minute: number } | null;
  /** Local reminders before each EMI or bill due date (scheduled on the phone) */
  emi: boolean;
}
export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { budget: true, plan: true, account: true, daily: null, emi: true };

/** Android channel for the EMI & bill reminders. */
export const EMI_CHANNEL = "emis";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

/** Android channels (one per kind, so people can tune them in system settings). */
export async function ensureChannels() {
  if (Platform.OS !== "android") return;
  await Promise.all([
    Notifications.setNotificationChannelAsync("budget", { name: "Budget alerts", importance: Notifications.AndroidImportance.HIGH, lightColor: "#4F46E5" }),
    Notifications.setNotificationChannelAsync("plan", { name: "Plan & payments", importance: Notifications.AndroidImportance.DEFAULT }),
    Notifications.setNotificationChannelAsync("account", { name: "Account", importance: Notifications.AndroidImportance.DEFAULT }),
    Notifications.setNotificationChannelAsync("reminders", { name: "Daily reminder", importance: Notifications.AndroidImportance.DEFAULT }),
    // eslint-disable-next-line import/namespace -- same false positive as the lines above (the enum exists; tsc checks it)
    Notifications.setNotificationChannelAsync(EMI_CHANNEL, { name: "EMI & bill reminders", importance: Notifications.AndroidImportance.HIGH, lightColor: "#F59E0B" }),
  ]);
}

export async function permissionGranted(ask: boolean): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted || cur.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return true;
  if (!ask || !cur.canAskAgain) return false;
  const r = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
  return r.granted;
}

export const getNotificationPrefs = (): NotificationPrefs => ({ ...DEFAULT_NOTIFICATION_PREFS, ...kv.getJSON<Partial<NotificationPrefs>>(`${KEYS.prefs}.notifications`, {}) });

/** Registers this device for push (asks for permission only when `ask`). Never throws. */
export async function registerForPush(ask = false): Promise<boolean> {
  try {
    if (!Device.isDevice || !EAS_PROJECT_ID) return false;
    await ensureChannels();
    if (!(await permissionGranted(ask))) return false;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
    const { daily: _daily, emi: _emi, ...prefs } = getNotificationPrefs();
    await api("/api/devices", { method: "POST", json: { token, platform: Platform.OS === "ios" ? "ios" : "android", appVersion: APP_VERSION, prefs } });
    kv.set(KEYS.pushToken, token);
    return true;
  } catch {
    return false;
  }
}

/** Sign-out: this phone stops getting the account's notifications. */
export async function unregisterPush() {
  const token = kv.get(KEYS.pushToken);
  if (!token) return;
  await api("/api/devices", { method: "DELETE", json: { token }, quiet401: true }).catch(() => {});
  kv.remove(KEYS.pushToken);
}

export async function saveNotificationPrefs(next: NotificationPrefs) {
  kv.setJSON(`${KEYS.prefs}.notifications`, next);
  await scheduleDailyReminder(next.daily);
  await registerForPush(false);
}

const DAILY_ID = "totalio-daily-reminder";
export async function scheduleDailyReminder(at: NotificationPrefs["daily"]) {
  await Notifications.cancelScheduledNotificationAsync(DAILY_ID).catch(() => {});
  if (!at) return;
  await ensureChannels();
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_ID,
    content: { title: "Log today's spending", body: "Add what you spent today so your totals stay right.", data: { url: "/expenses?add=1" } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: at.hour, minute: at.minute, channelId: "reminders" },
  });
}

/** Opens the screen a tapped notification points to. */
export function openFromNotification(response: Notifications.NotificationResponse | null | undefined) {
  const url = response?.notification.request.content.data?.url;
  if (typeof url === "string" && url.startsWith("/")) router.push(url as never);
}
