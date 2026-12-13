import { ExpenseFormDialog } from "~/features/expenses/expense-form-dialog";
import { QuickAddDialog } from "~/features/expenses/quick-add-dialog";
import { ExpenseDetailSheet } from "~/features/expenses/expense-detail-sheet";
import { CategoryFormDialog } from "~/features/categories/category-form-dialog";
import { CashDialog } from "~/features/cash/cash-dialog";
import { BudgetDialog } from "~/features/budgets/budget-dialog";
import { StatementImportDialog } from "~/features/data/statement-import-dialog";

/** Dialogs that can be opened from anywhere (stores/dialog-store.ts), as on the website. */
export function GlobalDialogs() {
  return (
    <>
      <ExpenseFormDialog />
      <QuickAddDialog />
      <ExpenseDetailSheet />
      <CategoryFormDialog />
      <CashDialog />
      <BudgetDialog />
      <StatementImportDialog />
    </>
  );
}
