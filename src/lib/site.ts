/**
 * Business details shown on the public pages (/pricing, /terms, /privacy,
 * /refunds, /shipping, /contact). Razorpay checks these when activating
 * payments, so keep them accurate. Empty values are simply not shown.
 */
export const SITE: Readonly<Record<"name" | "url" | "owner" | "email" | "phone" | "address" | "country" | "responseTime" | "refundProcessing" | "updated", string> & { planDays: number }> = {
  name: "Totalio",
  url: "https://www.totalio.in",
  /** Who runs the service (shown on /contact and in the policies) */
  owner: "Totalio",
  /** Support address shown in footers, /contact, the policies and Settings */
  email: "support@totalio.in",
  /** Optional: shown on /contact when set, e.g. "+91 98765 43210" */
  phone: "",
  /** Optional but often requested by Razorpay: your postal address */
  address: "Carnival Infopark Phase I, Kakkanad,\nErnakulam, Kerala, India.\n PIN 682030",
  country: "India",
  /** Replies to support email within */
  responseTime: "2 working days",
  /** A yearly plan gives access for this many days from the payment date */
  planDays: 365,
  /** Payments are non-refundable; exceptional refunds (duplicate/failed payments) reach the original payment method within */
  refundProcessing: "5–7 working days",
  /** Date the policies were last changed */
  updated: "5 December 2026",
};

export const LEGAL_LINKS = [
  { href: "/contact", label: "Contact Us" },
  { href: "/pricing", label: "Pricing" },
  // Sections that already exist inside the policy pages, linked directly.
  { href: "/privacy#security", label: "Security" },
  { href: "/terms#acceptable-use", label: "Acceptable Use Policy" },
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refunds", label: "Refund Policy" },
  { href: "/shipping", label: "Delivery Policy" },
  { href: "/privacy#cookies", label: "Cookie Policy" },
] as const;
