/* eslint-disable import/namespace -- false positive on expo-notifications' re-exported enums (AndroidImportance, IosAuthorizationStatus); tsc checks them */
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
 *    payment confirmations, the weekly (Sunday evening) and monthly spending
 *    summaries, Savings milestones and announcements from the Totalio team.
 *    The device token is registered with POST /api/devices after sign-in and
 *    removed on sign-out; the server only sends the kinds switched on here.
 *  - a local daily reminder to log expenses (scheduled on the phone, works offline), on at 9 pm unless turned off;
 *  - local EMI & bill reminders before each due date (features/emis/emi-notifications.ts);
 *  - local Savings, loan and Credit Book reminders (features/reminders/money-reminders.ts).
 * Every one plays Totalio's own tone (TONE). Tapping a notification opens data.url (e.g. "/budgets").
 */

/** Kinds the server sends (see src/lib/server/push.ts). "savings" also covers the Savings reminders planned on the phone. */
export type PushPrefs = { budget: boolean; plan: boolean; account: boolean; summary: boolean; savings: boolean; news: boolean };
export interface NotificationPrefs extends PushPrefs {
  /** Daily "log today's spending" reminder at hour:minute, or null when off */
  daily: { hour: number; minute: number } | null;
  /** Local reminders before each EMI or bill due date (scheduled on the phone) */
  emi: boolean;
  /** Local reminders for loans with a due date and money to collect in the Credit Book */
  loans: boolean;
}
export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  budget: true,
  plan: true,
  account: true,
  summary: true,
  savings: true,
  news: true,
  daily: { hour: 21, minute: 0 },
  emi: true,
  loans: true,
};

/**
 * Totalio's tone, played by every notification (assets/sounds, bundled by app.config.ts).
 * iOS reads it from the app bundle per notification; Android from the channel.
 */
export const TONE = "daily_reminder.wav";
/**
 * The Android channel of a kind. A channel's sound can't change once it's made, so the
 * channels with the tone are new ones ("<kind>-tone"); the server sends to these once the
 * app says it has them (tone: true when registering).
 */
export const channel = (kind: string) => `${kind}-tone`;
/** Android channel for the EMI & bill reminders. */
export const EMI_CHANNEL = channel("emis");
/** Android channel for the loan and Credit Book reminders (Savings reminders use channel("savings")). */
export const LOANS_CHANNEL = channel("loans");
const DAILY_CHANNEL = "daily-reminder";
/** The channels from before the tone. */
const OLD_CHANNELS = ["budget", "plan", "account", "summary", "savings", "news", "emis", "loans", "reminders"];

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

/** Android channels (one per kind, so people can tune them in system settings). */
export async function ensureChannels() {
  if (Platform.OS !== "android") return;
  const { HIGH, DEFAULT } = Notifications.AndroidImportance;
  const make = (id: string, name: string, importance: Notifications.AndroidImportance, lightColor?: string) =>
    Notifications.setNotificationChannelAsync(id, { name, importance, sound: TONE, ...(lightColor ? { lightColor } : {}) });
  await Promise.all([
    ...OLD_CHANNELS.map((id) => Notifications.deleteNotificationChannelAsync(id).catch(() => {})),
    make(channel("budget"), "Budget alerts", HIGH, "#4F46E5"),
    make(channel("plan"), "Plan & payments", DEFAULT),
    make(channel("account"), "Account", DEFAULT),
    make(DAILY_CHANNEL, "Daily reminder", DEFAULT),
    make(EMI_CHANNEL, "EMI & bill reminders", HIGH, "#F59E0B"),
    make(channel("summary"), "Weekly & monthly summary", DEFAULT),
    make(channel("savings"), "Savings goals", DEFAULT, "#16A34A"),
    make(LOANS_CHANNEL, "Loans & Credit Book", HIGH, "#4F46E5"),
    make(channel("news"), "Announcements", DEFAULT),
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
    const { daily: _daily, emi: _emi, loans: _loans, ...prefs } = getNotificationPrefs();
    await api("/api/devices", { method: "POST", json: { token, platform: Platform.OS === "ios" ? "ios" : "android", appVersion: APP_VERSION, prefs, tone: true } });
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
    content: { title: "Log today's spending", body: "Add what you spent today so your totals stay right.", data: { url: "/expenses?add=1" }, sound: TONE },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: at.hour, minute: at.minute, channelId: DAILY_CHANNEL },
  });
}

/** Opens the screen a tapped notification points to. */
export function openFromNotification(response: Notifications.NotificationResponse | null | undefined) {
  const url = response?.notification.request.content.data?.url;
  if (typeof url === "string" && url.startsWith("/")) router.push(url as never);
}
