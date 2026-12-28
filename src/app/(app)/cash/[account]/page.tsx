import type { Metadata } from "next";
import { AccountView } from "@/components/cash/account-view";

export const metadata: Metadata = { title: "Account" };

/** One account (cash in hand or a bank): its card and this period's transactions. */
export default async function AccountPage({ params }: { params: Promise<{ account: string }> }) {
  return <AccountView slug={(await params).account} />;
}
