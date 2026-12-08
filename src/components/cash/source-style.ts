"use client";

import { useCallback, useMemo } from "react";
import { Banknote, Building, Building2, CreditCard, Landmark, PiggyBank, Vault, type LucideIcon } from "lucide-react";
import { toOption, type SourceLike } from "@/lib/sources";
import { useMoneySources } from "./source-fields";

export type SourceStyle = {
  Icon: LucideIcon;
  /** Tile: border + soft gradient. */
  card: string;
  /** Blurred blob in the tile's corner. */
  glow: string;
  /** Icon square. */
  chip: string;
  /** Progress bar fill. */
  bar: string;
};

const CASH: SourceStyle = {
  Icon: Banknote,
  card: "border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.08] via-card to-card dark:from-emerald-500/[0.14]",
  glow: "bg-emerald-500/20",
  chip: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  bar: "bg-emerald-500",
};

/** One look per bank, handed out in the order the banks sort in, so each keeps its own. */
const BANKS: SourceStyle[] = [
  {
    Icon: Landmark,
    card: "border-sky-500/25 bg-gradient-to-br from-sky-500/[0.08] via-card to-card dark:from-sky-500/[0.14]",
    glow: "bg-sky-500/20",
    chip: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    bar: "bg-sky-500",
  },
  {
    Icon: Building2,
    card: "border-violet-500/25 bg-gradient-to-br from-violet-500/[0.08] via-card to-card dark:from-violet-500/[0.14]",
    glow: "bg-violet-500/20",
    chip: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    bar: "bg-violet-500",
  },
  {
    Icon: PiggyBank,
    card: "border-rose-500/25 bg-gradient-to-br from-rose-500/[0.08] via-card to-card dark:from-rose-500/[0.14]",
    glow: "bg-rose-500/20",
    chip: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    bar: "bg-rose-500",
  },
  {
    Icon: Vault,
    card: "border-teal-500/25 bg-gradient-to-br from-teal-500/[0.08] via-card to-card dark:from-teal-500/[0.14]",
    glow: "bg-teal-500/20",
    chip: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
    bar: "bg-teal-500",
  },
  {
    Icon: CreditCard,
    card: "border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-500/[0.08] via-card to-card dark:from-fuchsia-500/[0.14]",
    glow: "bg-fuchsia-500/20",
    chip: "bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400",
    bar: "bg-fuchsia-500",
  },
  {
    Icon: Building,
    card: "border-indigo-500/25 bg-gradient-to-br from-indigo-500/[0.08] via-card to-card dark:from-indigo-500/[0.14]",
    glow: "bg-indigo-500/20",
    chip: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
    bar: "bg-indigo-500",
  },
];

/** Cash in hand is always green; each bank gets its own colour and icon. */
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
