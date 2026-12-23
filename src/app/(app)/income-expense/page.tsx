import type { Metadata } from "next";
import { IncomeExpenseView } from "@/components/business/income-expense-view";

export const metadata: Metadata = { title: "Income & Expense" };

export default function IncomeExpensePage() {
  return <IncomeExpenseView />;
}
