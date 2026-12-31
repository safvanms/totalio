import { useVaultStore } from "@/stores/vault-store";
import * as React from "react";
import { AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { queryClient } from "~/lib/query-client";
import { EMI_CHANNEL, TONE, ensureChannels, getNotificationPrefs, permissionGranted } from "~/lib/notifications";
import { useEmis, useSettingsQuery } from "~/hooks/use-data";
import { formatMoney } from "@/lib/money";
import type { Emi, Settings } from "@/lib/types";
import { EMI_NOTIFICATION_PREFIX, planEmiReminders } from "./emi-reminder-plan";

/*
 * Phone notifications for EMIs & bills: local ones (no server, works offline),
 * planned from the EMI list (emi-reminder-plan.ts) and scheduled again
 * whenever the list changes, the app comes to the front, the background sync
 * runs, or the "EMI & bill reminders" setting changes. Never asks for
 * permission: without it, nothing is scheduled.
 */

const isEmiId = (id: string) => id.startsWith(EMI_NOTIFICATION_PREFIX);

async function scheduledEmiReminders() {
  return (await Notifications.getAllScheduledNotificationsAsync().catch(() => [])).filter((n) => isEmiId(n.identifier));
}

/** Removes every EMI & bill reminder from this phone (sign-out, setting off). */
export async function cancelEmiReminders() {
  const old = await scheduledEmiReminders();
  await Promise.all(old.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
}

async function run(given?: Emi[]) {
  const emis = given ?? queryClient.getQueryData<Emi[]>(["emis"]);
  const vault = queryClient.getQueryData<{ state?: string }>(["vault-status"]);
  // Encrypted accounts: names and amounts can only be read while unlocked on this phone.
  if ((vault?.state === "encrypted" && !useVaultStore.getState().key) || !getNotificationPrefs().emi) return cancelEmiReminders();
  // Nothing loaded yet: keep what was scheduled last time.
  if (!emis) return;
  if (!(await permissionGranted(false).catch(() => false))) return cancelEmiReminders();

  const settings = queryClient.getQueryData<Settings>(["settings"]);
  const money = (n: number) => formatMoney(n, settings?.currency ?? "INR");
  const plan = planEmiReminders(emis, new Date(), money);
  const old = await scheduledEmiReminders();

  // Same reminders as already scheduled: leave them be.
  const same =
    old.length === plan.length &&
    plan.every((p) => {
      const o = old.find((n) => n.identifier === p.id);
      return !!o && o.content.title === p.title && o.content.body === p.body;
    });
  if (same) return;

  await Promise.all(old.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
  if (!plan.length) return;
  await ensureChannels();
  for (const p of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      content: { title: p.title, body: p.body, data: { url: p.url, emiId: p.emiId, month: p.month }, sound: TONE },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: EMI_CHANNEL },
    }).catch(() => {});
  }
}

let queue: Promise<void> = Promise.resolve();

/** Plans the reminders again (from `emis`, or the cached list). Runs one at a time; never throws. */
export function rescheduleEmiReminders(emis?: Emi[]): Promise<void> {
  queue = queue.then(() => run(emis)).catch(() => {});
  return queue;
}

/** Keeps the phone's EMI reminders in step with the list while signed in (mounted in the app layout). */
export function useEmiReminderSync(enabled: boolean) {
  const { data } = useEmis({ enabled });
  const currency = useSettingsQuery().data?.currency;
  React.useEffect(() => {
    if (enabled && data) void rescheduleEmiReminders(data);
  }, [enabled, data, currency]);
  React.useEffect(() => {
    if (!enabled) return;
    // A new day moves the window (and "due in 3 days" becomes "due in 2").
    const sub = AppState.addEventListener("change", (s) => s === "active" && void rescheduleEmiReminders());
    return () => sub.remove();
  }, [enabled]);
}
