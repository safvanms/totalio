import { isTransfer, type CashPosition } from "./cash";
import { sourceKey, sourceLabel } from "./sources";
import type { CashEntry, ExpensePoint } from "./types";

/*
 * One account's page (Account › tap a card): everything that moved its balance
 * in the current period, newest first. Money added, transfers in and out,
 * money put into or taken out of Savings, and the expenses paid from it, the
 * same rows its balance is worked out from (lib/cash.ts balancesBySource).
 * Shared by the website and the app.
 */

export type ActivityKind = "added" | "transfer-in" | "transfer-out" | "to-savings" | "from-savings" | "expense";

export interface ActivityRow {
  id: string;
  kind: ActivityKind;
  title: string;
  /** The other account for a transfer, the ledger id for an expense */
  other: string | null;
  categoryId: string | null;
  date: string;
  /** Signed: money in is positive, money out negative */
  amount: number;
  note: string | null;
  /** The money entry behind it (to edit or delete); null for expenses */
  entry: CashEntry | null;
}

export function accountActivity(key: string, position: CashPosition, entries: CashEntry[], points: ExpensePoint[]): ActivityRow[] {
  if (position.state !== "active") return [];
  const byId = new Map(entries.map((e) => [e.id, e]));
  const rows: ActivityRow[] = [];
  for (const p of position.entries) {
    if (sourceKey(p) !== key) continue;
    const e = byId.get(p.id) ?? null;
    if (isTransfer(p)) {
      const partner = entries.find((o) => o.transferId === p.transferId && o.id !== p.id);
      rows.push({
        id: p.id,
        kind: p.amount >= 0 ? "transfer-in" : "transfer-out",
        title: p.amount >= 0 ? "Transfer in" : "Transfer out",
        other: partner ? sourceLabel(partner) : null,
        categoryId: null,
        date: p.startDate,
        amount: p.amount,
        note: e?.note ?? null,
        entry: e,
      });
    } else if (p.savingId) {
      rows.push({ id: p.id, kind: p.amount < 0 ? "to-savings" : "from-savings", title: p.title, other: null, categoryId: null, date: p.startDate, amount: p.amount, note: e?.note ?? null, entry: e });
    } else {
      rows.push({ id: p.id, kind: "added", title: p.title, other: null, categoryId: null, date: p.startDate, amount: p.amount, note: e?.note ?? null, entry: e });
    }
  }
  for (const x of points) {
    if (sourceKey(x) !== key || x.expenseDate < position.from || x.expenseDate > position.to) continue;
    rows.push({ id: x.id, kind: "expense", title: x.particular, other: null, categoryId: x.categoryId, date: x.expenseDate, amount: -x.amount, note: null, entry: null });
  }
  // Newest first; on the same day, money in before money out.
  return rows.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.amount - a.amount));
}

/** Rows grouped by day, in the order given. */
export function byDay(rows: ActivityRow[]): { date: string; rows: ActivityRow[] }[] {
  const out: { date: string; rows: ActivityRow[] }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else out.push({ date: r.date, rows: [r] });
  }
  return out;
}
