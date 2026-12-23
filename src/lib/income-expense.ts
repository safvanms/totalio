import type { ExportTable } from "./export";
import { formulaToString, normalLeaves, resolveAll } from "./formula";
import { fromMinor, toMinor } from "./money";
import { distinctSources, toOption, type MoneySource, type SourceOption } from "./sources";
import type { CashEntry, Category, DateRange, ExpensePoint } from "./types";

/*
 * Income & Expense account (Totalio Business): one statement for a period with what came in (money added to
 * cash in hand or a bank), what went out (expenses), each account's movement, the ledger-wise split (grouped
 * ledgers included) and every entry by date. Shared by the website and the app; the screens and the
 * downloads (PDF, Excel, CSV) are built from the same numbers.
 *
 * Money added counts on its start date. Transfers between accounts only move money from one account to
 * another, so they show in the accounts table and add up to 0 in the totals. Money put into Savings leaves
 * the accounts but is not spending, so it is shown on its own line.
 */

type Cash = Pick<CashEntry, "id" | "title" | "amount" | "startDate" | "note"> & Partial<Pick<CashEntry, "sourceType" | "bankName" | "transferId" | "savingId">>;
type Point = Pick<ExpensePoint, "id" | "categoryId" | "particular" | "amount" | "expenseDate"> & Partial<MoneySource>;
type Ledger = Pick<Category, "id" | "code" | "name" | "type" | "formula" | "color" | "icon">;

export interface AccountRow {
  key: string;
  label: string;
  sourceType: "CASH" | "BANK";
  /** Money added to it in the period */
  moneyIn: number;
  transferIn: number;
  transferOut: number;
  /** Put into Savings, less what was taken back out of Savings */
  saved: number;
  spent: number;
  /** moneyIn + transferIn − transferOut − saved − spent */
  net: number;
}

export interface LedgerRow {
  id: string;
  code: string;
  name: string;
  color: string;
  icon: string;
  entries: number;
  total: number;
  /** Share of all expenses, 0–100 */
  share: number;
}

export interface GroupRow {
  id: string;
  code: string;
  name: string;
  color: string;
  icon: string;
  /** "C2 + C3 + C4" */
  formula: string;
  /** null when the formula can't be worked out (e.g. a ledger in it was deleted) */
  value: number | null;
  /** Entries of the ledgers it is built from */
  entries: number;
}

export interface StatementLine {
  id: string;
  date: string;
  kind: "income" | "expense" | "savings";
  particular: string;
  /** Ledger name for an expense; "Money added" / "Savings" otherwise */
  ledger: string;
  ledgerCode: string;
  /** The expense's ledger id; "" otherwise */
  ledgerId: string;
  account: string;
  moneyIn: number;
  moneyOut: number;
}

export interface IncomeExpense {
  income: number;
  expenses: number;
  /** Put into Savings less taken out (can be negative) */
  saved: number;
  /** income − expenses */
  net: number;
  /** income − expenses − saved: what the period left in the accounts */
  left: number;
  accounts: AccountRow[];
  ledgers: LedgerRow[];
  groups: GroupRow[];
  /** Newest first */
  lines: StatementLine[];
}

const inside = (d: string, r: DateRange) => (!r.from || d >= r.from) && (!r.to || d <= r.to);

export function incomeExpense(cash: Cash[], points: Point[], ledgers: Ledger[], range: DateRange): IncomeExpense {
  const acc = new Map<string, { opt: SourceOption; inn: number; tin: number; tout: number; saved: number; spent: number }>();
  const row = (s: Partial<MoneySource>) => {
    const opt = toOption(s);
    let r = acc.get(opt.key);
    if (!r) acc.set(opt.key, (r = { opt, inn: 0, tin: 0, tout: 0, saved: 0, spent: 0 }));
    return r;
  };
  const lines: StatementLine[] = [];
  let income = 0;
  let saved = 0;
  for (const c of cash) {
    if (!inside(c.startDate, range)) continue;
    const m = toMinor(c.amount);
    const r = row(c);
    const account = toOption(c).label;
    if (c.transferId) {
      if (m >= 0) r.tin += m;
      else r.tout -= m;
    } else if (c.savingId) {
      // Negative: put into Savings; positive: taken back out.
      r.saved -= m;
      saved -= m;
      lines.push({ id: c.id, date: c.startDate, kind: "savings", particular: c.title, ledger: "Savings", ledgerCode: "", ledgerId: "", account, moneyIn: m > 0 ? fromMinor(m) : 0, moneyOut: m < 0 ? fromMinor(-m) : 0 });
    } else {
      r.inn += m;
      income += m;
      lines.push({ id: c.id, date: c.startDate, kind: "income", particular: c.title, ledger: "Money added", ledgerCode: "", ledgerId: "", account, moneyIn: fromMinor(m), moneyOut: 0 });
    }
  }

  const byId = new Map(ledgers.map((l) => [l.id, l]));
  const perLedger = new Map<string, { minor: number; n: number }>();
  let expenses = 0;
  for (const p of points) {
    if (!inside(p.expenseDate, range)) continue;
    const m = toMinor(p.amount);
    row(p).spent += m;
    expenses += m;
    const l = perLedger.get(p.categoryId) ?? { minor: 0, n: 0 };
    l.minor += m;
    l.n += 1;
    perLedger.set(p.categoryId, l);
    const cat = byId.get(p.categoryId);
    lines.push({ id: p.id, date: p.expenseDate, kind: "expense", particular: p.particular, ledger: cat?.name ?? "", ledgerCode: cat?.code ?? "", ledgerId: p.categoryId, account: toOption(p).label, moneyIn: 0, moneyOut: fromMinor(m) });
  }

  const order = distinctSources([...acc.values()].map((r) => r.opt)).map((o) => o.key);
  const accounts: AccountRow[] = order.map((k) => {
    const r = acc.get(k)!;
    return {
      key: k,
      label: r.opt.label,
      sourceType: r.opt.sourceType,
      moneyIn: fromMinor(r.inn),
      transferIn: fromMinor(r.tin),
      transferOut: fromMinor(r.tout),
      saved: fromMinor(r.saved),
      spent: fromMinor(r.spent),
      net: fromMinor(r.inn + r.tin - r.tout - r.saved - r.spent),
    };
  });

  const ledgerRows: LedgerRow[] = [...perLedger.entries()]
    .map(([id, v]) => {
      const l = byId.get(id);
      return { id, code: l?.code ?? "", name: l?.name ?? "Deleted ledger", color: l?.color ?? "#8e8e93", icon: l?.icon ?? "tag", entries: v.n, total: fromMinor(v.minor), share: expenses ? Math.round((v.minor / expenses) * 10000) / 100 : 0 };
    })
    .sort((a, b) => b.total - a.total || a.code.localeCompare(b.code, undefined, { numeric: true }));

  // Grouped (calculated) ledgers, worked out from this period's totals like the reports do.
  const nodes = ledgers.map((l) => ({ id: l.id, type: l.type, formula: l.formula }));
  const base = new Map([...perLedger.entries()].map(([id, v]) => [id, fromMinor(v.minor)]));
  const values = resolveAll(nodes, base);
  const label = (id: string) => byId.get(id)?.code ?? "?";
  const groups: GroupRow[] = ledgers
    .filter((l) => l.type === "CALCULATED")
    .map((l) => ({
      id: l.id,
      code: l.code,
      name: l.name,
      color: l.color,
      icon: l.icon,
      formula: formulaToString(l.formula, label, { pretty: true }),
      value: values.get(l.id)?.value ?? null,
      entries: normalLeaves(nodes, l.id).reduce((s, id) => s + (perLedger.get(id)?.n ?? 0), 0),
    }))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  lines.sort((a, b) => (a.date === b.date ? (a.kind === b.kind ? 0 : a.kind === "income" ? -1 : 1) : a.date < b.date ? 1 : -1));
  return {
    income: fromMinor(income),
    expenses: fromMinor(expenses),
    saved: fromMinor(saved),
    net: fromMinor(income - expenses),
    left: fromMinor(income - expenses - saved),
    accounts,
    ledgers: ledgerRows,
    groups,
    lines,
  };
}

/** How much of what came in was used (spent or saved), for the progress bars: the share 0–1+, a rounded percent and a tone. */
export interface Usage {
  /** Money that came in (for an account: added plus transfers in, less transfers out) */
  available: number;
  /** Spent plus put into Savings */
  used: number;
  share: number;
  pct: number;
  tone: "ok" | "warn" | "over";
}

export function usage(available: number, used: number): Usage {
  const share = available > 0 ? Math.max(0, used) / available : used > 0 ? Infinity : 0;
  return { available, used, share, pct: Number.isFinite(share) ? Math.round(share * 100) : 100, tone: share > 1 ? "over" : share >= 0.85 ? "warn" : "ok" };
}

/** Usage of one account in the period. */
export const accountUsage = (a: AccountRow): Usage => usage(fromMinor(toMinor(a.moneyIn) + toMinor(a.transferIn) - toMinor(a.transferOut)), fromMinor(toMinor(a.spent) + toMinor(a.saved)));

/** Usage of all accounts together: income against expenses plus savings. */
export const totalUsage = (s: IncomeExpense): Usage => usage(s.income, fromMinor(toMinor(s.expenses) + toMinor(s.saved)));

/**
 * The statement as report tables, for the PDF, Excel and CSV downloads (each table starts on its own PDF
 * page). `date` formats a YYYY-MM-DD key; `period` is the range as text, e.g. "01 Dec 2026 – 31 Dec 2026".
 */
export function incomeExpenseTables(s: IncomeExpense, period: string, date: (key: string) => string): ExportTable[] {
  const sub = `Period: ${period}`;
  const anySaved = s.accounts.some((a) => a.saved);
  const tables: ExportTable[] = [
    {
      title: "Summary",
      subtitle: sub,
      columns: [
        { key: "item", header: "Item" },
        { key: "amount", header: "Amount", money: true },
      ],
      rows: [
        { item: "Income (money added)", amount: s.income },
        { item: "Expenses", amount: s.expenses },
        { item: s.net >= 0 ? "Net income" : "Net loss", amount: s.net },
        ...(s.saved ? [{ item: s.saved > 0 ? "Put into Savings" : "Taken out of Savings", amount: Math.abs(s.saved) }] : []),
      ],
      footer: { item: "Left in accounts", amount: s.left },
    },
    {
      title: "Accounts",
      subtitle: `${sub} · Cash in hand and each bank`,
      columns: [
        { key: "account", header: "Account" },
        { key: "in", header: "Money in", money: true },
        { key: "tin", header: "Transfer in", money: true },
        { key: "tout", header: "Transfer out", money: true },
        ...(anySaved ? [{ key: "saved", header: "To Savings", money: true }] : []),
        { key: "spent", header: "Spent", money: true },
        { key: "net", header: "Net", money: true },
      ],
      rows: s.accounts.map((a) => ({ account: a.label, in: a.moneyIn, tin: a.transferIn, tout: a.transferOut, saved: a.saved, spent: a.spent, net: a.net })),
      footer: {
        account: "Total",
        in: s.income,
        tin: fromMinor(s.accounts.reduce((t, a) => t + toMinor(a.transferIn), 0)),
        tout: fromMinor(s.accounts.reduce((t, a) => t + toMinor(a.transferOut), 0)),
        saved: s.saved,
        spent: s.expenses,
        net: s.left,
      },
    },
    {
      title: "Ledger-wise expenses",
      subtitle: sub,
      columns: [
        { key: "code", header: "Code" },
        { key: "name", header: "Ledger" },
        { key: "entries", header: "Entries", numeric: true },
        { key: "total", header: "Total", money: true },
        { key: "share", header: "Share %", numeric: true },
      ],
      rows: s.ledgers.map((l) => ({ code: l.code, name: l.name, entries: l.entries, total: l.total, share: l.share })),
      footer: { name: "Total", entries: s.ledgers.reduce((t, l) => t + l.entries, 0), total: s.expenses, share: s.expenses ? 100 : 0 },
    },
  ];
  if (s.groups.length) {
    tables.push({
      title: "Grouped ledgers",
      subtitle: `${sub} · Worked out from their formulas`,
      columns: [
        { key: "code", header: "Code" },
        { key: "name", header: "Ledger" },
        { key: "formula", header: "Formula" },
        { key: "entries", header: "Entries", numeric: true },
        { key: "value", header: "Total", money: true },
      ],
      rows: s.groups.map((g) => ({ code: g.code, name: g.name, formula: g.formula, entries: g.entries, value: g.value ?? "Can't work out" })),
    });
  }
  tables.push({
    title: "All entries",
    subtitle: sub,
    columns: [
      { key: "date", header: "Date" },
      { key: "particular", header: "Particulars" },
      { key: "ledger", header: "Ledger" },
      { key: "account", header: "Account" },
      { key: "in", header: "Money in", money: true },
      { key: "out", header: "Money out", money: true },
    ],
    // Oldest first, like a ledger book.
    rows: [...s.lines].sort((x, y) => (x.date === y.date ? (x.kind === "income" ? -1 : y.kind === "income" ? 1 : 0) : x.date < y.date ? -1 : 1)).map((l) => ({ date: date(l.date), particular: l.particular, ledger: l.ledgerCode ? `${l.ledgerCode} ${l.ledger}` : l.ledger, account: l.account, in: l.moneyIn || null, out: l.moneyOut || null })),
    footer: {
      particular: "Total",
      in: fromMinor(s.lines.reduce((t, l) => t + toMinor(l.moneyIn), 0)),
      out: fromMinor(s.lines.reduce((t, l) => t + toMinor(l.moneyOut), 0)),
    },
  });
  return tables;
}
