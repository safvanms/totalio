import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Mail, MapPin, Phone, UserRound } from "lucide-react";
import { Card, CardContent } from "@/components/ui/primitives";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Contact Us" };

export default function ContactPage() {
  const rows = [
    { icon: Mail, label: "Email", value: <a href={`mailto:${SITE.email}`} className="font-medium text-primary hover:underline">{SITE.email}</a> },
    SITE.phone && { icon: Phone, label: "Phone", value: <a href={`tel:${SITE.phone.replace(/\s+/g, "")}`} className="font-medium hover:underline">{SITE.phone}</a> },
    { icon: UserRound, label: "Operated by", value: `${SITE.owner}, ${SITE.country}` },
    SITE.address && { icon: MapPin, label: "Address", value: <span className="whitespace-pre-line">{SITE.address}</span> },
    { icon: Clock, label: "Response time", value: `We reply within ${SITE.responseTime} (Monday to Saturday).` },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: React.ReactNode }[];

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Contact us</h1>
      <p className="mt-3 text-muted-foreground">
        Questions about {SITE.name}, your account, a payment or a refund? We&apos;re happy to help.
      </p>

      <Card className="mt-8">
        <CardContent className="divide-y p-0">
          {rows.map((r) => (
            <div key={r.label} className="flex gap-4 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <r.icon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{r.label}</p>
                <div className="mt-0.5 break-words text-[15px]">{r.value}</div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="mt-8 space-y-2 text-sm text-muted-foreground">
        <p>
          <strong className="text-foreground">Payments and refunds:</strong> include your account email and the payment date (or the Razorpay payment ID from Settings
          &rarr; Plan). See the{" "}
          <Link href="/refunds" className="font-medium text-primary hover:underline">
            refund policy
          </Link>
          .
        </p>
        <p>
          <strong className="text-foreground">Forgot your password?</strong> Use{" "}
          <Link href="/forgot-password" className="font-medium text-primary hover:underline">
            Forgot password
          </Link>{" "}
          on the sign-in page.
        </p>
      </div>
    </div>
  );
}
