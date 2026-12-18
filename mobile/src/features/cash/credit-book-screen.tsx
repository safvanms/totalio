import * as React from "react";
import { PageHeader } from "~/components/shared/common";
import { Screen } from "~/components/layout/screen";
import { useIsBusiness } from "~/hooks/use-terms";
import { MoneyBookLocked, MoneyBookSection } from "./money-book";

/** Business: the Credit Book page (customers to collect from, suppliers to pay). Others see it locked. */
export function CreditBookScreen() {
  const business = useIsBusiness();
  return (
    <Screen tabs={false}>
      <PageHeader title="Credit Book" description="Who owes you, and who you owe. Keep each customer's and supplier's credit and payments in one place." />
      {business ? <MoneyBookSection /> : <MoneyBookLocked />}
    </Screen>
  );
}
