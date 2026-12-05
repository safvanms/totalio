import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

// The text is in src/content/legal.ts; every policy page shares one template.
export const metadata = legalMetadata("refunds");

export default function RefundsPage() {
  return <LegalPage slug="refunds" />;
}
