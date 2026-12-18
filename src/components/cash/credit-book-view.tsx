"use client";

import { PageHeader } from "@/components/shared/common";
import { useIsBusiness } from "@/hooks/use-terms";
import { MoneyBookLocked, MoneyBookSection } from "./money-book";

/** Business: the Credit Book page (customers to collect from, suppliers to pay). Others see it locked, with the upgrade and no add button. */
export function CreditBookView() {
  const business = useIsBusiness();
  return (
    <>
      <PageHeader title="Credit Book" description="Who owes you, and who you owe. Keep each customer's and supplier's credit and payments in one place." />
      {business ? <MoneyBookSection /> : <MoneyBookLocked />}
    </>
  );
}
