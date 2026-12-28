import { normalizeSource, sourceKey, type SourceLike } from "./sources";

/*
 * Account cards: each bank shown as a debit-card style card in its own colours.
 * A bank the person types is matched by name ("hdfc", "HDFC Bank", "hdfc bank ltd"
 * are all HDFC); anything unknown gets one of a few neutral designs, picked from
 * its name so it always looks the same. Cash in hand has its own green card.
 *
 * Only colours and a simple pattern: no bank logos (those are the banks' trademarks).
 * Shared by the website and the app.
 */

export type CardPattern = "waves" | "rings" | "diagonal" | "grid" | "arcs";

export interface BankCardLook {
  /** Shown on the card, e.g. "HDFC BANK" */
  name: string;
  /** Two or three letters in the badge, e.g. "HD" */
  mark: string;
  /** Background gradient, top-left to bottom-right */
  colors: [string, string, string];
  /** Badge and bar colour */
  accent: string;
  pattern: CardPattern;
}

type Template = Omit<BankCardLook, "name"> & { name: string; match: RegExp };

const T = (name: string, mark: string, match: RegExp, colors: [string, string, string], accent: string, pattern: CardPattern): Template => ({ name, mark, match, colors, accent, pattern });

/** Indian banks people use most, by how their names are usually written. */
const TEMPLATES: Template[] = [
  T("SBI", "SBI", /^(sbi|state bank( of india)?)\b/, ["#0b3a82", "#1565c0", "#29a3e0"], "#7dd3fc", "rings"),
  T("HDFC BANK", "HD", /^hdfc\b/, ["#0a2a6b", "#123f9c", "#1d5fd1"], "#ef4444", "diagonal"),
  T("ICICI BANK", "IC", /^icici\b/, ["#5c1309", "#9b2711", "#f0712b"], "#fdba74", "waves"),
  T("AXIS BANK", "AX", /^axis\b/, ["#4a0a28", "#7d1240", "#a8205a"], "#f9a8d4", "diagonal"),
  T("KOTAK BANK", "KM", /^kotak\b/, ["#0a2350", "#1b3f86", "#d4202c"], "#fca5a5", "arcs"),
  T("FEDERAL BANK", "FB", /^federal\b/, ["#0b2f6e", "#14489c", "#1f63c4"], "#fbbf24", "waves"),
  T("CANARA BANK", "CB", /^canara\b/, ["#08396b", "#0c5a9e", "#1683c8"], "#facc15", "rings"),
  T("UNION BANK", "UB", /^union bank\b|^ubi\b/, ["#7f0d1f", "#b3132b", "#2a3f8f"], "#fda4af", "arcs"),
  T("BANK OF BARODA", "BOB", /^(bob|bank of baroda|baroda)\b/, ["#8a2c07", "#d24e12", "#f47a3a"], "#fed7aa", "waves"),
  T("PNB", "PNB", /^(pnb|punjab national)\b/, ["#5a0d22", "#8c1736", "#b3214a"], "#fcd34d", "diagonal"),
  T("BANK OF INDIA", "BOI", /^(boi|bank of india)\b/, ["#0d2f73", "#1d4aa6", "#f07c22"], "#fdba74", "arcs"),
  T("INDIAN BANK", "IB", /^indian bank\b/, ["#0b2b66", "#163f8f", "#2156b8"], "#fde047", "rings"),
  T("CENTRAL BANK", "CBI", /^central bank\b/, ["#132e6b", "#1e4597", "#c62828"], "#fca5a5", "grid"),
  T("IOB", "IOB", /^(iob|indian overseas)\b/, ["#0c3772", "#1556a8", "#2a7bd6"], "#93c5fd", "waves"),
  T("IDFC FIRST BANK", "ID", /^idfc\b/, ["#5e0f17", "#8e1a24", "#b52a35"], "#fecaca", "grid"),
  T("INDUSIND BANK", "IN", /^indus ?ind\b/, ["#3d0a0a", "#6e1414", "#9c2323"], "#fca5a5", "diagonal"),
  T("YES BANK", "YES", /^yes\b/, ["#002a66", "#0047a3", "#0a66d1"], "#f87171", "arcs"),
  T("IDBI BANK", "IDBI", /^idbi\b/, ["#004d40", "#00796b", "#f0761f"], "#fdba74", "waves"),
  T("SOUTH INDIAN", "SIB", /^(sib|south indian)\b/, ["#5c0808", "#8f1111", "#bf1d1d"], "#fde68a", "rings"),
  T("AU BANK", "AU", /^au\b/, ["#3b1366", "#5b2193", "#e0712a"], "#fdba74", "arcs"),
  T("RBL BANK", "RBL", /^rbl\b/, ["#14286b", "#1f3d99", "#2f57c6"], "#a5b4fc", "grid"),
  T("BANDHAN BANK", "BB", /^bandhan\b/, ["#6b0e1d", "#a3182d", "#1f3c88"], "#fecaca", "waves"),
  T("CSB BANK", "CSB", /^(csb|catholic syrian)\b/, ["#03305c", "#06508f", "#0b74c4"], "#7dd3fc", "rings"),
  T("KERALA BANK", "KB", /^kerala (bank|gramin)\b/, ["#0f3d23", "#1a6337", "#2a8a4f"], "#bbf7d0", "waves"),
  T("EQUITAS BANK", "EQ", /^equitas\b/, ["#5a2a05", "#9a4a0b", "#e07b1a"], "#fed7aa", "diagonal"),
  T("HSBC", "HSBC", /^hsbc\b/, ["#1f1f23", "#3a3a41", "#9b0a12"], "#f87171", "grid"),
  T("STANCHART", "SC", /^(standard chartered|stanchart|sc bank)\b/, ["#004a7c", "#0a72aa", "#1b9a4a"], "#86efac", "arcs"),
  T("CITIBANK", "CITI", /^citi/, ["#002d5a", "#004b8d", "#0a76c9"], "#93c5fd", "waves"),
  T("PAYTM BANK", "PT", /^paytm\b/, ["#002a5c", "#00438f", "#00a6e0"], "#7dd3fc", "rings"),
  T("AIRTEL BANK", "AT", /^airtel\b/, ["#6b0a0a", "#b3121b", "#e3262f"], "#fecaca", "diagonal"),
  T("IPPB", "IPPB", /^(ippb|india post)\b/, ["#6b0a12", "#a6141f", "#e0a106"], "#fde68a", "grid"),
];

/** For banks we don't have a design for: calm, distinct gradients, chosen by name. */
const FALLBACKS: Omit<BankCardLook, "name" | "mark">[] = [
  { colors: ["#1e1b4b", "#3730a3", "#6366f1"], accent: "#c7d2fe", pattern: "waves" },
  { colors: ["#082f49", "#075985", "#0ea5e9"], accent: "#bae6fd", pattern: "rings" },
  { colors: ["#134e4a", "#0f766e", "#14b8a6"], accent: "#99f6e4", pattern: "diagonal" },
  { colors: ["#4a044e", "#86198f", "#c026d3"], accent: "#f5d0fe", pattern: "arcs" },
  { colors: ["#1c1917", "#44403c", "#78716c"], accent: "#e7e5e4", pattern: "grid" },
  { colors: ["#431407", "#9a3412", "#ea580c"], accent: "#fed7aa", pattern: "waves" },
];

const CASH_LOOK: BankCardLook = { name: "CASH IN HAND", mark: "₹", colors: ["#064e3b", "#047857", "#10b981"], accent: "#a7f3d0", pattern: "rings" };

const tidy = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Up to three capitals from the name: "Fino Payments" → "FP". */
function initials(name: string) {
  const words = name.replace(/\bbank\b/gi, "").trim().split(/\s+/).filter(Boolean);
  const s = (words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? name).slice(0, 2)).toUpperCase();
  return s.slice(0, 3) || "B";
}

/** The card design for an account (cash in hand, a known bank, or any other bank). */
export function bankCardLook(source: SourceLike | null | undefined): BankCardLook {
  const n = normalizeSource(source?.sourceType, source?.bankName);
  if (n.sourceType === "CASH") return CASH_LOOK;
  const raw = n.bankName ?? "";
  const key = tidy(raw);
  const t = key ? TEMPLATES.find((x) => x.match.test(key)) : undefined;
  if (t) return { name: t.name, mark: t.mark, colors: t.colors, accent: t.accent, pattern: t.pattern };
  const f = FALLBACKS[hash(sourceKey(n)) % FALLBACKS.length];
  const name = raw ? raw.toUpperCase() : "BANK";
  return { ...f, name, mark: raw ? initials(raw) : "B" };
}

/** URL-safe id for an account page: "cash", or the bank's key ("bank:hdfc"). */
export const accountSlug = (key: string) => encodeURIComponent(key);
export const accountKeyFromSlug = (slug: string) => {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
};

/* Card art ----------------------------------------------------------------
 * The card design (both apps): a deep background in the bank's colour, layered
 * waves in the top-right with cream outlines, and fine gold lines flowing down
 * to the bottom. Drawn in a 1160 × 730 box (a debit card's shape).
 */

/** Width ÷ height of a card. */
export const CARD_RATIO = 1160 / 730;
export const CARD_CREAM = "#f6e7b4";
export const CARD_GOLD = "#d9b863";

/** Mixes a #rrggbb colour with black: f = 1 keeps it, 0 is black. */
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v * f))).toString(16).padStart(2, "0");
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

/** Background (top-left → bottom-right) and wave colours for a card. */
export function cardTheme(look: BankCardLook) {
  return {
    background: [shade(look.colors[0], 0.62), shade(look.colors[0], 0.42)] as [string, string],
    /** Back to front: each wave a little lighter */
    waves: [
      [shade(look.colors[1], 0.62), shade(look.colors[0], 0.7)],
      [shade(look.colors[1], 0.78), shade(look.colors[0], 0.85)],
      [shade(look.colors[2], 0.85), shade(look.colors[1], 0.7)],
    ] as [string, string][],
  };
}

/** The waves, back to front. */
export const CARD_WAVES = [
  "M560 -10 C 600 60, 680 90, 780 78 C 880 66, 930 120, 975 205 C 1015 280, 1080 330, 1170 352 L 1170 -10 Z",
  "M690 -10 C 720 52, 790 80, 875 70 C 960 60, 1000 115, 1035 180 C 1065 236, 1110 262, 1170 270 L 1170 -10 Z",
  "M820 -10 C 845 36, 905 52, 975 44 C 1050 36, 1095 78, 1170 124 L 1170 -10 Z",
];

/** The gold lines: from the bottom edge, pinched in the middle, up into the waves. */
export const CARD_LINES: string[] = Array.from({ length: 30 }, (_, i) => {
  const bottom = 700 + i * 15;
  const mid = 965 + i * 3.2;
  const top = 820 + i * 11;
  return `M${bottom} 740 C ${bottom} 600, ${mid} 560, ${mid} 450 C ${mid} 350, ${top} 320, ${top} 210`;
});
