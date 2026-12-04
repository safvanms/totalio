import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Mail, Section } from "@/components/legal/legal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Totalio collects, uses, stores and protects your personal data and expense records, and the choices you have.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalDoc
      title="Privacy Policy"
      intro={
        <p>
          This policy explains what information {SITE.name} ({SITE.url}), based in {SITE.country}, collects, why, and the choices you have. We collect
          only what is needed to run the app, and we never sell your data or show ads.
        </p>
      }
    >
      <Section title="1. Information we collect">
        <ul>
          <li>
            <strong>Account details:</strong> your name and email address. Your password is stored only as a one-way encrypted hash; nobody, including us, can read it.
          </li>
          <li>
            <strong>Google sign-in:</strong> if you use it, we receive your name, email address and a Google account identifier. We don&apos;t get your Google password or
            access to anything else in your Google account.
          </li>
          <li>
            <strong>Your entries:</strong> the expenses, income (&ldquo;Add money&rdquo;), categories, formulas and settings you enter.
          </li>
          <li>
            <strong>Security and activity records:</strong> sign-in times, the device/browser and IP address used, and a log of changes in your account (for example
            &ldquo;expense added&rdquo;). These protect your account and help resolve problems.
          </li>
          <li>
            <strong>Payments:</strong> the amount, date, status and Razorpay payment reference. Card, UPI and bank details are entered on Razorpay&apos;s secure checkout and
            are never sent to or stored by us.
          </li>
        </ul>
      </Section>

      <Section title="2. How we use it">
        <ul>
          <li>to provide the app: show your dashboards, reports and totals;</li>
          <li>to sign you in, keep your account secure and prevent abuse;</li>
          <li>to process payments and manage your plan;</li>
          <li>to send essential emails, such as password reset links (no marketing emails);</li>
          <li>to answer your support requests.</li>
        </ul>
      </Section>

      <Section title="3. Who we share it with">
        <p>We share data only with the service providers needed to run {SITE.name}, and only for that purpose:</p>
        <ul>
          <li>
            <strong>Vercel</strong> (hosting) and our cloud database provider, which store and serve the app and its data;
          </li>
          <li>
            <strong>Razorpay</strong> (payments);
          </li>
          <li>
            <strong>Resend</strong> (account emails such as password resets);
          </li>
          <li>
            <strong>Google</strong>, only if you choose &ldquo;Continue with Google&rdquo;.
          </li>
        </ul>
        <p>We may also disclose information if required by law. We never sell or rent your data.</p>
      </Section>

      <Section title="4. Cookies">
        <p>
          We use only essential cookies: one to keep you signed in, and short-lived ones that secure sign-in with Google. There are no advertising or third-party tracking
          cookies.
        </p>
      </Section>

      <Section title="5. How long we keep it">
        <ul>
          <li>Expenses, money additions and activity records are kept for 13 months (the current month and the 12 before it), then deleted automatically.</li>
          <li>
            When you import a file, entries older than these 13 months are left out and never stored on our servers. You can download everything in the file,
            including those older entries, as a PDF from the import screen. That PDF is made in your browser and is not sent to us.
          </li>
          <li>Your account details are kept while your account exists.</li>
          <li>Payment records may be kept longer where the law requires (for example, for tax and accounting).</li>
        </ul>
      </Section>

      <Section title="6. Your choices and rights">
        <ul>
          <li>View and correct your data in the app at any time.</li>
          <li>Export all your data from Settings (CSV, Excel, JSON or a PDF report).</li>
          <li>Download the full contents of any file you import, including entries older than 13 months, as a PDF before importing it.</li>
          <li>Delete your account from Settings; this permanently deletes your data.</li>
          <li>
            For anything else, including questions about your data, email <Mail />.
          </li>
        </ul>
      </Section>

      <Section title="7. Security">
        <p>
          Connections are encrypted (HTTPS), passwords are hashed, sessions can be signed out from every device, and repeated wrong passwords temporarily lock sign-in. No
          system is perfectly secure, so please use a strong, unique password.
        </p>
      </Section>

      <Section title="8. Children">
        <p>{SITE.name} is not meant for children under 13, and we don&apos;t knowingly collect their information.</p>
      </Section>

      <Section title="9. Changes">
        <p>
          We may update this policy; the date at the top shows the latest version. Significant changes will be announced in the app or by email. See also our{" "}
          <Link href="/terms">Terms &amp; Conditions</Link>.
        </p>
      </Section>

      <Section title="10. Contact">
        <p>
          Privacy questions or requests: <Mail />.
        </p>
      </Section>
    </LegalDoc>
  );
}
