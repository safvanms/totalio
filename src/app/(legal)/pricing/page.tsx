import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/primitives";
import { price } from "@/lib/server/billing";
import { FREE_DAYS, FREE_ENTRIES } from "@/lib/billing";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Pricing", description: "Totalio pricing: one simple yearly plan." };

const FEATURES = [
  "Unlimited expenses and categories",
  "Cash in hand: add income and see what's left to spend",
  "Calculated categories with formulas",
  "Dashboards, charts and reports",
  "Export to CSV, Excel or JSON at any time",
  "13 months of history",
  "Use it on your phone, tablet and computer",
];

export default function PricingPage() {
  const p = price();
  const hasFree = FREE_DAYS > 0 || FREE_ENTRIES > 0;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="text-center">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Simple pricing</h1>
        <p className="mx-auto mt-3 max-w-xl text-balance text-muted-foreground">
          One plan with everything in {SITE.name}. Pay once a year. No auto-renewal, no hidden charges.
        </p>
      </div>

      <div className={`mt-10 grid gap-5 ${hasFree ? "md:grid-cols-2" : "mx-auto max-w-md"}`}>
        {hasFree && (
          <Card className="flex flex-col">
            {/* Column layout so "Start free" sits at the bottom, level with "Get started" */}
            <CardContent className="flex flex-1 flex-col p-6 sm:p-7">
              <p className="font-semibold">Free</p>
              <p className="mt-2">
                <span className="text-4xl font-semibold tracking-tight">₹0</span>
              </p>
              <p className="mb-6 mt-3 text-sm text-muted-foreground">
                Try everything free for your first {FREE_DAYS} days and {FREE_ENTRIES} expense entries. When both are reached, choose the yearly plan to keep using {SITE.name}.
              </p>
              <Button asChild variant="outline" className="mt-auto w-full border-primary">
                <Link href="/signup">Start free</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        <Card className="border-primary/40 shadow-glow">
          <CardContent className="p-6 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold">Yearly</p>
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">Everything included</span>
            </div>
            <p className="mt-3">
              <span className="text-4xl font-semibold tracking-tight">{p.label}</span>
              <span className="text-muted-foreground"> / year</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Price in Indian Rupees (INR), inclusive of all charges.</p>
            <ul className="mt-5 space-y-2.5">
              {FEATURES.map((f) => (
                <li key={f} className="flex gap-2.5 text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  {f}
                </li>
              ))}
            </ul>
            <Button asChild className="mt-6 w-full">
              <Link href="/signup">Get started</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="mx-auto mt-12 max-w-2xl space-y-5 text-sm leading-6 text-muted-foreground">
        <p>
          <strong className="text-foreground">How it works.</strong> Payments are processed securely by Razorpay (UPI, cards, net banking and wallets). Your plan starts
          immediately after payment and lasts 1 year from the payment date. It does not renew automatically; you can renew in the last 3 days of your plan.
        </p>
        {/* <p>
          <strong className="text-foreground">Refunds.</strong> Not happy? Ask for a full refund within {SITE.refundDays} days of payment. See the{" "}
          <Link href="/refunds" className="font-medium text-primary hover:underline">
            refund &amp; cancellation policy
          </Link>
          .
        </p> */}
        {/* <p>
          <strong className="text-foreground">Questions?</strong>{" "}
          <Link href="/contact" className="font-medium text-primary hover:underline">
            Contact us
          </Link>
          .
        </p> */}
      </div>
    </div>
  );
}
