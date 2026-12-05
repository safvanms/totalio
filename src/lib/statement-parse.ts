/*
 * Bank statements → expenses (debits) and money added to the bank (credits).
 *
 * Runs on the user's device. A statement is a table: date, narration, debit
 * (withdrawal), credit (deposit) and usually the balance. CSV and Excel files
 * give the table directly; PDFs are turned into a table from the positions of
 * their text (see lib/statement-read.ts). This file only works on that table.
 *
 * When there's a balance column, every row is checked against it: the balance
 * must go down by a debit and up by a credit. That catches amounts that landed
 * in the wrong column, and rows that weren't read properly.
 */

import { findKind, withoutSymbol } from "@/lib/bill-parse";

export type Cell = string | number | boolean | Date | null | undefined;

export interface StatementRow {
  /** Stable id for the review list */
  id: string;
  date: string;
  /** Short name for the entry, e.g. "Ravi Textiles" from a long UPI narration */
  particular: string;
  /** The narration as printed (for the description) */
  narration: string;
  amount: number;
  type: "debit" | "credit";
  /** Kind of spending guessed from the narration (Food, Fuel…), for picking a category */
  kind: string;
  /** The balance after this row didn't match: the row may be misread */
  unsure: boolean;
}

export interface StatementResult {
  rows: StatementRow[];
  /** Rows dated before the 13-month window (left out) */
  older: number;
  /** Rows dated after today (left out) */
  future: number;
  /** Bank name found on the statement, if any */
  bank: string | null;
  /** Rows the balance check flagged */
  unsure: number;
  /** Rows whose ₹ sign was read as a digit, corrected with the balance (also marked unsure, so they're checked) */
  corrected: number;
  /** Whether a balance column was there to check against */
  checked: boolean;
  /** The balance just before the first row that's added (on that row's date), when the statement shows it */
  opening: { amount: number; date: string } | null;
}

/* ---------- cells ---------- */

const text = (v: Cell) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).replace(/\s+/g, " ").trim();

/** "1,23,456.50", "1,250.00 Dr", "(450.00)", "-450" → number (sign kept); "" / "-" → null. */
export function amountCell(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v !== 0 ? v : null;
  const s = text(v);
  if (!s || /^[-–—]+$/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /\bdr\.?$/i.test(s);
  // A ₹ sign drawn by a special font can come out as a separate "2" or "`" before the number ("2 1,500.00"):
  // when there are several numbers, the one with paise is the amount.
  const found = s.replace(/[₹$€£`]|\b(rs|inr)\b\.?/gi, " ").match(/\d[\d,]*(?:\.\d{1,2})?/g);
  if (!found) return null;
  const m = [...found].reverse().find((x) => /\.\d{1,2}$/.test(x)) ?? found[found.length - 1];
  const n = Number(m.replace(/,/g, ""));
  if (!Number.isFinite(n) || n === 0) return null;
  return neg ? -n : n;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

function key(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** Statement dates, day first (Indian banks): 01/12/2026, 01-12-26, 01 Dec 2026, 01-Dec-26, 2026-12-01, Excel dates. */
export function dateCell(v: Cell, monthFirst = false): string | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "number") return v > 20000 && v < 80000 ? new Date(EXCEL_EPOCH + v * 864e5).toISOString().slice(0, 10) : null;
  const s = text(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return key(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
  if (m) return monthFirst ? key(+m[3], +m[1], +m[2]) : key(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s\-/.]*([a-z]{3,9})[\s\-/.,]*(\d{2}|\d{4})\b/i);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return key(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  m = s.match(/^([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/i);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return key(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  return null;
}

/* ---------- the header row ---------- */

type Col = "date" | "valueDate" | "narration" | "ref" | "debit" | "credit" | "amount" | "drcr" | "balance";

const COLS: [Col, RegExp][] = [
  ["valueDate", /^value\s*(date|dt)\b/],
  ["date", /^(txn|tran|transaction|trans|posting|post|book(ing)?)?\.?\s*(date|dt)\b|^date$/],
  ["narration", /narration|description|particulars|details|remarks|transaction\s*(details|remarks)|^transaction$/],
  ["ref", /chq|cheque|ref(erence)?\s*(no|number|#)?|^ref/],
  ["debit", /withdrawal|debit|^dr\.?(\s*amount)?$|paid\s*out|money\s*out/],
  ["credit", /deposit|credit|^cr\.?(\s*amount)?$|paid\s*in|money\s*in|receipts?/],
  ["drcr", /^(dr\s*\/\s*cr|cr\s*\/\s*dr|type|txn\s*type|debit\s*\/\s*credit)$/],
  ["amount", /^(transaction\s*)?amount(\s*\(?(inr|rs\.?|₹)\)?)?$/],
  ["balance", /balance/],
];

/** Which column is which, from a header row; null when the row isn't a statement header. */
export function readHeader(row: Cell[]): Partial<Record<Col, number>> | null {
  const map: Partial<Record<Col, number>> = {};
  row.forEach((c, i) => {
    const h = text(c).toLowerCase().replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
    if (!h || h.length > 40) return;
    // "Debit/Credit" as one column is the type, not an amount.
    const found = /debit\s*\/\s*credit|dr\s*\/\s*cr|cr\s*\/\s*dr/.test(h) ? "drcr" : COLS.find(([, re]) => re.test(h))?.[0];
    if (found && map[found] === undefined) map[found] = i;
  });
  if (map.date === undefined && map.valueDate !== undefined) map.date = map.valueDate;
  const hasMoney = (map.debit !== undefined && map.credit !== undefined) || map.amount !== undefined;
  return map.date !== undefined && map.narration !== undefined && hasMoney ? map : null;
}

/**
 * PDF tables wrap long cells onto extra lines: a date as "01" / "Dec" / "2026", a narration over two
 * or three lines. Join the lines of each transaction back into one row: a row has its amounts on one
 * line, so a new row starts at the next line with an amount. Lines in between belong to the row above,
 * unless they start a new date while the row above already has a complete date (cells aligned to the
 * middle, where the first lines come before the amounts).
 */
export function joinWrappedRows(header: Cell[], lines: string[][]): string[][] {
  const col = readHeader(header);
  if (!col) return lines;
  const money = (["debit", "credit", "amount", "balance"] as Col[]).map((c) => col[c]).filter((i): i is number => i !== undefined);
  const hasMoney = (l: string[]) => money.some((i) => amountCell(l[i]) != null);
  const d = col.date!;
  const join = (a: string[], b: string[]) => a.map((c, i) => [c, b[i]].filter(Boolean).join(" "));
  const out: string[][] = [];
  let cur: string[] | null = null;
  let curMoney = false;
  let pending: string[] | null = null;
  for (const line of lines) {
    if (hasMoney(line)) {
      const start = pending ? join(pending, line) : line;
      pending = null;
      if (cur && !curMoney) {
        cur = join(cur, start);
      } else {
        if (cur) out.push(cur);
        cur = start;
      }
      curMoney = true;
      continue;
    }
    if (cur && curMoney && line[d] && dateCell(cur[d])) {
      pending = pending ? join(pending, line) : line; // the start of the next row
    } else if (pending) {
      pending = join(pending, line);
    } else {
      cur = cur ? join(cur, line) : line;
    }
  }
  if (cur) out.push(cur);
  if (pending) out.push(pending);
  return out;
}

/* ---------- a short name from the narration ---------- */

const NOISE =
  /^(upi|imps|neft|rtgs|ach|nach|ecs|pos|ecom|atm|atw|nwd|eaw|mb|ib|ibft|bil|bilpay|billpay|inb|onl|mmt|dr|cr|debit|credit|card|txn|ref|by|to|from|transfer|trf|tfr|payment|paid|pay|sent|received|via|using|p2a|p2m|p2p|collect|request|mandate|si|yono|sbi|hdfc|icici|axis|kotak|ybl|okaxis|oksbi|okicici|okhdfcbank|paytm|apl|ibl|axl|upi\s*lite|na|null|others?|misc|india|ltd|pvt|limited|private)$/i;

const PLAIN: [RegExp, string][] = [
  [/\b(atm|atw|nwd|cash\s*withdrawal|cash\s*wdl)\b/i, "ATM cash withdrawal"],
  [/\b(int(erest)?\.?\s*(pd|paid|credit|cr)|sb\s*int|credit\s*interest)\b/i, "Interest"],
  [/\bsalary|\bsal\b/i, "Salary"],
  [/\b(chg|charges?|fee|gst\s*on|sms\s*alert|amc|annual\s*maint|min\s*bal)\b/i, "Bank charges"],
  [/\bemi\b|loan\s*(repay|instal)/i, "Loan EMI"],
];

function titleCase(s: string): string {
  return /[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** "UPI/DR/433812345678/RAVI TEXTILES/SBIN/ravi@okaxis/Payment" → "Ravi Textiles". Falls back to the narration itself. */
export function shortName(narration: string): string {
  const n = narration.replace(/\s+/g, " ").trim();
  for (const [re, name] of PLAIN) if (re.test(n) && !/\bupi\b/i.test(n)) return name;
  const parts = n
    .split(/[/|\\:*]+|\s-\s|-(?=[A-Z])|(?<=\d)-|\s{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const p of parts) {
    const t = p
      .replace(/\b\w*[X*]{3,}\w*\b|\b\d{5,}\b/gi, " ") // masked card numbers, reference numbers
      .replace(/^\s*(upi|neft|imps|rtgs|pos|ach|to|by|from)\s+/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!t || NOISE.test(t)) continue;
    if (/@/.test(t)) continue; // UPI id
    if (/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(t)) continue; // IFSC
    const letters = (t.match(/\p{L}/gu) ?? []).length;
    const digits = (t.match(/\d/g) ?? []).length;
    if (letters < 3 || digits > letters) continue; // reference numbers, masked card numbers
    return titleCase(t.replace(/\b[X*]{4,}\d*\b/gi, "").replace(/\s+/g, " ").trim()).slice(0, 120);
  }
  return titleCase(n).slice(0, 120) || "Bank transaction";
}

const BANKS: [RegExp, string][] = [
  [/state\s*bank\s*of\s*india|\bsbi\b/i, "SBI"],
  [/hdfc/i, "HDFC"],
  [/icici/i, "ICICI"],
  [/axis\s*bank/i, "Axis"],
  [/federal\s*bank/i, "Federal Bank"],
  [/kotak/i, "Kotak"],
  [/canara/i, "Canara"],
  [/union\s*bank/i, "Union Bank"],
  [/south\s*indian\s*bank/i, "South Indian Bank"],
  [/bank\s*of\s*baroda/i, "Bank of Baroda"],
  [/punjab\s*national|\bpnb\b/i, "PNB"],
  [/indusind/i, "IndusInd"],
  [/\byes\s*bank/i, "Yes Bank"],
  [/idfc/i, "IDFC First"],
  [/esaf/i, "ESAF"],
  [/kerala\s*gramin/i, "Kerala Gramin Bank"],
  [/indian\s*overseas|\biob\b/i, "IOB"],
  [/bank\s*of\s*india/i, "Bank of India"],
  [/central\s*bank/i, "Central Bank"],
  [/\bindian\s*bank\b/i, "Indian Bank"],
  [/catholic\s*syrian|\bcsb\b/i, "CSB"],
  [/dhanlaxmi/i, "Dhanlaxmi"],
];

export function findBank(textBlob: string): string | null {
  return BANKS.find(([re]) => re.test(textBlob))?.[1] ?? null;
}

/* ---------- the table ---------- */

export function parseStatementTable(
  table: Cell[][],
  opts: { today: string; cutoff: string; context?: string; monthFirst?: boolean },
): StatementResult {
  const hi = table.findIndex((r) => readHeader(r));
  if (hi < 0) throw new Error("We couldn't find the transactions table in this file. It needs columns like Date, Narration, Withdrawal / Deposit (or Debit / Credit) and Balance.");
  const col = readHeader(table[hi])!;
  const at = (r: Cell[], c: Col) => (col[c] === undefined ? undefined : r[col[c]!]);

  // Dates like 03/04/2026 are day first, unless the file shows otherwise (a "13/..." in the second place).
  const monthFirst =
    opts.monthFirst ??
    (table.slice(hi + 1).some((r) => /^\d{1,2}[/-](1[3-9]|2\d|3[01])[/-]/.test(text(at(r, "date")))) &&
      !table.slice(hi + 1).some((r) => /^(1[3-9]|2\d|3[01])[/-]\d{1,2}[/-]/.test(text(at(r, "date")))));

  interface Raw {
    date: string;
    narration: string;
    debit: number | null;
    credit: number | null;
    balance: number | null;
  }
  const raws: Raw[] = [];
  let opening: number | null = null;
  for (const r of table.slice(hi + 1)) {
    if (readHeader(r)) continue; // the header again on the next page
    const narration = text(at(r, "narration"));
    const date = dateCell(at(r, "date") as Cell, monthFirst);
    if (!date) {
      if (/opening\s*balance|balance\s*(b\/f|brought\s*forward)/i.test(r.map(text).join(" "))) {
        const nums = r.map((c) => amountCell(c)).filter((n): n is number => n != null);
        if (nums.length) opening = nums[nums.length - 1];
        continue;
      }
      // A narration that wraps onto the next line(s): add it to the row above.
      const last = raws[raws.length - 1];
      const moneyHere = [at(r, "debit"), at(r, "credit"), at(r, "amount")].some((c) => amountCell(c as Cell) != null);
      if (last && narration && !moneyHere && !/closing\s*balance|total|statement\s*summary|page\s*\d/i.test(narration)) last.narration = `${last.narration} ${narration}`.trim();
      continue;
    }
    if (/opening\s*balance|b\/f$/i.test(narration)) {
      opening = amountCell(at(r, "balance") as Cell);
      continue;
    }
    let debit: number | null = null;
    let credit: number | null = null;
    if (col.debit !== undefined && col.credit !== undefined) {
      debit = amountCell(at(r, "debit") as Cell);
      credit = amountCell(at(r, "credit") as Cell);
      if (debit != null) debit = Math.abs(debit);
      if (credit != null) credit = Math.abs(credit);
    } else {
      // One amount column: the type is in a Dr/Cr column or after the amount ("1,250.00 Cr"), else negative = money out.
      const a = amountCell(at(r, "amount") as Cell);
      if (a != null) {
        const t = `${text(at(r, "drcr"))} ${text(at(r, "amount"))}`.toLowerCase();
        const isCredit = /\bcr\b|credit|deposit/.test(t) ? true : /\bdr\b|debit|withdraw/.test(t) ? false : a > 0;
        if (isCredit) credit = Math.abs(a);
        else debit = Math.abs(a);
      }
    }
    if (debit == null && credit == null) continue;
    let balance = amountCell(at(r, "balance") as Cell);
    // "12,345.00 Cr" is a positive balance; "Dr" balances are overdrawn.
    const balText = text(at(r, "balance"));
    if (balance != null && /cr\.?$/i.test(balText)) balance = Math.abs(balance);
    raws.push({ date, narration, debit, credit, balance });
  }
  if (!raws.length) throw new Error("No transactions were found in this statement.");

  // Newest first? Turn it around so the balance check runs in time order.
  const descending = raws.length > 1 && raws[0].date > raws[raws.length - 1].date;
  const ordered = descending ? [...raws].reverse() : raws;

  // Balance check: prev − debit + credit = balance. Fix an amount in the wrong column; flag the rest.
  const checked = ordered.filter((r) => r.balance != null).length >= Math.min(3, ordered.length);
  let prev: number | null = opening;
  const flags = new Set<Raw>();
  const corrected = new Set<Raw>();
  const near = (a: number, b: number) => Math.abs(a - b) < 0.015;
  for (const r of ordered) {
    if (checked && r.balance != null && prev != null) {
      const amt = (r.debit ?? 0) || (r.credit ?? 0);
      const asIs = prev - (r.debit ?? 0) + (r.credit ?? 0);
      if (!near(asIs, r.balance)) {
        if (near(prev - amt, r.balance) && r.credit != null && r.debit == null) [r.debit, r.credit] = [r.credit, null];
        else if (near(prev + amt, r.balance) && r.debit != null && r.credit == null) [r.credit, r.debit] = [r.debit, null];
        else if (fixSymbol(r, prev)) corrected.add(r);
        else flags.add(r);
      }
    }
    if (r.balance != null) prev = r.balance;
  }

  /**
   * The ₹ sign read as a "2" or "7" glued to a number ("₹1,500.00" → "21,500.00"), in the amount, the balance or both.
   * Only fixed when the corrected numbers make the balance add up exactly.
   */
  function fixSymbol(r: Raw, before: number): boolean {
    const isDebit = r.debit != null;
    const amt = (isDebit ? r.debit : r.credit)!;
    const bal = r.balance!;
    const amts = [amt, withoutSymbol(amt)].filter((x): x is number => x != null);
    const bals = [bal, withoutSymbol(bal)].filter((x): x is number => x != null);
    for (const a of amts)
      for (const b of bals) {
        if (a === amt && b === bal) continue;
        if (near(isDebit ? before - a : before + a, b)) {
          if (isDebit) r.debit = a;
          else r.credit = a;
          r.balance = b;
          return true;
        }
      }
    return false;
  }

  // The balance before the first row inside the 13 months: the printed opening balance, carried past any older rows,
  // or worked back from the first row's own balance.
  let windowOpening: StatementResult["opening"] = null;
  let bal: number | null = opening;
  for (const r of ordered) {
    const d = r.debit ?? 0;
    const c = r.credit ?? 0;
    if (r.date >= opts.cutoff && r.date <= opts.today) {
      const before = bal ?? (r.balance != null ? r.balance + d - c : null);
      if (before != null && before > 0.005) windowOpening = { amount: Math.round(before * 100) / 100, date: r.date };
      break;
    }
    bal = r.balance ?? (bal != null ? bal - d + c : null);
  }

  let older = 0;
  let future = 0;
  const rows: StatementRow[] = [];
  ordered.forEach((r, i) => {
    if (r.date < opts.cutoff) return void older++;
    if (r.date > opts.today) return void future++;
    const push = (amount: number, type: "debit" | "credit") => {
      const narration = r.narration || (type === "debit" ? "Withdrawal" : "Deposit");
      rows.push({
        id: `s${i}${type[0]}`,
        date: r.date,
        particular: shortName(narration),
        narration: narration.slice(0, 500),
        amount: Math.round(amount * 100) / 100,
        type,
        kind: type === "debit" ? findKind(narration) : "",
        unsure: flags.has(r) || corrected.has(r),
      });
    };
    if (r.debit) push(r.debit, "debit");
    if (r.credit) push(r.credit, "credit");
  });

  const headerText = table.slice(0, hi).map((r) => r.map(text).join(" ")).join(" ");
  return {
    rows,
    older,
    future,
    bank: findBank(`${opts.context ?? ""} ${headerText}`),
    unsure: ordered.filter((r) => flags.has(r) && r.date >= opts.cutoff && r.date <= opts.today).length,
    corrected: ordered.filter((r) => corrected.has(r) && r.date >= opts.cutoff && r.date <= opts.today).length,
    checked,
    opening: windowOpening,
  };
}
