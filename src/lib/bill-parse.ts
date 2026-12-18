import type { BillScanResult } from "@/lib/bill-scan-types";

/*
 * Turns the text read from a bill (by on-device OCR, or a PDF's own text) into
 * expense fields. Pure rules, no AI: it looks for the labelled total, a bill
 * date, the shop name at the top, the bill number and the item lines.
 *
 * Bills come in every style, so every rule has a fallback, and anything it is
 * unsure about lowers the confidence so the form asks the user to check.
 */

// ---------- amounts ----------

/** "1,23,456.00", "1,250", "12,50" (comma decimal), "450". Spaces are column gaps on receipts ("1  165.00" is qty 1, ₹165), never thousands. */
const AMOUNT_RE = /(?<![\d.,])(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\d])/g;

/** Parse one printed number; returns null when it isn't a sensible amount. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/\s/g, "");
  // Comma used as the decimal mark: "12,50" or "1.234,50"
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  // A comma before only 1–2 final digits is a decimal point (thousand groups always end in 3 digits):
  // phone photos often turn "1500.00" into "1500,0" or "1,500,00", which must not become 15000.
  else if (/,\d{1,2}$/.test(s)) s = s.replace(/,(?=\d{1,2}$)/, ".").replace(/,/g, "");
  else s = s.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.round(n * 100) / 100 : null;
}

/** Every amount on a line, left to right (skips things that look like dates, times, phone numbers, percentages). */
function amountsIn(line: string): number[] {
  return amountsWithRaw(line).map((a) => a.n);
}

/** Same as amountsIn, with each number as it was printed ("42010", "420.10"). */
function amountsWithRaw(line: string): { n: number; raw: string }[] {
  const cleaned = line
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, " ") // dates
    .replace(/\b\d{4}[/.-]\d{1,2}[/.-]\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}(st|nd|rd|th)?[\s/.-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s/.,-]*\d{2,4}\b/gi, " ")
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{1,2}(st|nd|rd|th)?,?\s*\d{4}\b/gi, " ")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " ") // times
    .replace(/\b\d+(\.\d+)?\s?%/g, " ") // 18%
    .replace(/\+?\d[\d\s-]{9,}\d/g, (m) => (m.replace(/\D/g, "").length >= 10 && !/[.,]\d{2}$/.test(m) ? " " : m)); // phone numbers
  const out: { n: number; raw: string }[] = [];
  for (const m of cleaned.matchAll(AMOUNT_RE)) {
    const n = parseAmount(m[1]);
    if (n != null) out.push({ n, raw: m[1] });
  }
  return out;
}

// ---------- OCR clean-up ----------

/** Common OCR slips in numbers: O→0, l/I→1, S→5 between digits; "Rs" variants; stray spaces in "1, 250". */
export function normalizeOcr(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/(?<=\d)[oO](?=[\d.,])|(?<=\d[.,]?)[oO](?!\p{L})/gu, "0")
    .replace(/(?<=\p{L})0(?=\p{L})/gu, "O")
    .replace(/(?<=\d)[lI|](?=\d)/g, "1")
    .replace(/(?<=\d)S(?=\d)/g, "5")
    .replace(/(\d)\s*([.,])\s*(\d{2})(?!\d)/g, "$1$2$3") // "250 . 00" → "250.00"
    // The decimal point read as another mark: "420'10", "420·10", "420`10", "420:10" (not a time: 3+ digits first).
    .replace(/(\d)['`´·•°](\d{2})(?!\d)/g, "$1.$2")
    .replace(/(\d{3,}):(\d{2})(?![\d:])/g, "$1.$2")
    // The ₹ sign read as a stray mark before an amount: "% 420.10", "& 420.10", "Z420.10", "R5 420", "RS.420".
    .replace(/(^|(?<![\d.,]\s?)[\s:=(])[%&¥Zz?](?=\s?\d)/gm, "$1₹")
    .replace(/\bR[5S][.,]?(?=\s?\d)/g, "Rs.")
    .replace(/[“”]/g, '"')
    .replace(/[ \t]+/g, " ");
}

// ---------- total ----------

/** Labels for the amount actually paid, strongest first. */
const TOTAL_LABELS: [RegExp, number][] = [
  [/grand\s*total|g\.?\s*total/i, 10],
  [/net\s*(amount|amt|payable|total|to\s*pay)/i, 9],
  [/(total|amount|amt)\s*(payable|to\s*pay)|you\s*pay|to\s*pay/i, 9],
  [/amount\s*paid|paid\s*amount|total\s*paid|payment\s*(successful|done|of)|paid\s*(successfully|to)|you\s*paid|debited/i, 8],
  [/bill\s*(amount|amt|total)|invoice\s*(total|amount|value)|total\s*(amount|amt|value|rs|inr|₹)/i, 7],
  [/\btotal\b|\btotl\b|\btota1\b/i, 5],
  [/^\s*(sale\s*)?(amount|amt)\b\s*(\(?(rs|inr|₹)\.?\)?)?\s*[:.=-]/i, 6],
  [/amount\s*due|balance\s*due|due\s*amount/i, 4],
  [/\bcash\b|\bcard\b|\bupi\b|tendered/i, 2],
];
/** Lines that mention "total" but are not the amount paid. */
const NOT_TOTAL = /sub\s*-?\s*total|total\s*(qty|quantity|items?|no\.?\s*of|savings?|saved|discount|tax|gst|weight|kgs?|pcs)|savings?|you\s*saved|discount|round(ed)?\s*off|cgst|sgst|igst|\bgst\b|\bvat\b|\btax\b|cess|change\s*(due|returned)?|balance\s*(amt|amount)?\s*$|tip|mrp\s*total/i;

interface TotalPick {
  amount: number;
  strength: number;
  /** The number as printed, when known ("42010" vs "420.10"). */
  raw?: string;
}

function findTotal(lines: string[]): TotalPick | null {
  let best: (TotalPick & { index: number }) | null = null;
  lines.forEach((line, i) => {
    if (NOT_TOTAL.test(line) && !/grand\s*total|net\s*(amount|payable)/i.test(line)) return;
    const label = TOTAL_LABELS.find(([re]) => re.test(line));
    if (!label) return;
    // The amount is usually on the same line, else on the next one.
    let nums = amountsWithRaw(line.replace(label[0], " "));
    // ...but only when that line is just an amount (not "3 Dec 2026, 4:12 pm" or another label).
    const next = lines[i + 1];
    const justAmount = (l: string) => !/\p{L}/u.test(l.replace(/\b(rs|inr)\b\.?/gi, ""));
    if (!nums.length && next && justAmount(next)) nums = amountsWithRaw(next);
    if (!nums.length) return;
    const { n: amount, raw } = nums[nums.length - 1];
    // Stronger label wins; on a tie the later line (totals sit at the bottom) and the bigger amount.
    if (!best || label[1] > best.strength || (label[1] === best.strength && (i > best.index || amount > best.amount))) {
      best = { amount, raw, strength: label[1], index: i };
    }
  });
  if (best) {
    const b = best as TotalPick;
    return { amount: b.amount, strength: b.strength, raw: b.raw };
  }

  // Payment screenshots: a big "₹ 1,250" with no label.
  const withSymbol = lines.flatMap((l) => (/₹|\brs\.?|\binr\b|\$|€|£|\baed\b/i.test(l) ? amountsIn(l) : []));
  if (withSymbol.length) return { amount: Math.max(...withSymbol), strength: 3 };

  // Last resort: the largest amount with paise/cents.
  const decimals = lines.flatMap((l) => (/\d[.,]\d{2}(?!\d)/.test(l) ? amountsIn(l) : []));
  if (decimals.length) return { amount: Math.max(...decimals), strength: 1 };
  return null;
}

// ---------- date ----------

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?";

const pad = (n: number) => String(n).padStart(2, "0");
const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

function validDate(y: number, m: number, d: number, today: string): string | null {
  y = fullYear(y);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // 31 Feb
  const key = `${y}-${pad(m)}-${pad(d)}`;
  const t = Date.parse(today);
  // A bill is not from the future, and not older than ~3 years.
  if (key > today || Date.parse(key) < t - 3 * 366 * 864e5) return null;
  return key;
}

/** Every date on a line, as YYYY-MM-DD (day-first for 03/04/2026). */
function datesIn(line: string, today: string): string[] {
  const out: string[] = [];
  const push = (v: string | null) => v && out.push(v);
  for (const m of line.matchAll(/\b(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\b/g)) push(validDate(+m[1], +m[2], +m[3], today));
  for (const m of line.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)) {
    const a = +m[1], b = +m[2], y = +m[3];
    // Day first; fall back to month first only when day-first is impossible (e.g. 04/23/2026).
    push(validDate(y, b, a, today) ?? validDate(y, a, b, today));
  }
  for (const m of line.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s/.-]*${MON}[\\s/.,-]*(\\d{2,4})\\b`, "gi"))) {
    push(validDate(+m[3], MONTHS[m[2].toLowerCase().slice(0, 3)], +m[1], today));
  }
  for (const m of line.matchAll(new RegExp(`\\b${MON}\\s*(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(\\d{2,4})\\b`, "gi"))) {
    push(validDate(+m[3], MONTHS[m[1].toLowerCase().slice(0, 3)], +m[2], today));
  }
  return out;
}

function findDate(lines: string[], today: string): string | null {
  const labelled: string[] = [];
  const others: string[] = [];
  for (const line of lines) {
    if (/due|valid|expir|exp\.?\s*date|best\s*before|use\s*by|warranty|next\s*(bill|reading)|last\s*date/i.test(line)) continue;
    const found = datesIn(line, today);
    if (!found.length) continue;
    (/\b(date|dt|dated|bill\s*date|invoice\s*date|txn|transaction|paid\s*on|on)\b/i.test(line) ? labelled : others).push(...found);
  }
  return labelled[0] ?? others[0] ?? null;
}

// ---------- shop, bill number, items, kind ----------

const HEADER_NOISE =
  /tax\s*invoice|\binvoice|\breceipt|cash\s*memo|\bestimate|bill\s*of\s*supply|\bduplicate|\boriginal|\bcopy\b|\bgstin|\bgst\s*no|\bfssai|\bcin\b|\bpan\b|\bph(one)?\b|\bmob(ile)?\b|\btel\b|email|www\.|\.com\b|\bwelcome|\bthank|order\s*(no|id)|\btable\b|\bkot\b|\bcashier|\bcounter\b|\bdate\b|\btime\b|bill\s*no|payment\s*(successful|done)/i;

function titleCase(s: string): string {
  return /[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** Words that look like real words (3+ letters with a vowel), not logo noise like "glo 4" or "SE ra". */
const realWords = (s: string) => s.split(/[\s,.\-&]+/).filter((w) => /^\p{L}{3,}$/u.test(w) && /[aeiouy]/i.test(w) && !/^(.)\1+$/i.test(w));

function findMerchant(lines: string[]): string | null {
  // The shop name is near the top, above the date / bill no. Logos above it often read as junk,
  // so score the top lines and take the one that looks most like a name (two or more real words).
  const top: { line: string; score: number; i: number }[] = [];
  for (const [i, raw] of lines.slice(0, 10).entries()) {
    if (i > 0 && /\b(date|bill\s*no|invoice\s*no|cashier|token|table)\b/i.test(raw)) break;
    const line = raw
      .replace(/[^\p{L}\p{N}&'.,\- ]/gu, "")
      .replace(/^[\s\-.,']+|[\s\-.,']+$/g, "")
      .replace(/\s+[=~]\s+/g, " - ") // OCR often reads a dash as "=" or "~"
      .trim();
    const letters = (line.match(/\p{L}/gu) ?? []).length;
    if (letters < 3 || letters / line.length < 0.6 || HEADER_NOISE.test(line)) continue;
    const words = realWords(line);
    if (!words.length) continue;
    // Payment apps: "Paid to Ravi Stores" → "Ravi Stores"
    const name = line.replace(/^(paid\s*to|to)\s+/i, "");
    top.push({ line: name, score: Math.min(words.length, 4) * 3 + (words.length >= 2 ? 4 : 0) - i * 0.5, i });
  }
  if (top.length) {
    let best = top.reduce((a, b) => (b.score > a.score ? b : a));
    // A lost first letter ("heba Biriyani" when the logo above says "Sheba"): borrow it back.
    const first = best.line.split(" ")[0];
    const fuller = top.flatMap((t) => realWords(t.line)).find((w) => w.length === first.length + 1 && w.toLowerCase().endsWith(first.toLowerCase()));
    if (fuller) best = { ...best, line: fuller + best.line.slice(first.length) };
    return titleCase(best.line).slice(0, 80);
  }
  const paidTo = lines.map((l) => l.match(/(?:paid\s*to|to)\s*[:-]?\s*([\p{L}][\p{L}&'. ]{2,60})/iu)?.[1]).find(Boolean);
  return paidTo ? titleCase(paidTo.trim()) : null;
}

function findBillNumber(text: string): string | null {
  // Same line only ([ \t], not \s), first match that contains a digit (so words like "DATE" are skipped).
  const re =
    /\b(?:bill|invoice|inv|receipt|rcpt|order|txn|transaction|trans|ref(?:erence)?|utr|upi[ \t]*ref|pnr|ticket)[ \t]*(?:no\.?|number|num|#|id)?[ \t]*[:#.\-]?[ \t]*([A-Z0-9][A-Z0-9/\-]{2,24})\b/gi;
  for (const m of text.matchAll(re)) {
    const v = m[1].replace(/[-/]+$/, "");
    if (/\d/.test(v)) return v;
  }
  return null;
}

const ITEM_SKIP = /total|amount|amt|tax|gst|vat|cess|discount|round|change|cash|card|upi|paid|balance|qty|rate|price|mrp|hsn|description|particulars|item\s*name|thank|visit|savings?|saved/i;

function findItems(lines: string[], total: number | null): { name: string; amount: number | null }[] {
  const items: { name: string; amount: number | null }[] = [];
  const clean = (s: string) =>
    s
      .replace(AMOUNT_RE, " ")
      .replace(/[₹$€£¢¥]|\brs\.?\b|\binr\b/gi, " ")
      .replace(/\b(x|nos?|pcs?|kg|g|ml|l|ltr)\b\.?/gi, " ")
      .replace(/[^\p{L}\p{N}&'.\- ]/gu, " ") // OCR often turns column lines into | [ ]
      .replace(/\s+/g, " ")
      .trim();
  const withPaise = lines.filter((l) => /\d[.,]\d{2}(?!\d)/.test(l)).length >= 2;
  for (const [i, line] of lines.entries()) {
    // Items end where the totals start.
    if (items.length && /sub\s*-?\s*total|grand\s*total|net\s*(amount|payable)|^total\b|total\s*qty/i.test(line)) break;
    if (ITEM_SKIP.test(line)) continue;
    // Header fields ("Token No.: 65", "Dine In: 3") are not items; nor are bare numbers on a bill that prints paise.
    if (/\p{L}\.?\s*[:#]\s*\d/u.test(line)) continue;
    if (withPaise && !/\d[.,]\d{1,2}(?!\d)/.test(line)) continue;
    const nums = amountsIn(line);
    if (!nums.length) continue;
    let name = clean(line);
    // Long names wrap: "Alfahm Mandhi  1 440.00 440.00" then "(Half)" on the next line.
    const next = lines[i + 1];
    if (next && !/\d/.test(next) && !ITEM_SKIP.test(next) && next.length <= 30) {
      const extra = next
        .replace(/[^\p{L}()&'.\- ]/gu, " ")
        .split(/\s+/)
        .filter((w) => /^\(?\p{L}{3,}\)?$/u.test(w) || /^\(\p{L}+\)$/u.test(w)) // drop OCR crumbs like "Ng", "|"
        .join(" ");
      if (extra) name = `${name} ${extra}`;
    }
    const letters = (name.match(/\p{L}/gu) ?? []).length;
    if (letters < 3 || name.length > 60) continue;
    const amount = nums[nums.length - 1];
    // More than the total: not an item, unless it's one with a lost decimal point (checkItems fixes or drops it).
    if (total != null && amount > total * 100) continue;
    const nice = titleCase(name);
    items.push({ name: nice.charAt(0).toUpperCase() + nice.slice(1), amount });
    if (items.length >= 15) break;
  }
  return items;
}

// ---------- cross-checks ----------

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.01);
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Lines whose amount should equal (or be close to) what was paid: sub total, cash, UPI… */
const PAID_LINE = /sub\s*-?\s*total|total|amount|amt|net|payable|paid|cash|card|upi|tendered|received/i;

/**
 * A photo can lose the decimal point ("1500.00" read as "150000" or "15000"). Check the total against the other
 * numbers on the bill: the item prices and other "paid" lines. If they agree with a tenth or hundredth of it, use that.
 */
function checkTotal(total: number, lines: string[], items: { amount: number | null }[]): { amount: number; misread: number | null; agreed: boolean } {
  const prices = items.map((i) => i.amount).filter((a): a is number => a != null);
  const itemSum = prices.length >= 2 ? round2(prices.reduce((s, a) => s + a, 0)) : null;
  const others = lines.filter((l) => PAID_LINE.test(l) && !/%|qty|quantity|items?\b|no\.?\s*of|saving|saved|discount|tax|gst|cess/i.test(l)).flatMap(amountsIn);
  const seen = (n: number) => others.filter((x) => near(x, n)).length;
  if (itemSum != null && near(itemSum, total)) return { amount: total, misread: null, agreed: true };
  // "₹3,130.00" read as "23,130.00": the sub total line can carry the same slip, so the items decide first.
  const alt = withoutSymbol(total);
  if (alt != null && itemSum != null && closeTo(itemSum, alt)) return { amount: alt, misread: total, agreed: true };
  if (seen(total) >= 2) return { amount: total, misread: null, agreed: true };
  if (alt != null && seen(alt) >= 1 && !seen(total)) return { amount: alt, misread: total, agreed: true };
  for (const f of [10, 100]) {
    const c = round2(total / f);
    if (c < 1) break;
    // Items add up to it (tax can make the total a little more), or another paid line shows it.
    const byItems = itemSum != null && itemSum <= c * 1.01 && itemSum >= c * 0.7;
    if (byItems || seen(c) >= 1) return { amount: c, misread: total, agreed: true };
  }
  return { amount: total, misread: null, agreed: false };
}

/** Tighter than `near`: used where a match is the only evidence for changing a number. */
const closeTo = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.002);

/**
 * OCR often reads the ₹ sign as a "2" (sometimes "7") glued to the price: "₹620.00" → "2620.00",
 * "₹3,130.00" → "23,130.00". Returns the amount without that leading digit, or null when it can't be one.
 */
export function withoutSymbol(n: number): number | null {
  const [int, dec] = n.toFixed(2).split(".");
  if (int.length < 2 || !/^[27][1-9]/.test(int)) return null;
  return round2(Number(`${int.slice(1)}.${dec}`));
}

/**
 * Items whose ₹ sign was read as a digit make the items add up to more than the bill. Find the fewest such
 * items whose corrected prices make the items add up exactly to the total or the sub total (either of which
 * may carry the same slip). Changes nothing unless the sums prove it. Returns how many items were corrected.
 */
function checkSymbols(items: { amount: number | null }[], lines: string[], total: number | null): number {
  if (total == null) return 0;
  const priced = items.filter((i): i is { amount: number } => i.amount != null);
  const sum = round2(priced.reduce((s, i) => s + i.amount, 0));
  const subs = lines.filter((l) => /sub\s*-?\s*total/i.test(l)).flatMap(amountsIn);
  const targets = [total, ...subs, ...[total, ...subs].map(withoutSymbol)].filter((t): t is number => t != null && t > 0);
  if (priced.length < 2 || targets.some((t) => closeTo(sum, t)) || !targets.some((t) => sum > t)) return 0;

  const fixable = priced.map((i) => ({ item: i, alt: withoutSymbol(i.amount) })).filter((x): x is { item: { amount: number }; alt: number } => x.alt != null);
  if (!fixable.length || fixable.length > 15) return 0;
  for (const target of targets) {
    let best: number | null = null;
    for (let mask = 1; mask < 1 << fixable.length; mask++) {
      let s = sum;
      let count = 0;
      fixable.forEach((x, k) => {
        if (mask & (1 << k)) {
          s -= x.item.amount - x.alt;
          count++;
        }
      });
      if (closeTo(round2(s), target) && (best == null || count < popcount(best))) best = mask;
    }
    if (best != null) {
      fixable.forEach((x, k) => {
        if (best! & (1 << k)) x.item.amount = x.alt;
      });
      return popcount(best);
    }
  }
  return 0;
}

const popcount = (n: number) => n.toString(2).replace(/0/g, "").length;

/** One item read with a lost decimal point (×10 or ×100) shows as the items adding up to more than the total. */
function checkItems(items: { name: string; amount: number | null }[], total: number | null): boolean {
  if (total == null) return false;
  const sum = round2(items.reduce((s, i) => s + (i.amount ?? 0), 0));
  if (sum <= total * 1.01) return false;
  for (const item of items) {
    if (item.amount == null) continue;
    for (const f of [10, 100]) {
      const fixed = round2(item.amount / f);
      if (near(round2(sum - item.amount + fixed), total)) {
        item.amount = fixed;
        return true;
      }
    }
  }
  return false;
}

/** A price printed with paise: "420.10", "1,250.00". */
const PAISE = /\d[.,]\d{2}(?!\d)/;

/**
 * On a bill that prints paise, a total line whose point was read as a space ("Total 420 10") would
 * otherwise give 10 (the spaces between columns separate numbers). Put the point back.
 */
function fixSpacedPaise(lines: string[]): string[] {
  if (lines.filter((l) => PAISE.test(l)).length < 2) return lines;
  return lines.map((l) => (!PAISE.test(l) && PAID_LINE.test(l) ? l.replace(/(\d{2,}) (\d{2})\s*$/, "$1.$2") : l));
}

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
const MONEY_WORDS = new Set(["rupee", "rupees", "rs", "inr", "only", "and", "paise", "paisa", "hundred", "in", "words"]);

function wordsToNumber(words: string[]): number | null {
  let total = 0;
  let cur = 0;
  let any = false;
  for (const w of words) {
    if (w in ONES) cur += ONES[w];
    else if (w === "hundred") cur = (cur || 1) * 100;
    else if (w in SCALES) {
      total += (cur || 1) * SCALES[w];
      cur = 0;
    } else continue; // "and"
    any = true;
  }
  return any ? total + cur : null;
}

/**
 * Many Indian bills print the total in words too: "Rupees Four Hundred Twenty and Ten Paise Only".
 * Words don't lose a decimal point or gain a ₹ digit, so this is a reliable check on the total.
 */
export function amountInWords(text: string): number | null {
  const tokens = text.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const known = (w: string) => w in ONES || w in SCALES || MONEY_WORDS.has(w);
  let found: number | null = null;
  for (let i = 0; i < tokens.length; i++) {
    if (!known(tokens[i])) continue;
    let j = i;
    while (j < tokens.length && known(tokens[j])) j++;
    const run = tokens.slice(i, j).filter((w) => w !== "in" && w !== "words");
    i = j;
    const numbers = run.filter((w) => w in ONES || w in SCALES || w === "hundred").length;
    if (numbers < 2 || !run.some((w) => /^(rupees?|rs|inr|only|paise|paisa)$/.test(w))) continue;
    const words = run.filter((w) => !/^(rupees?|rs|inr|only)$/.test(w));
    const p = words.findIndex((w) => w === "paise" || w === "paisa");
    let rupees: number | null;
    let paise = 0;
    if (p < 0) rupees = wordsToNumber(words);
    else {
      const after = words.slice(p + 1);
      if (after.some((w) => w in ONES)) {
        // "... and paise ten"
        rupees = wordsToNumber(words.slice(0, p));
        paise = wordsToNumber(after) ?? 0;
      } else {
        // "... and ten paise": the paise are after the last "and"
        const and = words.slice(0, p).lastIndexOf("and");
        rupees = and < 0 ? 0 : wordsToNumber(words.slice(0, and));
        paise = wordsToNumber(words.slice(and + 1, p)) ?? 0;
      }
    }
    if (rupees == null || paise >= 100) continue;
    const n = round2(rupees + paise / 100);
    if (n > 0) found = n; // the last one on the bill (the grand total is printed last)
  }
  return found;
}

/**
 * Is `read` the same figure as `truth`, misread? It lost its decimal point ("42010" for 420.10,
 * "42000" for 420.00) and/or gained a leading 2 or 7 from the ₹ sign ("242010").
 */
function sameDigits(read: number, truth: number): boolean {
  const digits = (n: number) => {
    const [i, d] = n.toFixed(2).split(".");
    return d === "00" ? i : i + d;
  };
  const r = digits(read);
  const t = digits(truth);
  const fits = (x: string) => x.startsWith(t) && /^0*$/.test(x.slice(t.length));
  return fits(r) || (/^[27]/.test(r) && fits(r.slice(1)));
}

/** Generic kind of spending, from words on the bill (used to pick the user's category). */
const KINDS: [string, RegExp][] = [
  ["Fuel", /petrol|diesel|\bfuel\b|\bhpcl\b|\bbpcl\b|indian\s*oil|\biocl?\b|nayara|shell|\bcng\b|filling\s*station|nozzle/i],
  ["Electricity", /electricity|\bkseb\b|\bkwh\b|units?\s*consumed|bescom|tneb|msedcl|power\s*(bill|supply)|energy\s*charges/i],
  ["Water", /water\s*(bill|charges|authority)|\bkwa\b/i],
  ["Phone & internet", /recharge|prepaid|postpaid|broadband|airtel|\bjio\b|vodafone|\bvi\b|\bbsnl\b|internet|fibre|fiber|wifi|dth/i],
  ["Medical", /pharma|medical|medicine|hospital|clinic|diagnostic|\blab\b|tablet|capsule|syrup|apollo|\bdr\.?\s/i],
  ["Travel", /\birctc\b|\bpnr\b|train|railway|\bbus\b|ksrtc|redbus|flight|airline|indigo|air\s*india|\buber\b|\bola\b|rapido|\bcab\b|taxi|\bauto\b|metro|toll|fastag|parking/i],
  ["Food", /restaurant|\bcafe\b|caf[eé]|hotel|biryani|\bmeals?\b|dine|swiggy|zomato|bakery|\btea\b|coffee|juice|pizza|burger|\bkot\b|table\s*no|\bveg\b|chicken|parotta|dosa/i],
  ["Groceries", /supermarket|super\s*market|hypermarket|\bmart\b|grocer|provision|fresh|reliance\s*(fresh|smart)|d-?mart|more\s*retail|big\s*bazaar|\brice\b|\batta\b|\bmilk\b|\boil\b|sugar|vegetables?/i],
  ["Shopping", /amazon|flipkart|myntra|meesho|ajio|\bmall\b|garments?|textiles?|fashion|footwear|electronics/i],
  ["Rent", /\brent\b|lease/i],
  ["Education", /school|college|tuition|\bfees?\b|academy|books?\b/i],
];

export function findKind(text: string): string {
  return KINDS.find(([, re]) => re.test(text))?.[0] ?? "";
}

function findCurrency(text: string): string | null {
  if (/₹|\brs\.?\s?\d|\binr\b|\brupees?\b/i.test(text)) return "INR";
  if (/\baed\b|dirham/i.test(text)) return "AED";
  // Only written codes count: OCR often misreads ₹ as £, € or $, which would wrongly warn about the currency.
  if (/\beur\b|\beuros?\b/i.test(text)) return "EUR";
  if (/\bgbp\b/i.test(text)) return "GBP";
  if (/\busd\b|\bus\s*dollars?\b/i.test(text)) return "USD";
  return null;
}

// ---------- all together ----------

export function parseBillText(rawText: string, today: string): BillScanResult {
  const text = normalizeOcr(rawText);
  const lines = fixSpacedPaise(
    text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const letters = (text.match(/\p{L}/gu) ?? []).length;

  if (letters < 6 && !/\d/.test(text)) {
    return empty("We couldn't find any text. Try a sharper, well-lit photo with the whole bill in view.");
  }

  let total = findTotal(lines);
  const words = amountInWords(text);
  const date = findDate(lines, today);
  const merchant = findMerchant(lines);
  const kind = findKind(text);
  const items = findItems(lines, total?.amount ?? null);
  const title = merchant && kind ? `${kind} at ${merchant}` : merchant ?? (kind ? `${kind} bill` : "");

  // Check the total (and the items) against each other before filling anything in.
  // The amount in words settles it when it's there.
  let check: { amount: number; misread: number | null; agreed: boolean } | null = null;
  if (words != null && !total) total = { amount: words, strength: 6 };
  else if (words != null && total) {
    if (closeTo(total.amount, words)) check = { amount: total.amount, misread: null, agreed: true };
    else if (sameDigits(total.amount, words)) check = { amount: words, misread: total.amount, agreed: true };
  }
  const symbolFixed = checkSymbols(items, lines, check?.amount ?? total?.amount ?? null);
  check ??= total ? checkTotal(total.amount, lines, items) : null;
  // Still unsure, on a bill that prints paise everywhere: a total printed without its point ("42010")
  // has lost it, as long as the fixed total is still at least the dearest item.
  if (total && check && !check.agreed && total.raw && /^\d{4,}$/.test(total.raw) && total.amount % 100 !== 0 && lines.filter((l) => PAISE.test(l)).length >= 2) {
    const fixed = round2(total.amount / 100);
    const dearest = Math.max(0, ...items.map((i) => i.amount ?? 0));
    const elsewhere = lines.flatMap(amountsIn).filter((n) => near(n, total!.amount)).length > 1;
    if (fixed >= dearest && !elsewhere) check = { amount: fixed, misread: total.amount, agreed: true };
  }
  if (check?.misread) total!.amount = check.amount;
  const itemFixed = checkItems(items, total?.amount ?? null) || symbolFixed > 0;
  // Whatever is still more than the whole bill isn't an item.
  if (total) for (let k = items.length - 1; k >= 0; k--) if ((items[k].amount ?? 0) > total.amount * 1.01) items.splice(k, 1);

  const strongTotal = (total?.strength ?? 0) >= 5;
  let confidence: BillScanResult["confidence"] = strongTotal && date ? "high" : total && (strongTotal || date) ? "medium" : "low";
  if ((check?.misread || itemFixed) && confidence === "high") confidence = "medium";
  const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const problem = check?.misread
    ? `The total looked like ${fmt(check.misread)}, but the other figures on the bill show ${fmt(check.amount)}, so we used ${fmt(check.amount)}. Please check the amount.`
    : total && !strongTotal
      ? "We weren't sure which number is the total. Please check the amount."
      : symbolFixed
        ? `${symbolFixed === 1 ? "One item price" : `${symbolFixed} item prices`} had the ₹ sign read as an extra digit and ${symbolFixed === 1 ? "was" : "were"} corrected so the items add up to the total. Please check the item amounts.`
        : itemFixed
        ? "One item price looked wrong and was corrected so the items add up to the total. Please check the item amounts."
        : null;

  return {
    isBill: true,
    merchant,
    title: title.slice(0, 120),
    total: total?.amount ?? null,
    currency: findCurrency(text),
    date,
    billNumber: findBillNumber(text),
    category: null,
    categoryHint: kind,
    items,
    confidence,
    problem,
  };
}

function empty(problem: string): BillScanResult {
  return { isBill: false, merchant: null, title: "", total: null, currency: null, date: null, billNumber: null, category: null, categoryHint: "", items: [], confidence: "low", problem };
}
