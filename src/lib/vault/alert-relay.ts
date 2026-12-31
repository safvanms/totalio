import type { QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { budgetAlerts, savedIn, savingAlert, type Alert } from "@/lib/alerts";
import { formatDateKey, retentionCutoffKey } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import * as local from "@/lib/vault/local";
import type { PlainData } from "@/lib/vault/records";
import type { CashEntry, Expense, Saving, Settings } from "@/lib/types";

/*
 * End-to-end encrypted accounts on the website: the server can't read amounts,
 * so after a change here the browser works out the budget or savings alert
 * (src/lib/alerts.ts) and asks the server to tell the person's phones, with
 * no names or amounts (POST /api/push/self). Never throws.
 */

function formatters(qc: QueryClient) {
  const s = qc.getQueryData<Settings>(["settings"]);
  return { money: (n: number) => formatMoney(n, s?.currency ?? "INR"), date: (k: string) => formatDateKey(k, s?.dateFormat ?? "dd MMM yyyy") };
}

async function relay(alerts: Alert[]) {
  if (!alerts.length) return;
  await api("/api/push/self", { method: "POST", json: { events: alerts.map((a) => a.event) } });
}

export async function relayAfterExpenses(qc: QueryClient, before: PlainData, created: Expense[]) {
  try {
    const { money, date } = formatters(qc);
    const after = local.expensePoints({ ...before, expenses: [...before.expenses, ...created] }, { from: retentionCutoffKey(), to: null });
    await relay(budgetAlerts({ budgets: before.budgets, categories: before.categories, after, createdIds: created.map((e) => e.id), createdDates: created.map((e) => e.expenseDate), money, date }));
  } catch {
    // An alert that can't be worked out or sent is skipped.
  }
}

export async function relayAfterSavingMove(qc: QueryClient, before: PlainData, saving: Pick<Saving, "id" | "name" | "target">, row: CashEntry) {
  try {
    const { money } = formatters(qc);
    const rows = before.cash.filter((c) => c.savingId === saving.id && c.id !== row.id);
    const target = before.savings.find((s) => s.id === saving.id)?.target ?? saving.target ?? null;
    const a = savingAlert({ name: saving.name, target, before: savedIn(rows), after: savedIn([...rows, row]), money });
    if (a) await relay([a]);
  } catch {
    // An alert that can't be worked out or sent is skipped.
  }
}
