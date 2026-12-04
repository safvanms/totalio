import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Mail, Section } from "@/components/legal/legal";
import { plans as getPlans } from "@/lib/server/billing";
import { startingPrice } from "@/lib/plans";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy",
  description: "Totalio's refund and cancellation policy for plan payments: one-time payments with no auto-renewal.",
  alternates: { canonical: "/refunds" },
};

export default function RefundsPage() {
  const offers = getPlans();
  return (
    <LegalDoc
      title="Refund & Cancellation Policy"
      intro={
        <p>
          We want you to be happy with {SITE.name}. This policy explains how cancellation and refunds work for our paid plans (currently {startingPrice(offers)}), paid through
          Razorpay. By paying, you confirm that you have read and agree to it.
        </p>
      }
    >
      <Section title="1. Cancellation">
        <ul>
          <li>
            Every plan is a one-time payment and <strong>does not renew automatically</strong>, so there is nothing to cancel to stop future charges. You will never
            be charged again unless you choose to renew.
          </li>
          <li>You can stop using {SITE.name} or delete your account from Settings at any time.</li>
          <li>Deleting your account does not by itself trigger a refund; to get a refund, request it as described below.</li>
        </ul>
      </Section>

      <Section title="2. Payments are non-refundable">
        <p>
          We keep our plans at a deliberately low price so that they stay affordable for everyone. To make that possible, we kindly ask for your understanding
          that <strong>payments are final and non-refundable</strong>, including requests made within 7 days of payment and for any unused part of a plan.
        </p>
        <p>
          That&apos;s why every new account first gets a free plan with every feature included. We encourage you to use it fully and make sure {SITE.name} suits you
          before you pay. If you face any problem with the app, please write to us; we&apos;re always happy to help.
        </p>
      </Section>

      <Section title="3. Validity of the plan">
        <p>
          Each payment lets you use {SITE.name} for <strong>the period of the plan you chose, from the date of payment</strong> (the yearly plan: one year,{" "}
          {SITE.planDays} days). You can use it for the full period; renewing early adds the new period after the current one ends. Unused time can&apos;t be paused, transferred or exchanged for money.
        </p>
      </Section>

      <Section title="4. When we always refund">
        <ul>
          <li>you were charged twice for the same plan (duplicate payment);</li>
          <li>money was deducted but the payment failed or your plan was not activated;</li>
          <li>you were charged because of an error on our side.</li>
        </ul>
        <p>
          Failed payments where money left your account are usually returned automatically by your bank or Razorpay within {SITE.refundProcessing}. If not, contact us.
        </p>
      </Section>

      <Section title="5. Reporting a payment problem">
        <p>
          If one of the cases above applies, email <Mail /> from the email address of your {SITE.name} account, with the subject &ldquo;Payment issue&rdquo;. Include
          the payment date and, if you have it, the Razorpay payment ID (shown in Settings &rarr; Plan and on the Razorpay receipt).
        </p>
        <p>We reply within {SITE.responseTime}.</p>
      </Section>

      <Section title="6. Refund processing">
        <p>
          Refunds for the cases in section 4 are made through Razorpay to the <strong>original payment method</strong> (UPI, card, net banking or wallet) and usually reach you within{" "}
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
