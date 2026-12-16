/*
 * Fixed, made-up sample data for the public /demo page (no account, nothing
 * stored). One household over six months, in the same shapes the app's own
 * charts use, so /demo shows the real chart components with sample numbers.
 */
import type { CategorySlice } from "@/components/charts/charts";
import type { SeriesPoint } from "@/lib/analytics";

export const DEMO_MONTH = "December 2026";

export const DEMO_CATEGORIES: (CategorySlice & { entries: number; lastMonth: number })[] = [
  { id: "rent", name: "Rent", icon: "home", color: "#257de0", total: 18000, entries: 1, lastMonth: 18000 },
  { id: "groceries", name: "Groceries", icon: "shopping-cart", color: "#00b894", total: 9640, entries: 14, lastMonth: 8920 },
  { id: "food", name: "Eating out", icon: "utensils", color: "#ee7fac", total: 4380, entries: 11, lastMonth: 5210 },
  { id: "travel", name: "Travel", icon: "train", color: "#f47230", total: 3260, entries: 9, lastMonth: 2140 },
  { id: "utilities", name: "Utilities", icon: "zap", color: "#6a4ce2", total: 2870, entries: 4, lastMonth: 3010 },
  { id: "shopping", name: "Shopping", icon: "shopping-bag", color: "#008a17", total: 2499, entries: 3, lastMonth: 4650 },
  { id: "health", name: "Health", icon: "heart-pulse", color: "#f2a600", total: 1150, entries: 2, lastMonth: 600 },
];

export const DEMO_SPENT = DEMO_CATEGORIES.reduce((s, c) => s + c.total, 0);
export const DEMO_LAST_MONTH = DEMO_CATEGORIES.reduce((s, c) => s + c.lastMonth, 0);
export const DEMO_INCOME = 65000;
export const DEMO_ENTRIES = DEMO_CATEGORIES.reduce((s, c) => s + c.entries, 0);

const months: [string, string, number][] = [
  ["2026-07", "Jul", 39850],
  ["2026-08", "Aug", 44120],
  ["2026-09", "Sep", 40310],
  ["2026-10", "Oct", 47980],
  ["2026-11", "Nov", DEMO_LAST_MONTH],
  ["2026-12", "Dec", DEMO_SPENT],
];
export const DEMO_MONTHLY: SeriesPoint[] = months.reduce<SeriesPoint[]>((out, [key, label, total]) => {
  const cumulative = (out.at(-1)?.cumulative ?? 0) + total;
  return [...out, { key, label, total, cumulative, count: 0 }];
}, []);

/** Where the money is now: cash in hand and each bank. */
export const DEMO_BALANCES = [
  { name: "Cash in hand", kind: "cash" as const, balance: 3420 },
  { name: "SBI", kind: "bank" as const, balance: 21870 },
  { name: "HDFC", kind: "bank" as const, balance: 16360 },
];

export const DEMO_RECENT = [
  { date: "18 Dec", name: "Big Basket order", category: "groceries", from: "HDFC", amount: 1284 },
  { date: "17 Dec", name: "Metro card recharge", category: "travel", from: "SBI", amount: 500 },
  { date: "16 Dec", name: "Dinner with family", category: "food", from: "Cash", amount: 1150 },
  { date: "15 Dec", name: "Electricity bill", category: "utilities", from: "SBI", amount: 1890 },
  { date: "14 Dec", name: "Pharmacy", category: "health", from: "Cash", amount: 650 },
  { date: "12 Dec", name: "Winter jacket", category: "shopping", from: "HDFC", amount: 2499 },
];

export const DEMO_LOANS = [
  { who: "Rahul", kind: "lent" as const, amount: 5000, due: "31 Dec" },
  { who: "Priya", kind: "borrowed" as const, amount: 2000, due: "10 Jan" },
];

/** The 30-second statement demo: rows "read" from a sample SBI-style statement. */
export const DEMO_STATEMENT_ROWS = [
  { date: "02 Dec", narration: "UPI/SWIGGY/402981", amount: 386, category: "Eating out", color: "#ee7fac" },
  { date: "03 Dec", narration: "UPI/UBER INDIA/118273", amount: 212, category: "Travel", color: "#f47230" },
  { date: "05 Dec", narration: "POS/AMAZON PAY/993100", amount: 1499, category: "Shopping", color: "#008a17" },
  { date: "08 Dec", narration: "BILLPAY/KSEB/ELEC", amount: 940, category: "Utilities", color: "#6a4ce2" },
  { date: "09 Dec", narration: "UPI/BIGBASKET/77310", amount: 1284, category: "Groceries", color: "#00b894" },
  { date: "11 Dec", narration: "NEFT/RENT/DEC", amount: 18000, category: "Rent", color: "#257de0" },
];
