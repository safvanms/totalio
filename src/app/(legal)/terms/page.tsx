import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Mail, Section } from "@/components/legal/legal";
import { price } from "@/lib/server/billing";
import { FREE_DAYS, FREE_ENTRIES } from "@/lib/billing";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Terms & Conditions" };

export default function TermsPage() {
  const p = price();
  const hasFree = FREE_DAYS > 0 || FREE_ENTRIES > 0;
  return (
    <LegalDoc
      title="Terms & Conditions"
      intro={
        <p>
          These terms apply to your use of {SITE.name} ({SITE.url}), a personal expense tracking web application operated by {SITE.owner}, {SITE.country} (&ldquo;we&rdquo;,
          &ldquo;us&rdquo;). By creating an account or using {SITE.name}, you agree to these terms. If you don&apos;t agree, please don&apos;t use the service.
        </p>
      }
    >
      <Section title="1. The service">
        <p>
          {SITE.name} lets you record expenses and income, organise them into categories, build calculated categories with formulas, and view dashboards and reports.
          It is a record-keeping tool only; it does not give financial, tax or investment advice, and it does not move money on your behalf.
        </p>
      </Section>

      <Section title="2. Your account">
        <ul>
          <li>You must give a valid email address and keep your password (or Google sign-in) secure. You are responsible for activity in your account.</li>
          <li>You must be at least 18 years old, or use {SITE.name} with the permission of a parent or guardian.</li>
          <li>One account is for one person. Don&apos;t share it or create accounts for others without their consent.</li>
        </ul>
      </Section>

      <Section title="3. Plans and payment">
        <ul>
          {hasFree && (
            <li>
              <strong>Free plan:</strong> available for your first {FREE_DAYS} days and {FREE_ENTRIES} expense entries. When both are reached, the free plan ends and a paid
              plan is needed to keep using the app.
            </li>
          )}
          <li>
            <strong>Yearly plan:</strong> {p.label} for 1 year of full access, starting on the date of payment. The price is in Indian Rupees and includes all charges.
            Current pricing is always shown on the <Link href="/pricing">pricing page</Link> and before you pay.
          </li>
          <li>Payments are processed by Razorpay Software Pvt. Ltd. We never see or store your card, UPI or bank details.</li>
          <li>
            Plans do not renew automatically. When a plan ends, the app is locked until you renew; your data is kept (see section 6) and you can still download it.
          </li>
          <li>We may change prices in future. A change never affects a plan you have already paid for.</li>
        </ul>
      </Section>

      <Section title="4. Refunds and cancellation">
        <p>
          Refunds and cancellation are covered by our <Link href="/refunds">Refund &amp; Cancellation Policy</Link>, which forms part of these terms.
        </p>
      </Section>

      <Section title="5. Delivery of the service">
        <p>
          {SITE.name} is an online service; nothing is shipped. Access is activated instantly after a successful payment and is available on the website. See our{" "}
          <Link href="/shipping">Delivery Policy</Link>.
        </p>
      </Section>

      <Section title="6. Your data">
        <ul>
          <li>
            Your data belongs to you. We use it only to provide the service, as described in our <Link href="/privacy">Privacy Policy</Link>.
          </li>
          <li>
            {SITE.name} keeps the current month and the 12 months before it (13 months). Older entries are deleted automatically. Export your data regularly if you
            need a longer record.
          </li>
          <li>You can export your data at any time, and delete your account (and all its data) from Settings.</li>
        </ul>
      </Section>

      <Section title="7. Acceptable use">
        <p>You agree not to:</p>
        <ul>
          <li>break the law, or use {SITE.name} to record or support unlawful activity;</li>
          <li>try to access other people&apos;s accounts or data, or get around security, payment or usage limits;</li>
          <li>overload, scrape, reverse engineer or disrupt the service, or use automated means to create accounts.</li>
        </ul>
        <p>We may suspend or close accounts that break these rules, after telling you where reasonably possible.</p>
      </Section>

      <Section title="8. Availability and liability">
        <p>
          We work to keep {SITE.name} available and your data safe, but the service is provided &ldquo;as is&rdquo; and may occasionally be unavailable for maintenance
          or reasons outside our control. We are not responsible for losses caused by interruptions, by incorrect entries, or by decisions you make based on the app. To
          the extent permitted by law, our total liability to you for any claim related to {SITE.name} is limited to the amount you paid us in the 12 months before the
          claim.
        </p>
      </Section>

      <Section title="9. Changes to these terms">
        <p>
          We may update these terms. The date at the top shows the latest version. If a change is significant, we will tell you in the app or by email before it takes
          effect. Continuing to use {SITE.name} after that means you accept the updated terms.
        </p>
      </Section>

      <Section title="10. Governing law">
        <p>These terms are governed by the laws of India. Any dispute will be subject to the jurisdiction of the courts of India.</p>
      </Section>

      <Section title="11. Contact">
        <p>
          Questions about these terms: <Mail />. More ways to reach us are on the <Link href="/contact">contact page</Link>.
        </p>
      </Section>
    </LegalDoc>
  );
}
