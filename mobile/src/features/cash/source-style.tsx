import { useCallback, useMemo } from "react";
import { Banknote, Building, Building2, CreditCard, Landmark, PiggyBank, Vault, type LucideIcon } from "lucide-react-native";
import { useCash } from "~/hooks/use-data";
import { CASH_KEY, distinctSources, toOption, type SourceLike, type SourceOption } from "@/lib/sources";

/** The sources money has been added to (cash in hand, banks), cash first. */
export function useMoneySources() {
  const cash = useCash();
  const options = useMemo(() => distinctSources(cash.data ?? []), [cash.data]);
  /** Expenses default to cash in hand, or to the only source there is. */
  const fallback: SourceOption = options.find((o) => o.key === CASH_KEY) ?? options[0] ?? toOption(null);
  return { options, fallback, loading: cash.isLoading };
}

export type SourceStyle = {
  Icon: LucideIcon;
  /** Tile tint (hex) for the soft gradient and border */
  hex: string;
  /** Icon square */
  chip: string;
  /** Icon colour class */
  fg: string;
  /** Progress bar fill */
  bar: string;
};

/* Same palette as the website's source-style.ts: cash is green, each bank its own colour and icon. */
const CASH: SourceStyle = { Icon: Banknote, hex: "#10b981", chip: "bg-emerald-500/15", fg: "text-emerald-600 dark:text-emerald-400", bar: "bg-emerald-500" };

const BANKS: SourceStyle[] = [
  { Icon: Landmark, hex: "#0ea5e9", chip: "bg-sky-500/15", fg: "text-sky-600 dark:text-sky-400", bar: "bg-sky-500" },
  { Icon: Building2, hex: "#8b5cf6", chip: "bg-violet-500/15", fg: "text-violet-600 dark:text-violet-400", bar: "bg-violet-500" },
  { Icon: PiggyBank, hex: "#f43f5e", chip: "bg-rose-500/15", fg: "text-rose-600 dark:text-rose-400", bar: "bg-rose-500" },
  { Icon: Vault, hex: "#14b8a6", chip: "bg-teal-500/15", fg: "text-teal-600 dark:text-teal-400", bar: "bg-teal-500" },
  { Icon: CreditCard, hex: "#d946ef", chip: "bg-fuchsia-500/15", fg: "text-fuchsia-600 dark:text-fuchsia-400", bar: "bg-fuchsia-500" },
  { Icon: Building, hex: "#6366f1", chip: "bg-indigo-500/15", fg: "text-indigo-600 dark:text-indigo-400", bar: "bg-indigo-500" },
];

/** Cash in hand is always green; each bank gets its own colour and icon, in the order the banks sort in. */
export function useSourceStyle() {
  const { options } = useMoneySources();
  const bankKeys = useMemo(() => options.filter((o) => o.sourceType === "BANK").map((o) => o.key), [options]);
  return useCallback(
    (source: SourceLike | null | undefined): SourceStyle => {
      if (source?.sourceType !== "BANK") return CASH;
      const i = bankKeys.indexOf(toOption(source).key);
      return BANKS[(i < 0 ? 0 : i) % BANKS.length];
    },
    [bankKeys],
  );
}
