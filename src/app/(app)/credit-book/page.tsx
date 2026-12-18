import type { Metadata } from "next";
import { CreditBookView } from "@/components/cash/credit-book-view";

export const metadata: Metadata = { title: "Credit Book" };

export default function CreditBookPage() {
  return <CreditBookView />;
}
