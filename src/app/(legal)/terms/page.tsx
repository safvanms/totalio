import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

// The text is in src/content/legal.ts; every policy page shares one template.
export const metadata = legalMetadata("terms");

export default function TermsPage() {
  return <LegalPage slug="terms" />;
}
