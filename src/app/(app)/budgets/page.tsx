import type { Metadata } from "next";
import { BudgetView } from "@/components/budgets/budget-view";

export const metadata: Metadata = { title: "Budgets" };

export default function BudgetsPage() {
  return <BudgetView />;
}
