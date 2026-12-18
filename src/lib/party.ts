import { fromMinor, toMinor } from "./money";
import type { Party, PartyBook, PartyEntry, PartyEntryKind } from "./types";

/*
 * Credit Book (customers who owe you, suppliers you owe): pure logic shared by the website and the app.
 * A person's balance = credit given (or taken) − payments. Above 0 they still
 * owe (or you still owe them); below 0 they paid extra, which is kept as an
 * advance and used up by their next credit.
 */

export interface PartyBalance {
  /** credit − payments (negative = advance) */
  balance: number;
  credit: number;
  paid: number;
  /** Latest entry date, or null */
  lastDate: string | null;
}

type EntryLike = Pick<PartyEntry, "kind" | "amount" | "date">;

export function partyBalance(entries: EntryLike[]): PartyBalance {
  let credit = 0;
  let paid = 0;
  let lastDate: string | null = null;
  for (const e of entries) {
    if (e.kind === "CREDIT") credit += toMinor(e.amount);
    else paid += toMinor(e.amount);
    if (!lastDate || e.date > lastDate) lastDate = e.date;
  }
  return { balance: fromMinor(credit - paid), credit: fromMinor(credit), paid: fromMinor(paid), lastDate };
}

/** Everything a book owes in total (people who paid extra don't lower it), and the advances held. */
export function bookTotals(parties: { entries: EntryLike[] }[]) {
  let owed = 0;
  let advance = 0;
  let open = 0;
  for (const p of parties) {
    const b = toMinor(partyBalance(p.entries).balance);
    if (b > 0) {
      owed += b;
      open++;
    } else if (b < 0) advance -= b;
  }
  return { owed: fromMinor(owed), advance: fromMinor(advance), open };
}

/** Plain words for each book and kind of entry, used by both apps. */
export const BOOK_WORDS: Record<PartyBook, { title: string; role: string; who: string; owed: string; settled: string; advance: string; kinds: Record<PartyEntryKind, { label: string; short: string; hint: string }> }> = {
  IN: {
    title: "To collect",
    role: "customer",
    who: "Customers who owe you",
    owed: "to collect",
    settled: "All settled",
    advance: "paid in advance",
    kinds: {
      CREDIT: { label: "Gave on credit", short: "Credit", hint: "They took goods or money and will pay later" },
      PAYMENT: { label: "Got payment", short: "Received", hint: "They paid you back" },
    },
  },
  OUT: {
    title: "To pay",
    role: "supplier",
    who: "Suppliers you owe",
    owed: "to pay",
    settled: "All settled",
    advance: "you paid in advance",
    kinds: {
      CREDIT: { label: "Took on credit", short: "Credit", hint: "You took goods and will pay later" },
      PAYMENT: { label: "Paid them", short: "Paid", hint: "You paid them" },
    },
  },
};

/** Sorted for the list: who owes most first, then advances, then settled (newest activity first). */
export function sortParties<T extends { entries: EntryLike[]; name: string }>(parties: T[]): T[] {
  return [...parties]
    .map((p) => ({ p, b: partyBalance(p.entries) }))
    .sort((x, y) => {
      const rank = (b: number) => (b > 0 ? 0 : b < 0 ? 1 : 2);
      return rank(x.b.balance) - rank(y.b.balance) || y.b.balance - x.b.balance || (y.b.lastDate ?? "").localeCompare(x.b.lastDate ?? "") || x.p.name.localeCompare(y.p.name);
    })
    .map(({ p }) => p);
}

/** WhatsApp/SMS reminder text. */
export function reminderText(p: Pick<Party, "name" | "book">, balance: number, money: (n: number) => string, shop?: string): string {
  if (p.book === "IN") return `Hello ${p.name}, a balance of ${money(balance)} is pending${shop ? ` at ${shop}` : ""}. Please pay when you can. Thank you.`;
  return `Hello ${p.name}, I will pay the balance of ${money(balance)} soon. Thank you.`;
}

/** Phone number as digits for tel:/wa.me links (Indian 10-digit numbers get +91). */
export function phoneDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const d = phone.replace(/[^\d+]/g, "");
  if (!d) return null;
  if (d.startsWith("+")) return d.slice(1);
  if (d.length === 10) return `91${d}`;
  return d;
}
