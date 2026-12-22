import type { Metadata } from "next";
import { InvoicesView } from "@/components/invoices/invoices-view";

export const metadata: Metadata = { title: "Tax invoices" };

export default function InvoicesPage() {
  return <InvoicesView />;
}
