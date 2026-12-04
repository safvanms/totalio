"use client";

import { usePlan } from "@/components/billing/billing";

/**
 * Wording that depends on the plan. Totalio Business uses accounting terms:
 *   Category → Ledger (e.g. Rent, Electricity, Staff A salary)
 *   Calculated category → Group (e.g. Staff salaries = Staff A + Staff B)
 * Everyone else keeps Category / Calculated category.
 */
export interface Terms {
  business: boolean;
  /** "Totalio" or "Totalio Business" */
  appName: string;
  category: string;
  categories: string;
  Category: string;
  Categories: string;
  calculated: string;
  calculatedPlural: string;
  Calculated: string;
  CalculatedPlural: string;
  /** Nav / page title of the formula builder */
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

/** True when the signed-in account's current plan is Totalio Business. */
export function useIsBusiness(): boolean {
  return usePlan()?.tier === "business";
}

export function useTerms(): Terms {
  return termsFor(useIsBusiness());
}
