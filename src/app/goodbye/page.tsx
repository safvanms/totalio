import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Frown, Heart } from "lucide-react";
import { OutcomeCard } from "@/components/shared/outcome-card";
import { Button } from "@/components/ui/button";
import { LegalLinks } from "@/components/legal/legal";
import { SITE } from "@/lib/site";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { getEmergency } from "@/lib/server/site-controls";
import { EmergencyScreen } from "@/components/shared/emergency-screen";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Account deleted", robots: { index: false } };

/** Shown right after someone deletes their account (Settings → Danger zone). */
export default async function GoodbyePage() {
  // Emergency mode (admin › Site): only its message.
  const emergency = await getEmergency();
  if (emergency.on) return <EmergencyScreen title={emergency.title} message={emergency.message} />;
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-violet-500/15 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-indigo-500/10 blur-3xl" aria-hidden />

      <main className="relative flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md text-center">
          <Link href="/" className="inline-flex items-center gap-2.5" aria-label={SITE.name}>
            <BrandLogo className="h-10 w-10" />
            <BrandWordmark className="text-lg" />
          </Link>

          <div className="mt-8">
            <OutcomeCard
              icon={Frown}
              title="Your account has been deleted."
              description="We are sorry to see you go, hope to see you back soon!"
              done={["Your account and sign-in details are removed", "All categories, expenses and settings are permanently deleted", "You've been signed out on this device"]}
            >
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                <Button asChild className="w-full">
                  <Link href="/signup">
                    Create a new account <ArrowRight />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full sm:order-first">
                  <Link href="/">Back to home</Link>
                </Button>
              </div>
            </OutcomeCard>
          </div>

          <p className="mt-6 text-balance text-sm text-muted-foreground">
            <Heart className="-mt-0.5 mr-1 inline h-3.5 w-3.5 text-rose-500" /> Have a moment? Tell us what we could do better at{" "}
            <a href={`mailto:${SITE.email}?subject=Feedback`} className="font-medium text-primary hover:underline">
              {SITE.email}
            </a>
          </p>
        </div>
      </main>
      <footer className="relative pb-8">
        <LegalLinks />
      </footer>
    </div>
  );
}
