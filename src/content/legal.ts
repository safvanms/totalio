/*
 * Every policy page's text, in one place. Pages render it with <LegalPage>
 * (src/components/legal/legal.tsx), so they share one template and stay plain,
 * static server HTML with no client JavaScript.
 *
 * Text markup (kept small on purpose):
 *   **bold**            bold text
 *   [label](/href)      a link (internal links use next/link)
 *   {email}             the support email, as a mailto link
 *   {§id}               the number of section `id` in this document
 *   {§doc.id}           the number of section `id` in another document, e.g. {§terms.bills}
 *
 * A block is a paragraph (a string) or a bulleted list ({ ul: [...] }).
 * Sections are numbered automatically, in order.
 */
import { FREE_DAYS, FREE_ENTRIES } from "@/lib/billing";
import { durationLabel, startingPrice, type PlanOffer } from "@/lib/plans";
import { SITE } from "@/lib/site";

export type Block = string | { ul: string[] };
export interface LegalSection {
  /** For cross-references ({§id}); optional */
  id?: string;
  title: string;
  blocks: Block[];
}
export interface LegalDocument {
  title: string;
  /** Meta description for search engines and link previews */
  description: string;
  intro: Block[];
  sections: LegalSection[];
}
export type LegalSlug = "terms" | "privacy" | "refunds" | "shipping" | "security";

const S = SITE;

export function legalDocuments(offers: PlanOffer[]): Record<LegalSlug, LegalDocument> {
  const hasFree = FREE_DAYS > 0 || FREE_ENTRIES > 0;
  const paidPlans = offers.map((o) => `${o.name}: ${o.label} for ${durationLabel(o.months)} of full access`).join("; ");

  return {
    /* ------------------------------------------------------------------ */
    terms: {
      title: "Terms & Conditions",
      description: `The terms and conditions for using ${S.name}, the personal and business expense tracker, including accounts, plans, payments and data.`,
      intro: [
        `These terms apply to your use of ${S.name} (${S.url}), a personal expense tracking web application based in ${S.country} (“${S.owner}”, “we”, “us”). By creating an account or using ${S.name}, you agree to these terms. If you don’t agree, please don’t use the service.`,
      ],
      sections: [
        {
          title: "The service",
          blocks: [
            `${S.name} lets you record expenses and income, organise them into categories, build calculated categories with formulas, and view dashboards and reports. It is a record-keeping tool only; it does not give financial, tax or investment advice, and it does not move money on your behalf.`,
            `**${S.name} will not make you money or make you wealthy.** It shows you your expenses, income and accounts clearly, so you can see where your money goes. Any decisions you make based on what it shows, and their results, are your own.`,
          ],
        },
        {
          title: "Your account",
          blocks: [
            {
              ul: [
                "You must give a valid email address and keep your password (or Google sign-in) secure. You are responsible for activity in your account.",
                `You must be at least 18 years old, or use ${S.name} with the permission of a parent or guardian.`,
                "One account is for one person. Don’t share it or create accounts for others without their consent.",
              ],
            },
          ],
        },
        {
          title: "Plans and payment",
          blocks: [
            {
              ul: [
                ...(hasFree
                  ? [`**Free plan:** available for your first ${FREE_DAYS} days and ${FREE_ENTRIES} expense entries. When both are reached, the free plan ends and a paid plan is needed to keep using the app.`]
                  : []),
                `**Paid plans:** ${paidPlans}, starting on the date of payment. Prices are in Indian Rupees and include all charges. We may offer more plans in future; current plans and prices are always shown on the [pricing page](/pricing) and before you pay.`,
                `**Validity:** each payment lets you use ${S.name} for the period of the plan you chose, from the date of payment (the yearly plan: one year, ${S.planDays} days). Renewing early adds the new period after the current one ends, so no days are lost. Unused time can’t be transferred, paused or exchanged for money.`,
                "**Agreement at payment:** before paying you are asked to confirm that you have read and agree to these terms and the [Refund & Cancellation Policy](/refunds).",
                "Payments are processed by Razorpay Software Pvt. Ltd. We never see or store your card, UPI or bank details.",
                "Plans do not renew automatically. When a plan ends, the app is locked until you renew; your data is kept (see section {§data}) and you can still download it.",
                "We may change prices in future. A change never affects a plan you have already paid for.",
              ],
            },
          ],
        },
        {
          title: "Refunds and cancellation",
          blocks: [
            `Because our plans are priced deliberately low, **all payments are final and non-refundable**, including requests made within 7 days of payment. Please use the free plan to try ${S.name} fully before you pay. Duplicate charges and payments taken by mistake are always returned. The details are in our [Refund & Cancellation Policy](/refunds), which forms part of these terms.`,
          ],
        },
        {
          title: "Delivery of the service",
          blocks: [
            `${S.name} is an online service; nothing is shipped. Access is activated instantly after a successful payment and is available on the website. See our [Delivery Policy](/shipping).`,
          ],
        },
        {
          id: "data",
          title: "Your data",
          blocks: [
            {
              ul: [
                "Your data belongs to you. We use it only to provide the service, as described in our [Privacy Policy](/privacy).",
                `${S.name} keeps the current month and the 12 months before it (13 months). Older entries are deleted automatically. Export your data regularly if you need a longer record.`,
                `When you import a file, entries dated before those 13 months (for example, from an earlier financial year such as 2024–25) are not imported or shown in ${S.name}. Before importing, the import screen lets you download the full contents of the file, including those older entries and all their details, as a PDF for your own records. The PDF is created on your device; older entries are not stored by ${S.name}.`,
                "You can export your data at any time, and delete your account (and all its data) from Settings.",
              ],
            },
          ],
        },
        {
          id: "bills",
          title: "Entries read from bills and bank statements",
          blocks: [
            {
              ul: [
                `${S.name} can fill in expenses for you by reading a photo or PDF of a bill, or a bank statement (PDF, Excel or CSV). This reading is done automatically by software (on your device, or for statements uploaded in the mobile app, on our server without storing the file; see [Security](/security#how-bills-and-bank-statements-are-read)), and **it can make mistakes**: amounts, dates, names and item lines may be misread, missed or put in the wrong place. For example, a blurred photo or the ₹ sign can be read as an extra digit, so ₹1,500 may appear as 21,500 or 15,000.`,
                "Every entry read this way is shown to you before it is saved, marked as read automatically. **You are responsible for checking each name, amount, date and category and correcting it before saving.** Entries you save are treated as entered by you.",
                `Where ${S.name} spots a likely mistake (for example, items that don’t add up to the bill total, or a row that doesn’t match the balance on a statement), it may correct the amount or mark the row “Check”. These checks reduce mistakes but can’t catch them all, and a correction can itself be wrong.`,
                "We are not responsible for wrong totals, balances, reports or decisions that result from automatically read entries that were saved without being checked. Keep your original bills and statements as the true record.",
              ],
            },
          ],
        },
        {
          title: "Acceptable use",
          blocks: [
            "You agree not to:",
            {
              ul: [
                `break the law, or use ${S.name} to record or support unlawful activity;`,
                "try to access other people’s accounts or data, or get around security, payment or usage limits;",
                "overload, scrape, reverse engineer or disrupt the service, or use automated means to create accounts.",
              ],
            },
            "We may suspend or close accounts that break these rules, after telling you where reasonably possible.",
          ],
        },
        {
          title: "Availability and liability",
          blocks: [
            `We work to keep ${S.name} available and your data safe, but the service is provided “as is” and may occasionally be unavailable for maintenance or reasons outside our control. We are not responsible for losses caused by interruptions, by incorrect entries (including entries read automatically from bills or bank statements; see section {§bills}), or by decisions you make based on the app. To the extent permitted by law, our total liability to you for any claim related to ${S.name} is limited to the amount you paid us in the 12 months before the claim.`,
          ],
        },
        {
          title: "Changes to these terms",
          blocks: [
            `We may update these terms. The date at the top shows the latest version. If a change is significant, we will tell you in the app or by email before it takes effect. Continuing to use ${S.name} after that means you accept the updated terms.`,
          ],
        },
        {
          title: "Governing law",
          blocks: ["These terms are governed by the laws of India. Any dispute will be subject to the jurisdiction of the courts of India."],
        },
        {
          title: "Contact",
          blocks: ["Questions about these terms: {email}. More ways to reach us are on the [contact page](/contact)."],
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    privacy: {
      title: "Privacy Policy",
      description: `How ${S.name} collects, uses, stores and protects your personal data and expense records, and the choices you have.`,
      intro: [
        `This policy explains what information ${S.name} (${S.url}), based in ${S.country}, collects, why, and the choices you have. We collect only what is needed to run the app and measure our website and ads, and we never sell your data or show ads.`,
      ],
      sections: [
        {
          title: "Information we collect",
          blocks: [
            {
              ul: [
                "**Account details:** your name and email address. Your password is stored only as a one-way encrypted hash; nobody, including us, can read it.",
                "**Google sign-in:** if you use it, we receive your name, email address and a Google account identifier. We don’t get your Google password or access to anything else in your Google account.",
                "**Your entries:** the expenses, income (“Add money”), categories, formulas and settings you enter.",
                "**Bills and bank statements you scan:** bills, and statements imported on the website, are read by software on your own device and are never uploaded. Statements imported in the mobile app are sent to our server to be read, and the file and any PDF password are never stored. Nothing is sent to any outside service (including AI services). We never ask for your bank login, and the app never asks to read your SMS. Only the entries you check and choose to save are stored, like any other entry. Automatic reading can make mistakes, so please check every entry before saving (see section {§terms.bills} of the [Terms & Conditions](/terms)).",
                "**Security and activity records:** sign-in times, the device/browser and IP address used, the approximate place (city, region and country) worked out from that IP address, and a log of changes in your account (for example “expense added”). These protect your account and help resolve problems.",
                "**Mobile app waitlist:** if you join it on our homepage, your email address and the phone type you chose. We use it only to tell you when the app is available, and you can ask us to remove it at any time.",
                "**Payments:** the amount, date, status and Razorpay payment reference. Card, UPI and bank details are entered on Razorpay’s secure checkout and are never sent to or stored by us.",
              ],
            },
          ],
        },
        {
          title: "How we use it",
          blocks: [
            {
              ul: [
                "to provide the app: show your dashboards, reports and totals;",
                "to sign you in, keep your account secure and prevent abuse;",
                "to process payments and manage your plan;",
                "to send essential emails, such as password reset links (no marketing emails);",
                "to answer your support requests;",
                "to measure how people find us and which of our ads lead to sign-ups and purchases (see “Cookies” below).",
              ],
            },
          ],
        },
        {
          title: "Who we share it with",
          blocks: [
            `We share data only with the service providers needed to run ${S.name}, and only for that purpose:`,
            {
              ul: [
                "**Vercel** (hosting) and our cloud database provider, which store and serve the app and its data;",
                "**Razorpay** (payments);",
                "**Resend** (account emails such as password resets);",
                "**Google**, only if you choose “Continue with Google”;",
                "**Meta** (Meta Pixel) and **Google** (Google Analytics), for visit and ad measurement, as described under “Cookies”.",
              ],
            },
            "We may also disclose information if required by law. We never sell or rent your data.",
          ],
        },
        {
          title: "Cookies",
          blocks: [
            "We use essential cookies: one to keep you signed in, and short-lived ones that secure sign-in with Google.",
            "We also use the **Meta Pixel** and **Google Analytics**, which set their own cookies, to understand how visitors use our website and to measure our advertising. They receive the pages you visit, your browser and device details and IP address, and the fact that an account was created or a plan was bought (with the plan and price). They never receive your entries, categories, balances, name or email address. Meta and Google handle this data under their own privacy policies. You can block these cookies in your browser settings or with an ad blocker without affecting how the app works.",
          ],
        },
        {
          title: "How long we keep it",
          blocks: [
            {
              ul: [
                "Expenses, money additions and activity records are kept for 13 months (the current month and the 12 before it), then deleted automatically.",
                "When you import a file, entries older than these 13 months are left out and never stored on our servers. You can download everything in the file, including those older entries, as a PDF from the import screen. That PDF is made in your browser and is not sent to us.",
                "Your account details are kept while your account exists.",
                "Payment records may be kept longer where the law requires (for example, for tax and accounting).",
              ],
            },
          ],
        },
        {
          title: "Your choices and rights",
          blocks: [
            {
              ul: [
                "View and correct your data in the app at any time.",
                "Export all your data from Settings (CSV, Excel, JSON or a PDF report).",
                "Download the full contents of any file you import, including entries older than 13 months, as a PDF before importing it.",
                "Delete your account from Settings; this permanently deletes your data.",
                "For anything else, including questions about your data, email {email}.",
              ],
            },
          ],
        },
        {
          title: "Security",
          blocks: [
            "Connections are encrypted (HTTPS), passwords are hashed, sessions can be signed out from every device, and repeated wrong passwords temporarily lock sign-in. No system is perfectly secure, so please use a strong, unique password.",
            "Our [Security & Your Data](/security) page explains, in plain language, how files are read, encryption, retention, backups, deletion and who at Totalio can see your data.",
          ],
        },
        {
          title: "Children",
          blocks: [`${S.name} is not meant for children under 13, and we don’t knowingly collect their information.`],
        },
        {
          title: "Changes",
          blocks: [
            "We may update this policy; the date at the top shows the latest version. Significant changes will be announced in the app or by email. See also our [Terms & Conditions](/terms).",
          ],
        },
        {
          title: "Contact",
          blocks: ["Privacy questions or requests: {email}."],
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    refunds: {
      title: "Refund & Cancellation Policy",
      description: `${S.name}’s refund and cancellation policy for plan payments: one-time payments with no auto-renewal.`,
      intro: [
        `We want you to be happy with ${S.name}. This policy explains how cancellation and refunds work for our paid plans (currently ${startingPrice(offers)}), paid through Razorpay. By paying, you confirm that you have read and agree to it.`,
      ],
      sections: [
        {
          title: "Cancellation",
          blocks: [
            {
              ul: [
                "Every plan is a one-time payment and **does not renew automatically**, so there is nothing to cancel to stop future charges. You will never be charged again unless you choose to renew.",
                `You can stop using ${S.name} or delete your account from Settings at any time.`,
                "Deleting your account does not by itself trigger a refund; to get a refund, request it as described below.",
              ],
            },
          ],
        },
        {
          title: "Payments are non-refundable",
          blocks: [
            "We keep our plans at a deliberately low price so that they stay affordable for everyone. To make that possible, we kindly ask for your understanding that **payments are final and non-refundable**, including requests made within 7 days of payment and for any unused part of a plan.",
            `That’s why every new account first gets a free plan with every feature included. We encourage you to use it fully and make sure ${S.name} suits you before you pay. If you face any problem with the app, please write to us; we’re always happy to help.`,
          ],
        },
        {
          title: "Validity of the plan",
          blocks: [
            `Each payment lets you use ${S.name} for **the period of the plan you chose, from the date of payment** (the yearly plan: one year, ${S.planDays} days). You can use it for the full period; renewing early adds the new period after the current one ends. Unused time can’t be paused, transferred or exchanged for money.`,
          ],
        },
        {
          id: "always",
          title: "When we always refund",
          blocks: [
            {
              ul: [
                "you were charged twice for the same plan (duplicate payment);",
                "money was deducted but the payment failed or your plan was not activated;",
                "you were charged because of an error on our side.",
              ],
            },
            `Failed payments where money left your account are usually returned automatically by your bank or Razorpay within ${S.refundProcessing}. If not, contact us.`,
          ],
        },
        {
          title: "Reporting a payment problem",
          blocks: [
            `If one of the cases above applies, email {email} from the email address of your ${S.name} account, with the subject “Payment issue”. Include the payment date and, if you have it, the Razorpay payment ID (shown in Settings → Plan and on the Razorpay receipt).`,
            `We reply within ${S.responseTime}.`,
          ],
        },
        {
          title: "Refund processing",
          blocks: [
            `Refunds for the cases in section {§always} are made through Razorpay to the **original payment method** (UPI, card, net banking or wallet) and usually reach you within ${S.refundProcessing}, depending on your bank. We don’t refund in cash or to a different account.`,
          ],
        },
        {
          title: "Questions",
          blocks: ["See our [Terms & Conditions](/terms) or [contact us](/contact)."],
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    shipping: {
      title: "Shipping & Delivery Policy",
      description: `${S.name} is an online service: your plan is activated instantly after payment, with nothing shipped.`,
      intro: [`${S.name} is an online software service. There are no physical products, so nothing is shipped and there are no shipping charges.`],
      sections: [
        {
          title: "Delivery",
          blocks: [
            {
              ul: [
                `Your paid plan is **activated instantly** after a successful payment. You can use it straight away at ${S.url}, on any device, by signing in to your account.`,
                "A confirmation appears in the app, and the payment is listed in Settings → Plan. Razorpay also sends a payment receipt.",
              ],
            },
          ],
        },
        {
          title: "If access isn’t activated",
          blocks: [
            "In rare cases (for example, a network problem during payment) activation can take a few minutes. If your plan still isn’t active 1 hour after a successful payment, email {email} with your payment details and we will activate it or refund you.",
          ],
        },
        {
          title: "Related policies",
          blocks: ["See our [Refund & Cancellation Policy](/refunds) and [Terms & Conditions](/terms)."],
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    security: {
      title: "Security & Your Data",
      description: `How ${S.name} protects your money data: no bank login, no SMS access, how bills and statements are read, encryption, retention, backups, deletion and who can see your data.`,
      intro: [
        `Your financial data is yours. We treat looking after it as a duty of trust: we collect it only to run ${S.name} for you, use it only for that, and never sell it. This page explains, in plain language, exactly how that works. The [Privacy Policy](/privacy) has the full details.`,
      ],
      sections: [
        {
          id: "promise",
          title: "Our promise: no bank login, no SMS access",
          blocks: [
            {
              ul: [
                `**No bank login.** ${S.name} never asks for your net-banking username, password, PIN or OTP, and never connects to your bank. You bring in your spending by uploading a statement you downloaded yourself, by photographing a bill, or by typing.`,
                `**No SMS permission.** The website can’t read your messages, and the ${S.name} mobile app does not ask for permission to read SMS. We never read your bank alerts or OTPs.`,
                "**You choose what goes in.** Entries read from a bill or statement are shown to you first. Only the ones you check and save are stored.",
              ],
            },
          ],
        },
        {
          id: "files",
          title: "How bills and bank statements are read",
          blocks: [
            {
              ul: [
                "**Bills (photos and PDFs):** read by software on your own device, on the website and in the app. The bill itself is never uploaded.",
                "**Bank statements on the website:** read in your browser. The file never leaves your device.",
                "**Bank statements in the mobile app:** sent over an encrypted connection to our server, read there, and the table of rows is sent back to your phone. The file is never saved: not on disk, not in the database and not in logs. If the PDF has a password, it is used only to open the file and is never stored.",
                "Nothing is sent to any outside service, including AI services.",
              ],
            },
          ],
        },
        {
          id: "encryption",
          title: "Encryption",
          blocks: [
            {
              ul: [
                "**In transit:** every connection to the website, the app and our servers uses HTTPS (TLS).",
                "**At rest:** our database provider encrypts stored data on its disks.",
                "**Passwords** are stored only as a one-way scrypt hash, so nobody, including us, can read them. **Sign-in sessions** are stored only as SHA-256 hashes.",
                `**Totalio Business: end-to-end encryption.** Names, amounts, notes and bank names are encrypted in your browser (AES-256-GCM) with a key that only you hold, locked by your passphrase, before they reach us. We can’t read them. A few details stay readable so the app can keep your books in order: dates, which ledger an entry belongs to, category colours and icons, and formula structure. If you lose both your passphrase and your recovery key, nobody can recover the encrypted data, including us.`,
              ],
            },
          ],
        },
        {
          id: "retention",
          title: "How long we keep it",
          blocks: [
            {
              ul: [
                "Expenses, money additions and activity records: 13 months (this month and the 12 before it), then deleted automatically.",
                "Account details: while your account exists.",
                "Payment records: as long as the law requires (for tax and accounting).",
                "Bank statement files: never kept (see above).",
              ],
            },
          ],
        },
        {
          id: "backups",
          title: "Backups",
          blocks: [
            {
              ul: [
                "**Your own copy:** download all your data at any time from Settings, as CSV, Excel, JSON or a PDF report.",
                "**Our backups:** our database provider keeps automatic backups for a short time so we can recover from a failure. They are used only for that. Data you delete drops out of them as they expire.",
              ],
            },
          ],
        },
        {
          id: "deletion",
          title: "Deleting your data",
          blocks: [
            {
              ul: [
                "Delete any entry at any time; it is removed straight away.",
                "**Delete your account** from Settings. Your entries, categories, ledgers, loans, budgets, settings, activity log, sign-in sessions and encryption keys are deleted permanently and immediately.",
                "We keep a short record that the account existed (name, email, sign-up date, last sign-in, how it was deleted and whether it ever paid), so we can answer questions about it and prevent abuse. Payment records are kept as the law requires. None of your entries are kept.",
              ],
            },
          ],
        },
        {
          id: "access",
          title: "Who at Totalio can see your data",
          blocks: [
            {
              ul: [
                "Only Totalio’s administrators can use our admin tools, which need their own separate sign-in.",
                "To help with a support request, an administrator can open your account for up to 2 hours or download a copy of your data. We do this only when you ask for help, to investigate a security problem or abuse, or when the law requires it.",
                "Every time an administrator opens an account or downloads its data, it is recorded in an audit log.",
                "On Totalio Business, encrypted names, amounts and notes stay unreadable to administrators too.",
              ],
            },
          ],
        },
        {
          id: "purpose",
          title: "Used only for the purpose you gave it",
          blocks: [
            {
              ul: [
                `Your financial data is used only to run ${S.name} for you: your entries, balances, charts, reports and reminders.`,
                "We never sell or rent it, never show ads in the app, and never use your entries for advertising.",
                "Our website uses the Meta Pixel and Google Analytics to measure visits and ads. They never receive your entries, balances, name or email (see [Cookies](/privacy#cookies)).",
              ],
            },
          ],
        },
        {
          id: "account-safety",
          title: "Keeping your account safe",
          blocks: [
            {
              ul: [
                "Repeated wrong passwords temporarily lock sign-in.",
                "Signed in on a shared or lost device? Sign out of all other devices from Settings, and changing your password does the same.",
                "The mobile app keeps its sign-in in your phone’s secure storage (Keychain / Keystore) and can be locked with Face ID, a fingerprint or your PIN.",
                "No system is perfectly secure. Please use a strong, unique password and keep your Business passphrase and recovery key safe.",
              ],
            },
          ],
        },
        {
          id: "report",
          title: "Questions or a security problem?",
          blocks: ["Email {email}. If you think you’ve found a security issue, please tell us privately first so we can fix it; we’ll reply within " + S.responseTime + "."],
        },
      ],
    },
  };
}

/** Section number of `id` in a document ("7"), or "?" if there's no such section. */
export function sectionNumber(doc: LegalDocument, id: string): string {
  const i = doc.sections.findIndex((s) => s.id === id);
  return i < 0 ? "?" : String(i + 1);
}
