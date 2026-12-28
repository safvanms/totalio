import { LEGAL_LINKS } from "@/lib/site";

/**
 * Everything on the phone "More" screen, shared by the website and the app so both list the same things.
 * Each platform maps `icon` to its own icon component and opens `to` its own way.
 */
export type MoreIcon =
  | "reports" | "budgets" | "emis" | "savings" | "creditBook" | "invoices" | "bills" | "incomeExpense" | "builder"
  | "contact" | "guide" | "feedback"
  | "share" | "pricing" | "shield" | "privacy" | "terms" | "refund" | "delivery" | "cookie" | "rules"
  | "settings" | "exitDemo" | "signOut";

export type MoreTarget =
  /** A page of the app. `app` when the app's link differs from the website's. */
  | { page: string; app?: string }
  /** A public page of the website (policies, contact): opened in the browser from the app. */
  | { site: string }
  | { action: "share" | "feedback" | "guide" | "exitDemo" | "signOut" };

export type MoreItem = {
  key: string;
  label: string;
  hint?: string;
  icon: MoreIcon;
  color: string;
  to: MoreTarget;
  destructive?: boolean;
  /** A plain icon, without the coloured tile (the policy pages). */
  plain?: boolean;
};
export type MoreGroup = { title: string; items: MoreItem[] };

/** iOS Settings-style icon tiles. */
export const TILE = {
  blue: "#0a84ff",
  indigo: "#5e5ce6",
  violet: "#7c3aed",
  purple: "#af52de",
  pink: "#ff2d55",
  red: "#ff3b30",
  orange: "#ff9500",
  amber: "#f5a524",
  green: "#30c759",
  teal: "#30b0c7",
  cyan: "#32ade6",
  gray: "#8e8e93",
} as const;

export type MoreFlags = {
  /** "Formula Builder" / "Group Builder" */
  builder: string;
  demo: boolean;
  guide: boolean;
  /** false in store app builds without payments: no pricing, refund or delivery links */
  payments?: boolean;
};

/** The tool cards at the top: one wide card, then a grid. */
/**
 * Every tool is listed for every plan: Business-only pages (Credit Book, Tax invoices, Bills, Income & Expense) show an
 * upgrade card inside. With an odd number of tiles the last one spans the whole row.
 */
export function moreTools(f: Pick<MoreFlags, "builder">): { wide: MoreItem; grid: MoreItem[] } {
  return {
    wide: { key: "reports", label: "Reports & Analytics", hint: "Charts, trends and PDF reports", icon: "reports", color: TILE.indigo, to: { page: "/reports" } },
    grid: [
      { key: "budgets", label: "Budgets", icon: "budgets", color: TILE.green, to: { page: "/budgets" } },
      { key: "emis", label: "EMIs & bills", icon: "emis", color: TILE.orange, to: { page: "/budgets#emis", app: "/budgets?section=emis" } },
      { key: "savings", label: "Savings", icon: "savings", color: TILE.teal, to: { page: "/budgets#savings", app: "/budgets?section=savings" } },
      { key: "credit-book", label: "Credit Book", icon: "creditBook", color: TILE.blue, to: { page: "/credit-book" } },
      { key: "invoices", label: "Tax invoices", icon: "invoices", color: TILE.pink, to: { page: "/invoices" } },
      { key: "bills", label: "Bills", icon: "bills", color: TILE.cyan, to: { page: "/bills" } },
      { key: "builder", label: f.builder, icon: "builder", color: TILE.purple, to: { page: "/formula-builder" } },
      { key: "income-expense", label: "Income & Expense", icon: "incomeExpense", color: TILE.green, to: { page: "/income-expense" } },
    ],
  };
}

/**
 * The grouped lists under the tools, in order. Settings is one row that opens the Settings page (with its
 * own menu), so no setting is listed in two places.
 */
export function moreGroups(f: MoreFlags): MoreGroup[] {
  const policyIcon: Record<string, MoreIcon> = {
    "/pricing": "pricing",
    "/security": "shield",
    "/terms#acceptable-use": "rules",
    "/terms": "terms",
    "/privacy": "privacy",
    "/refunds": "refund",
    "/shipping": "delivery",
    "/privacy#cookies": "cookie",
  };
  const hidden = new Set(["/contact", ...(f.payments === false ? ["/pricing", "/refunds", "/shipping"] : [])]);
  const policies: MoreItem[] = LEGAL_LINKS.filter((l) => !hidden.has(l.href)).map((l) => ({
    key: l.href,
    label: l.label,
    icon: policyIcon[l.href] ?? "terms",
    color: TILE.gray,
    to: { site: l.href },
    plain: true,
  }));

  return [
    {
      title: "Support",
      items: [
        { key: "contact", label: "Contact Us", icon: "contact", color: TILE.green, to: { site: "/contact" } },
        ...(f.guide ? [{ key: "guide", label: "User guide", icon: "guide", color: TILE.orange, to: { action: "guide" } } as MoreItem] : []),
        { key: "feedback", label: "Send feedback", icon: "feedback", color: TILE.blue, to: { action: "feedback" } },
      ],
    },
    {
      title: "Other",
      items: [{ key: "share", label: "Share Totalio", icon: "share", color: TILE.violet, to: { action: "share" } }, ...policies],
    },
    {
      title: "Account",
      items: [
        { key: "settings", label: "Settings", hint: "Appearance, regional, data", icon: "settings", color: TILE.gray, to: { page: "/settings" } },
        ...(f.demo ? [{ key: "exit-demo", label: "Exit demo", icon: "exitDemo", color: TILE.violet, to: { action: "exitDemo" } } as MoreItem] : []),
        { key: "sign-out", label: "Sign out", icon: "signOut", color: TILE.red, to: { action: "signOut" }, destructive: true },
      ],
    },
  ];
}

/** The plan line under the profile, or null when plans don't apply. */
export function planLine(plan: { state: string; tier?: string | null } | null | undefined, demo: boolean, payments = true): string | null {
  if (demo || plan?.state === "off") return null;
  if (!plan) return payments ? "Your plan and payments" : "Your plan";
  if (plan.state === "paid") return plan.tier === "business" ? "Totalio Business · active" : "General plan · active";
  if (plan.state === "locked") return payments ? "Renew to keep adding entries" : "Plan inactive";
  return "Free trial";
}
