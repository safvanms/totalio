import type { Metadata } from "next";
import { BillsView } from "@/components/invoices/invoices-view";

export const metadata: Metadata = { title: "Bills" };

export default function BillsPage() {
  return <BillsView />;
}
