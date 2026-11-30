import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Mail, Section } from "@/components/legal/legal";
import { price } from "@/lib/server/billing";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Refund & Cancellation Policy" };

export default function RefundsPage() {
  const p = price();
  return (
    <LegalDoc
      title="Refund & Cancellation Policy"
      intro={
        <p>
          We want you to be happy with {SITE.name}. This policy explains how cancellation and refunds work for the yearly plan ({p.label} per year), paid through
          Razorpay.
        </p>
      }
    >
      <Section title="1. Cancellation">
        <ul>
          <li>
            The yearly plan is a one-time payment and <strong>does not renew automatically</strong>, so there is nothing to cancel to stop future charges. You will never
            be charged again unless you choose to renew.
          </li>
          <li>You can stop using {SITE.name} or delete your account from Settings at any time.</li>
          <li>Deleting your account does not by itself trigger a refund; to get a refund, request it as described below.</li>
        </ul>
      </Section>

      <Section title={`2. Refunds within ${SITE.refundDays} days`}>
        <p>
          If you are not satisfied, you can request a <strong>full refund within {SITE.refundDays} days</strong> of your payment, for any reason. After a refund, your paid
          plan ends.
        </p>
      </Section>

      <Section title={`3. After ${SITE.refundDays} days`}>
        <p>
          Payments are not refundable after {SITE.refundDays} days, including for the unused part of a plan, except in the cases below or where required by law.
        </p>
      </Section>

      <Section title="4. Always refunded">
        <ul>
          <li>you were charged twice for the same plan (duplicate payment);</li>
          <li>money was deducted but the payment failed or your plan was not activated;</li>
          <li>you were charged because of an error on our side.</li>
        </ul>
        <p>
          Failed payments where money left your account are usually returned automatically by your bank or Razorpay within {SITE.refundProcessing}. If not, contact us.
        </p>
      </Section>

      <Section title="5. How to request a refund">
        <p>
          Email <Mail /> from the email address of your {SITE.name} account, with the subject &ldquo;Refund request&rdquo;. Include the payment date and, if you have it,
          the Razorpay payment ID (shown in Settings &rarr; Plan and on the Razorpay receipt).
        </p>
        <p>We reply within {SITE.responseTime}.</p>
      </Section>

      <Section title="6. Refund processing">
        <p>
          Approved refunds are made through Razorpay to the <strong>original payment method</strong> (UPI, card, net banking or wallet) and usually reach you within{" "}
          {SITE.refundProcessing}, depending on your bank. We don&apos;t refund in cash or to a different account.
        </p>
      </Section>

      <Section title="7. Questions">
        <p>
          See our <Link href="/terms">Terms &amp; Conditions</Link> or <Link href="/contact">contact us</Link>.
        </p>
      </Section>
    </LegalDoc>
  );
}
