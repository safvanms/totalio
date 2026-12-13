import { usePlan } from "./use-billing";

/* The website's src/hooks/use-terms.ts: Totalio Business says Ledger / Group instead of Category / Calculated category. */
export interface Terms {
  business: boolean;
  appName: string;
  category: string;
  categories: string;
  Category: string;
  Categories: string;
  calculated: string;
  calculatedPlural: string;
  Calculated: string;
  CalculatedPlural: string;
  builder: string;
}

const GENERAL: Terms = {
  business: false,
  appName: "Totalio",
  category: "category",
  categories: "categories",
  Category: "Category",
  Categories: "Categories",
  calculated: "calculated category",
  calculatedPlural: "calculated categories",
  Calculated: "Calculated category",
  CalculatedPlural: "Calculated categories",
  builder: "Formula Builder",
};

const BUSINESS: Terms = {
  business: true,
  appName: "Totalio Business",
  category: "ledger",
  categories: "ledgers",
  Category: "Ledger",
  Categories: "Ledgers",
  calculated: "group",
  calculatedPlural: "groups",
  Calculated: "Group",
  CalculatedPlural: "Groups",
  builder: "Group Builder",
};

export const termsFor = (business: boolean): Terms => (business ? BUSINESS : GENERAL);
export const useIsBusiness = () => usePlan()?.tier === "business";
export const useTerms = (): Terms => termsFor(useIsBusiness());
