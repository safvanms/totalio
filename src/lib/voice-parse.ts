/**
 * Turns what someone said ("Spent 220 on dosa from cash, petrol 500 yesterday")
 * into expense rows. Runs on the device: only the browser's speech service hears
 * the audio, and this only sees the text it returns.
 */
import { fromDateKey, toDateKey } from "@/lib/dates";

export interface SpokenEntry {
  particular: string;
  amount: number | null;
  /** "yyyy-MM-dd" */
  date: string;
}

export interface SpokenSource {
  sourceType: "CASH" | "BANK";
  bankName: string | null;
}

export interface SpokenResult {
  entries: SpokenEntry[];
  /** The first account named ("from cash", "by SBI"); null when none was said. */
  source: SpokenSource | null;
  /** True when different accounts were named for different entries. */
  mixedSources: boolean;
  /** The user's category whose name was said, if any (the first one). */
  category: string | null;
  /** Different categories were said for different expenses. */
  mixedCategories: boolean;
}

export interface SpokenContext {
  /** Today, "yyyy-MM-dd". */
  today: string;
  /** Bank names the user has (as written in their accounts). */
  banks: string[];
  /** The user's category names. */
  categories: string[];
}

// ---------- numbers ----------

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALE: Record<string, number> = {
  hundred: 100, thousand: 1000, k: 1000, lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, crore: 10000000, crores: 10000000, million: 1000000,
};
const isNumToken = (t: string) => /^\d+(?:\.\d+)?$/.test(t);
const isNumberWord = (t: string) => t in SMALL || t in SCALE || isNumToken(t);

/** "two hundred and twenty" → "220", "2 thousand" → "2000", "1.5 lakh" → "150000". */
const HOMOPHONES: Record<string, string> = { for: "four", to: "two", too: "two" };

function wordsToDigits(input: string[]): string[] {
  let tokens = input;
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    // Misheard numbers before a scale: "for hundred" (four), "to thousand" (two).
    const heard = HOMOPHONES[tokens[i]];
    if (heard && tokens[i + 1] in SCALE && tokens[i + 1] !== "k") tokens = [...tokens.slice(0, i), heard, ...tokens.slice(i + 1)];
    const t = tokens[i];
    const startsNumber = t in SMALL || isNumToken(t) || (t === "a" && tokens[i + 1] in SCALE && tokens[i + 1] !== "k");
    if (!startsNumber) {
      out.push(t);
      i++;
      continue;
    }
    let total = 0;
    let current = 0;
    let used = 0;
    let lastWasDigits = false;
    let j = i;
    for (; j < tokens.length; j++) {
      const w = tokens[j];
      if (w === "a" && j === i) {
        current = 1;
        used++;
        continue;
      }
      if (isNumToken(w)) {
        // Two digit numbers in a row are two amounts ("dosa 220 40"), not one.
        if (used && !lastWasDigits && current % 100 === 0 && Number(w) < 100) current += Number(w);
        else if (used) break;
        else current = Number(w);
        lastWasDigits = true;
      } else if (w in SMALL) {
        const v = SMALL[w];
        if (used && lastWasDigits) break;
        // "twenty five" adds up; "five five" doesn't.
        if (used && current % 10 !== 0 && v < 10) break;
        // "two twenty" → 220, "one fifty" → 150 (the way prices are often said).
        if (used === 1 && !total && current >= 1 && current <= 9 && v >= 10) current = current * 100 + v;
        else if (used && current % 100 !== 0 && v >= 10) break;
        else current += v;
        lastWasDigits = false;
      } else if (w in SCALE && used) {
        const s = SCALE[w];
        if (s === 100) current = (current || 1) * 100;
        else {
          total += (current || 1) * s;
          current = 0;
        }
        lastWasDigits = false;
      } else if (w === "and" && used && isNumberWord(tokens[j + 1] ?? "") && !isNumToken(tokens[j + 1] ?? "") && (total || current >= 100)) {
        continue; // "one hundred and twenty"
      } else if (w === "point" && used && tokens[j + 1] in SMALL) {
        current += SMALL[tokens[j + 1]] / 10;
        j++;
      } else break;
      used++;
    }
    out.push(String(Math.round((total + current) * 100) / 100));
    i = j;
  }
  return out;
}

// ---------- dates ----------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_RE = "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)";

function shift(today: string, days: number): string {
  const d = fromDateKey(today);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

/** A day and month, in the past year (a date after today means last year). */
function dayMonth(today: string, day: number, month: number): string | null {
  const t = fromDateKey(today);
  let d = new Date(t.getFullYear(), month, day);
  if (d.getMonth() !== month) return null;
  if (d > t) d = new Date(t.getFullYear() - 1, month, day);
  return toDateKey(d);
}

/** Finds a spoken date in the text; returns it and the text without it. */
function takeDate(text: string, today: string): { date: string | null; rest: string } {
  const rules: [RegExp, (m: RegExpMatchArray) => string | null][] = [
    [/\bday before yesterday\b/, () => shift(today, -2)],
    [/\byesterday\b/, () => shift(today, -1)],
    [/\btoday\b/, () => today],
    [
      /\b(?:on\s+|last\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/,
      (m) => {
        const want = WEEKDAYS.indexOf(m[1]);
        const now = fromDateKey(today).getDay();
        let back = (now - want + 7) % 7;
        if (back === 0 && /last/.test(m[0])) back = 7;
        return shift(today, -back);
      },
    ],
    [
      new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`),
      (m) => dayMonth(today, Number(m[1]), MONTHS.indexOf(m[2].slice(0, 3))),
    ],
    [
      new RegExp(`\\b(?:on\\s+)?${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`),
      (m) => dayMonth(today, Number(m[2]), MONTHS.indexOf(m[1].slice(0, 3))),
    ],
    [
      /\b(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/,
      (m) => {
        const t = fromDateKey(today);
        const day = Number(m[1]);
        const thisMonth = dayMonth(today, day, t.getMonth());
        return thisMonth && thisMonth <= today ? thisMonth : dayMonth(today, day, (t.getMonth() + 11) % 12);
      },
    ],
  ];
  for (const [re, fn] of rules) {
    const m = text.match(re);
    if (m) {
      const date = fn(m);
      if (date) return { date, rest: text.replace(m[0], " ") };
    }
  }
  return { date: null, rest: text };
}

// ---------- accounts and categories ----------

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "SBI" also matches "s b i" and "s.b.i." (how speech often spells short names). */
function namePattern(name: string): string {
  const clean = name.trim().toLowerCase();
  if (/^[a-z]{2,5}$/.test(clean)) return `(?:${clean}|${clean.split("").join("[\\s.]*")}\\.?)`;
  return escape(clean).replace(/\s+/g, "\\s+");
}
const LINK = "(?:(?:paid\\s+)?(?:from|by|via|using|with|through|on|in)\\s+)?(?:my\\s+|the\\s+)?";
const ACCOUNT_TAIL = "(?:\\s+(?:bank|account|a\\/c|card|debit card|credit card|upi))?";

const SMALL_WORDS = new Set(["of", "and", "the"]);

/**
 * The ways one account may be said: its full name, without a trailing "Bank"/"Ltd"
 * ("HDFC Bank" → "hdfc"), up to "bank" ("State Bank of India" → "state bank") and its
 * initials ("State Bank of India" → "sbi").
 */
export function bankVariants(name: string): string[] {
  const full = name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!full) return [];
  const out = new Set([full]);
  const bare = full.replace(/(?:\s+(?:bank|account|a c|ltd|limited|co|card))+$/, "").trim();
  if (bare) out.add(bare);
  const words = full.split(" ");
  const bankAt = words.indexOf("bank");
  if (bankAt > 0 && bankAt < words.length - 1) out.add(words.slice(0, bankAt + 1).join(" "));
  const initials = words.filter((w) => !SMALL_WORDS.has(w)).map((w) => w[0]).join("");
  if (words.length >= 3 && initials.length >= 2 && initials.length <= 5) out.add(initials);
  // A bare generic word ("bank") would match anything.
  return [...out].filter((v) => !/^(?:bank|account|card)$/.test(v));
}

function takeSource(text: string, banks: string[]): { source: SpokenSource | null; rest: string } {
  // Longest spoken forms first, so "Federal Bank" wins over "Federal".
  // An account's exact name beats another account's short form ("SBI" vs "State Bank of India" → sbi).
  const forms = banks
    .flatMap((bank) => bankVariants(bank).map((v, k) => ({ bank, v, exact: k === 0 })))
    .sort((a, b) => b.v.length - a.v.length || Number(b.exact) - Number(a.exact));
  for (const { bank, v } of forms) {
    const re = new RegExp(`\\b${LINK}${namePattern(v)}${ACCOUNT_TAIL}\\b`);
    const m = text.match(re);
    if (m) return { source: { sourceType: "BANK", bankName: bank }, rest: text.replace(m[0], " ") };
  }
  const cash = text.match(new RegExp(`\\b${LINK}cash(?:\\s+in\\s+hand)?\\b`));
  if (cash) return { source: { sourceType: "CASH", bankName: null }, rest: text.replace(cash[0], " ") };
  return { source: null, rest: text };
}

/** A category name as it may be said: any case, "and" for "&", a word singular or plural ("vehicle expense"). */
function categoryPattern(name: string): string | null {
  const words = name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return words
    .map((w, i) => {
      if (w === "and") return "(?:\\s+and)?";
      const stem = w.length > 3 ? w.replace(/(?:es|s)$/, "") : w;
      return `${i ? "\\s+" : ""}${escape(stem)}${stem === w ? "(?:e?s)?" : "(?:es|s|e)?"}`;
    })
    .join("");
}

interface CategoryPattern {
  name: string;
  re: string;
}

/** Categories with their spoken pattern, longest names first ("Food & drinks" before "Food"). */
function categoryPatterns(categories: string[]): CategoryPattern[] {
  return categories
    .map((name) => ({ name, re: categoryPattern(name) }))
    .filter((c): c is CategoryPattern => !!c.re)
    .sort((a, b) => b.name.length - a.name.length);
}

const CAT_WORD = "(?:category|categories|ledger|head|section)";
const MARK = /@c(\d+)/g;

/**
 * Where to file it, said with a linking word: "to the Fuel", "under vehicle expenses",
 * "in the Travel ledger", "Food category". Each becomes a marker ("@c0") so it stays out
 * of the expense name and survives splitting at "and" ("to phone and internet").
 */
function markCategories(text: string, cats: CategoryPattern[]): string {
  // Full names first (they also catch "to the Fuel"), then the first word of a longer name
  // when only one category starts with it: "vehicle ledger" or "under vehicle" for "Vehicle Expenses".
  text = markFull(text, cats);
  const firsts = cats.map((c) => c.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  cats.forEach((_, i) => {
    const w = firsts[i];
    if (w.length < 2 || w[0].length < 3 || firsts.some((o, k) => k !== i && o[0] === w[0])) return;
    const stem = categoryPattern(w[0]);
    const withWord = new RegExp(`\\b(?:(?:to|into|in|under|as)\\s+)?(?:the\\s+|my\\s+)?${stem}\\s+${CAT_WORD}\\b`, "g");
    const under = new RegExp(`\\b(?:under|into)\\s+(?:the\\s+|my\\s+)?${stem}\\b`, "g");
    text = text.replace(withWord, ` @c${i} `).replace(under, ` @c${i} `);
  });
  return text;
}

function markFull(text: string, cats: CategoryPattern[]): string {
  cats.forEach((c, i) => {
    const linked = new RegExp(
      `\\b(?:(?:put|add|save|saved|file|record)\\s+(?:it\\s+)?)?(?:to|into|in|under|as)\\s+(?:the\\s+|my\\s+)?(?:${CAT_WORD}\\s+)?${c.re}(?:\\s+${CAT_WORD})?\\b`,
      "g",
    );
    const labelled = new RegExp(`\\b(?:the\\s+|my\\s+)?${c.re}\\s+${CAT_WORD}\\b`, "g");
    text = text.replace(linked, ` @c${i} `).replace(labelled, ` @c${i} `);
    // A name with "and" in it ("Food & Drinks") would be cut in two at "and": keep it whole.
    if (/&|\band\b/i.test(c.name)) text = text.replace(new RegExp(`\\b${c.re}\\b`, "g"), ` @c${i} `);
  });
  return text;
}

/** A category named plainly in the words ("food dosa 220", "groceries 640"). */
function findCategory(text: string, cats: CategoryPattern[]): string | null {
  return cats.find((c) => new RegExp(`\\b${c.re}\\b`).test(text))?.name ?? null;
}

const hasName = (text: string) => text.split(/\s+/).some((w) => w && !FILLER.has(w) && !isNumToken(w) && !/^[,;.]$/.test(w));

/**
 * A category named plainly in one expense ("petrol 200 fuel", "dosa 220 food and drinks").
 * When more than one is said, the one that leaves a name for the expense wins ("petrol" stays
 * the name, "fuel" files it); its words are then taken out of the name.
 */
function takePlainCategory(piece: string, cats: CategoryPattern[]): { category: string | null; rest: string } {
  const found = cats
    .map((c) => ({ c, m: piece.match(new RegExp(`\\b${c.re}\\b`)) }))
    .filter((x): x is { c: CategoryPattern; m: RegExpMatchArray } => !!x.m)
    // A match inside a longer one ("food" in "food and drinks") doesn't count.
    .filter((x, _, all) => !all.some((y) => y !== x && y.m[0].length > x.m[0].length && y.m.index! <= x.m.index! && y.m.index! + y.m[0].length >= x.m.index! + x.m[0].length));
  if (!found.length) return { category: null, rest: piece };
  const leaves = found.filter((x) => hasName(piece.slice(0, x.m.index) + " " + piece.slice(x.m.index! + x.m[0].length)));
  // Said after the amount, it's a label ("petrol 200 fuel"); prefer the last one that leaves a name.
  const pick = (leaves.length ? leaves : found).sort((a, b) => b.m.index! - a.m.index!)[0];
  if (!leaves.includes(pick) || found.length === 1) return { category: pick.c.name, rest: piece };
  return { category: pick.c.name, rest: piece.slice(0, pick.m.index) + " " + piece.slice(pick.m.index! + pick.m[0].length) };
}

// ---------- names ----------

const FILLER = new Set([
  "i", "i've", "ive", "we", "spent", "spend", "spending", "paid", "pay", "paying", "bought", "buy", "gave", "give", "for", "on", "at", "to",
  "a", "an", "the", "of", "worth", "total", "add", "added", "expense", "expenses", "my", "it", "was", "is", "cost", "costs", "costing",
  "and", "then", "also", "plus", "with", "just", "around", "about", "some", "rupees", "rupee", "rs", "inr", "bucks", "dollars", "dollar",
  "usd", "eur", "euros", "euro", "pounds", "pound", "aed", "dirhams", "dirham", "only", "amount", "please", "today",
]);
const CURRENCY_WORDS = /\b(?:rupees?|rs|inr|bucks|dollars?|usd|euros?|eur|pounds?|gbp|aed|dirhams?|sgd|only)\b/g;

function cleanName(words: string[], category: string | null): string {
  let w = words.filter(Boolean);
  while (w.length && FILLER.has(w[0])) w.shift();
  while (w.length && FILLER.has(w[w.length - 1])) w.pop();
  // Drop the category's own name when there's something more specific ("food dosa" → "dosa").
  if (category && w.length > 1) {
    const cat = category.toLowerCase().split(/\s+/);
    const at = w.findIndex((_, i) => cat.every((c, k) => w[i + k] === c));
    // Only a label at either end ("food dosa", "dosa food"), not part of a phrase ("groceries at the shop").
    const next = at === 0 ? w[cat.length] : at + cat.length === w.length ? w[at - 1] : undefined;
    if (at >= 0 && next !== undefined && !FILLER.has(next)) {
      const left = [...w.slice(0, at), ...w.slice(at + cat.length)];
      if (left.some((x) => !FILLER.has(x))) w = left;
      while (w.length && FILLER.has(w[0])) w.shift();
      while (w.length && FILLER.has(w[w.length - 1])) w.pop();
    }
  }
  const s = w.join(" ").replace(/\s+/g, " ").trim();
  return s ? (s[0].toUpperCase() + s.slice(1)).slice(0, 120) : "";
}

/** One piece of speech with possibly several amounts: "dosa 220 coffee 40" or "220 for dosa 40 for coffee". */
function splitByAmounts(tokens: string[], category: string | null): { particular: string; amount: number | null }[] {
  let nums = tokens.map((t, i) => (isNumToken(t) ? i : -1)).filter((i) => i >= 0);
  // A small number before a word is a quantity ("2 coffees 40"), not an amount, when another amount follows.
  if (nums.length > 1)
    nums = nums.filter((n, k) => !(k < nums.length - 1 && Number(tokens[n]) <= 10 && Number.isInteger(Number(tokens[n])) && tokens[n + 1] && !isNumToken(tokens[n + 1])));
  if (nums.length <= 1) {
    const amount = nums.length ? Number(tokens[nums[0]]) : null;
    return [{ particular: cleanName(tokens.filter((_, i) => i !== nums[0]), category), amount }];
  }
  // Does the name come after the amount ("220 for dosa") or before it ("dosa 220")?
  const firstWord = tokens.findIndex((t) => !FILLER.has(t));
  const nameAfter = firstWord === nums[0];
  const out: { particular: string; amount: number | null }[] = [];
  nums.forEach((n, k) => {
    const from = nameAfter ? n + 1 : k === 0 ? 0 : nums[k - 1] + 1;
    const to = nameAfter ? (nums[k + 1] ?? tokens.length) : n;
    out.push({ particular: cleanName(tokens.slice(from, to), category), amount: Number(tokens[n]) });
  });
  // Words after the last amount ("dosa 220 coffee 40 at cafe") belong to the last entry.
  if (!nameAfter) {
    const tail = cleanName(tokens.slice(nums[nums.length - 1] + 1), category);
    if (tail) out[out.length - 1].particular = cleanName([...out[out.length - 1].particular.toLowerCase().split(" "), ...tail.toLowerCase().split(" ")], category);
  }
  return out;
}

// ---------- the whole sentence ----------

export function parseSpoken(said: string, ctx: SpokenContext): SpokenResult {
  let text = ` ${said.toLowerCase()} `
    .replace(/[₹$€£]/g, " rupees ")
    // "two twenty" often comes out as a time, "2:20": it means 220.
    .replace(/\b(\d{1,2}):(\d{2})\b(?!\s*(?:am|pm|a\.m|p\.m|o'?clock)\b)/g, "$1$2")
    .replace(/([a-z])-(?=[a-z])/g, "$1 ")
    .replace(/(\d),(?=\d{2,3}\b)/g, "$1")
    .replace(/(\d),(?=\d{2,3}\b)/g, "$1")
    .replace(/(\d)(?:\.(\d+))?\s*k\b/g, (_, a: string, b?: string) => String(Math.round(Number(`${a}.${b ?? 0}`) * 1000)))
    .replace(/(\d)(?!(?:st|nd|rd|th)\b)([a-z])/g, "$1 $2")
    .replace(/\brs\.?(?=\s|\d|$)/g, " rupees ")
    .replace(/&/g, " and ")
    .replace(/[“”"!?]/g, " ")
    .replace(/([,;])/g, " $1 ")
    .replace(/\.(?!\d)/g, " . ");
  text = text.replace(CURRENCY_WORDS, " ");
  text = wordsToDigits(text.split(/\s+/).filter(Boolean)).join(" ");

  const cats = categoryPatterns(ctx.categories);
  text = markCategories(text, cats);

  // Pieces split at commas, full stops and joining words. A piece with no amount
  // ("bread" in "bread and butter 50") joins the next one.
  const parts = text.split(/(\s*(?:,|;|\.(?!\d)|\band then\b|\bthen\b|\band\b|\balso\b|\bplus\b|\bafter that\b)\s*)/);
  const pieces: string[] = [];
  let buffer = "";
  for (let i = 0; i < parts.length; i += 2) {
    buffer += parts[i];
    if (/\d/.test(parts[i].replace(/\b\d{1,2}(?:st|nd|rd|th)\b/g, ""))) {
      pieces.push(buffer);
      buffer = "";
    } else if (buffer.trim()) buffer += parts[i + 1] && /and/.test(parts[i + 1]) ? " and " : " ";
  }
  if (buffer.trim()) {
    // Trailing words with no amount: a date or account for the last piece, or an entry still to price.
    if (pieces.length) pieces[pieces.length - 1] += ` ${buffer}`;
    else pieces.push(buffer);
  }

  const entries: SpokenEntry[] = [];
  let date = ctx.today;
  let source: SpokenSource | null = null;
  let mixedSources = false;
  const named: string[] = [];
  for (const raw of pieces) {
    // "to the Fuel" said for this piece, else a category named plainly in it.
    const marked = [...raw.matchAll(MARK)].map((m) => cats[Number(m[1])].name);
    const d = takeDate(raw.replace(MARK, " "), ctx.today);
    if (d.date) date = d.date;
    // The account first, so its name isn't read as a category.
    const s = takeSource(d.rest, ctx.banks);
    if (s.source) {
      if (!source) source = s.source;
      else if (source.sourceType !== s.source.sourceType || source.bankName !== s.source.bankName) mixedSources = true;
    }
    let category: string | null = marked[0] ?? null;
    let rest = s.rest;
    if (!category) ({ category, rest } = takePlainCategory(rest, cats));
    if (category && !named.includes(category)) named.push(category);
    const tokens = rest.split(/\s+/).filter(Boolean);
    for (const e of splitByAmounts(tokens, category)) if (e.particular || e.amount != null) entries.push({ ...e, date });
  }
  // A plain name the splitting cut apart ("phone and internet").
  if (!named.length) {
    const whole = findCategory(text.replace(MARK, " "), cats);
    if (whole) named.push(whole);
  }
  return { entries, source, mixedSources, category: named[0] ?? null, mixedCategories: named.length > 1 };
}
