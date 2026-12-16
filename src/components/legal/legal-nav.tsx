"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/* Header names of the public pages. */
const NAMES: Record<string, string> = {
  "/pricing": "Pricing",
  "/terms": "Terms & Conditions",
  "/privacy": "Privacy Policy",
  "/security": "Security",
  "/demo": "Live demo",
  "/refunds": "Refunds & Cancellation",
  "/shipping": "Delivery",
  "/contact": "Contact",
  "/money-management-app": "Money management app",
  "/expense-tracker": "Expense tracker",
  "/business-expense-tracker": "Business expense tracker",
};

/** The name of the page being viewed, in the header on large screens. */
export function LegalNav({ className }: { className?: string }) {
  const path = usePathname();
  const name = NAMES[Object.keys(NAMES).find((h) => path === h || path.startsWith(`${h}/`)) ?? ""];
  if (!name) return null;
  return (
    <p aria-hidden className={cn("hidden whitespace-nowrap rounded-lg bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary lg:block", className)}>
      {name}
    </p>
  );
}
