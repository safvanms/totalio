/**
 * Business details shown on the public pages (/pricing, /terms, /privacy,
 * /refunds, /shipping, /contact). Razorpay checks these when activating
 * payments, so keep them accurate. Empty values are simply not shown.
 */
export const SITE: Readonly<Record<"name" | "url" | "owner" | "email" | "phone" | "address" | "country" | "responseTime" | "refundProcessing" | "updated", string> & { refundDays: number }> = {
  name: "Totalio",
  url: "https://www.totalio.in",
  /** Who runs the service (individual / proprietor name, as on your Razorpay account) */
  owner: "Muhammed Safvan P",
  email: "muhammedsafvan1ms@gmail.com",
  /** Optional: shown on /contact when set, e.g. "+91 98765 43210" */
  phone: "",
  /** Optional but often requested by Razorpay: your postal address */
  address: "Carnival Infopark Phase I, Kakkanad,\nErnakulam, Kerala, India.\n PIN 682030",
  country: "India",
  /** Replies to support email within */
  responseTime: "2 working days",
  /** Refunds can be requested within this many days of a payment */
  refundDays: 7,
  /** Approved refunds reach the original payment method within */
  refundProcessing: "5–7 working days",
  /** Date the policies were last changed */
  updated: "30 November 2026",
};

export const LEGAL_LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds & cancellation" },
  { href: "/shipping", label: "Delivery" },
  { href: "/contact", label: "Contact" },
] as const;
