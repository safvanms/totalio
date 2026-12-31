import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { QueryClient } from "@tanstack/react-query";
import { api } from "~/lib/api";
import { TONE, channel, getNotificationPrefs, permissionGranted } from "~/lib/notifications";
import { budgetAlerts, savedIn, savingAlert, type Alert } from "@/lib/alerts";
import { formatDateKey, retentionCutoffKey } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import * as local from "@/lib/vault/local";
import type { PlainData } from "@/lib/vault/records";
import type { CashEntry, Expense, Saving, Settings } from "@/lib/types";

/*
 * Budget and savings alerts for end-to-end encrypted accounts. The server can't
 * read their amounts, so after a change made on this phone, the phone works the
 * alert out itself (src/lib/alerts.ts, the server's own code), shows it here in
 * full, and asks the server to tell the person's other devices without any
 * names or amounts (POST /api/push/self). Never throws: an alert must not break a save.
 */

function formatters(qc: QueryClient) {
  const s = qc.getQueryData<Settings>(["settings"]);
  return {
    money: (n: number) => formatMoney(n, s?.currency ?? "INR"),
    date: (k: string) => formatDateKey(k, s?.dateFormat ?? "dd MMM yyyy"),
  };
}

async function deliver(alerts: Alert[]) {
  if (!alerts.length) return;
  const prefs = getNotificationPrefs();
  const mine = alerts.filter((a) => prefs[a.kind]);
  if (mine.length && (await permissionGranted(false))) {
    for (const a of mine) {
      await Notifications.scheduleNotificationAsync({
        content: { title: a.title, body: a.body, data: { url: a.url, kind: a.kind }, sound: TONE },
        // Now; on Android in the alert's own channel (budget / savings).
        trigger: Platform.OS === "android" ? { channelId: channel(a.kind) } : null,
      });
    }
  }
  // The person's other phones: the same news, with nothing personal in it.
  await api("/api/push/self", { method: "POST", json: { events: alerts.map((a) => a.event) }, quiet401: true });
}

/** After expenses are added to an encrypted account (before = the data just before the save). */
export async function alertAfterExpenses(qc: QueryClient, before: PlainData, created: Expense[]) {
  try {
    const { money, date } = formatters(qc);
    const after = local.expensePoints({ ...before, expenses: [...before.expenses, ...created] }, { from: retentionCutoffKey(), to: null });
    await deliver(
      budgetAlerts({
        budgets: before.budgets,
        categories: before.categories,
        after,
        createdIds: created.map((e) => e.id),
        createdDates: created.map((e) => e.expenseDate),
        money,
        date,
      }),
    );
  } catch {
    // An alert that can't be worked out is skipped.
  }
}

/** After money moves in or out of a Savings in an encrypted account. */
export async function alertAfterSavingMove(qc: QueryClient, before: PlainData, saving: Pick<Saving, "id" | "name" | "target">, row: CashEntry) {
  try {
    const { money } = formatters(qc);
    const rows = before.cash.filter((c) => c.savingId === saving.id && c.id !== row.id);
    const target = before.savings.find((s) => s.id === saving.id)?.target ?? saving.target ?? null;
    const a = savingAlert({ name: saving.name, target, before: savedIn(rows), after: savedIn([...rows, row]), money });
    if (a) await deliver([a]);
  } catch {
    // An alert that can't be worked out is skipped.
  }
}
