import * as React from "react";
import { AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { useVaultStore } from "@/stores/vault-store";
import { formatMoney } from "@/lib/money";
import type { CashEntry, LoanEntry, Party, Saving, Settings } from "@/lib/types";
import { queryClient } from "~/lib/query-client";
import { LOANS_CHANNEL, TONE, channel, ensureChannels, getNotificationPrefs, permissionGranted } from "~/lib/notifications";
import { useCash, useLoans, useParties, useSavings, useSettingsQuery } from "~/hooks/use-data";
import { useIsBusiness } from "~/hooks/use-terms";
import { BOOK_PREFIX, LOAN_PREFIX, SAVING_PREFIX, planBookReminders, planLoanReminders, planSavingReminders, type MoneyReminder } from "./money-reminder-plan";

/*
 * Savings, loan and Credit Book reminders on this phone (local notifications:
 * no server, works offline and for encrypted accounts). Planned by
 * money-reminder-plan.ts and scheduled again whenever the data changes, the
 * app comes to the front, the background sync runs or a setting changes.
 * Never asks for permission: without it, nothing is scheduled.
 */

const isOurs = (id: string) => id.startsWith(SAVING_PREFIX) || id.startsWith(LOAN_PREFIX) || id.startsWith(BOOK_PREFIX);

async function scheduledMoneyReminders() {
  return (await Notifications.getAllScheduledNotificationsAsync().catch(() => [])).filter((n) => isOurs(n.identifier));
}

/** Removes every Savings, loan and Credit Book reminder from this phone (sign-out). */
export async function cancelMoneyReminders() {
  const old = await scheduledMoneyReminders();
  await Promise.all(old.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
}

async function run() {
  const vault = queryClient.getQueryData<{ state?: string }>(["vault-status"]);
  // Encrypted accounts: names and amounts can only be read while unlocked on this phone.
  if (vault?.state === "encrypted" && !useVaultStore.getState().key) return cancelMoneyReminders();
  if (!(await permissionGranted(false).catch(() => false))) return cancelMoneyReminders();

  const prefs = getNotificationPrefs();
  const savings = queryClient.getQueryData<Saving[]>(["savings"]);
  const cash = queryClient.getQueryData<CashEntry[]>(["cash"]);
  const loans = queryClient.getQueryData<LoanEntry[]>(["loans"]);
  const parties = queryClient.getQueryData<Party[]>(["parties"]);
  const settings = queryClient.getQueryData<Settings>(["settings"]);
  const money = (n: number) => formatMoney(n, settings?.currency ?? "INR");
  const now = new Date();
  const old = await scheduledMoneyReminders();

  // A group whose data isn't loaded yet keeps what was scheduled last time.
  const keep = (prefix: string) => old.filter((n) => n.identifier.startsWith(prefix)).map((n) => n.identifier);
  const plan: MoneyReminder[] = [];
  const kept: string[] = [];
  if (prefs.savings) {
    if (savings && cash) plan.push(...planSavingReminders(savings, cash, now, money));
    else kept.push(...keep(SAVING_PREFIX));
  }
  if (prefs.loans) {
    if (loans) plan.push(...planLoanReminders(loans, now, money));
    else kept.push(...keep(LOAN_PREFIX));
    if (parties) plan.push(...planBookReminders(parties, now, money));
    else kept.push(...keep(BOOK_PREFIX));
  }

  const wanted = new Map(plan.map((p) => [p.id, p]));
  const stale = old.filter((n) => {
    if (kept.includes(n.identifier)) return false;
    const p = wanted.get(n.identifier);
    return !p || p.title !== n.content.title || p.body !== n.content.body;
  });
  await Promise.all(stale.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
  const have = new Set(old.filter((n) => !stale.includes(n)).map((n) => n.identifier));
  const todo = plan.filter((p) => !have.has(p.id));
  if (!todo.length) return;
  await ensureChannels();
  for (const p of todo) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      content: { title: p.title, body: p.body, data: { url: p.url, kind: p.group }, sound: TONE },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: p.group === "savings" ? channel("savings") : LOANS_CHANNEL },
    }).catch(() => {});
  }
}

let queue: Promise<void> = Promise.resolve();

/** Plans the reminders again from the cached data. Runs one at a time; never throws. */
export function rescheduleMoneyReminders(): Promise<void> {
  queue = queue.then(run).catch(() => {});
  return queue;
}

/** Keeps the phone's Savings, loan and Credit Book reminders in step with the data while signed in (app layout). */
export function useMoneyReminderSync(enabled: boolean) {
  const business = useIsBusiness();
  const savings = useSavings({ enabled }).data;
  const cash = useCash({ enabled }).data;
  const loans = useLoans({ enabled }).data;
  const parties = useParties({ enabled: enabled && business }).data;
  const currency = useSettingsQuery().data?.currency;
  React.useEffect(() => {
    if (enabled) void rescheduleMoneyReminders();
  }, [enabled, savings, cash, loans, parties, currency]);
  React.useEffect(() => {
    if (!enabled) return;
    // A new day moves the window ("due in 3 days" becomes "due in 2").
    const sub = AppState.addEventListener("change", (s) => s === "active" && void rescheduleMoneyReminders());
    return () => sub.remove();
  }, [enabled]);
}
