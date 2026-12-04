import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Mail, Section } from "@/components/legal/legal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Shipping & Delivery Policy",
  description: "Totalio is an online service: your plan is activated instantly after payment, with nothing shipped.",
  alternates: { canonical: "/shipping" },
};

export default function ShippingPage() {
  return (
    <LegalDoc
      title="Shipping & Delivery Policy"
      intro={
        <p>
          {SITE.name} is an online software service. There are no physical products, so nothing is shipped and there are no shipping charges.
        </p>
      }
    >
      <Section title="1. Delivery">
        <ul>
          <li>
            Your paid plan is <strong>activated instantly</strong> after a successful payment. You can use it straight away at {SITE.url}, on any device, by signing in
            to your account.
          </li>
          <li>A confirmation appears in the app, and the payment is listed in Settings &rarr; Plan. Razorpay also sends a payment receipt.</li>
        </ul>
      </Section>

      <Section title="2. If access isn't activated">
        <p>
          In rare cases (for example, a network problem during payment) activation can take a few minutes. If your plan still isn&apos;t active 1 hour after a
          successful payment, email <Mail /> with your payment details and we will activate it or refund you.
        </p>
      </Section>

      <Section title="3. Related policies">
        <p>
          See our <Link href="/refunds">Refund &amp; Cancellation Policy</Link> and <Link href="/terms">Terms &amp; Conditions</Link>.
        </p>
      </Section>
    </LegalDoc>
  );
}
