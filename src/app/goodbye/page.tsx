import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Heart, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LegalLinks } from "@/components/legal/legal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Account deleted", robots: { index: false } };

/** Shown right after someone deletes their account (Settings → Danger zone). */
export default function GoodbyePage() {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-violet-500/15 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-indigo-500/10 blur-3xl" aria-hidden />

      <main className="relative flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md text-center">
          <Link href="/" className="inline-flex items-center gap-2.5" aria-label={SITE.name}>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white shadow-glow">
              <Wallet className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">{SITE.name}</span>
          </Link>

          <div className="mt-8 rounded-3xl border bg-card/80 p-6 shadow-sm backdrop-blur sm:p-8">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/15 to-indigo-500/15 text-5xl ring-1 ring-violet-500/20">
              <span className="inline-block origin-[70%_70%] motion-safe:animate-wave" role="img" aria-label="Waving hand">
                👋
              </span>
            </div>
            <h1 className="mt-6 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">Your account has been deleted.</h1>
            <p className="mt-3 text-balance text-muted-foreground">We are sorry to see you go, hope to see you back soon!</p>

            <ul className="mt-6 space-y-2 rounded-2xl bg-muted/50 p-4 text-left text-sm">
              {["Your account and sign-in details are removed", "All categories, expenses and settings are permanently deleted", "You've been signed out on this device"].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
              <Button asChild className="flex-1">
                <Link href="/signup">
                  Create a new account <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="outline" className="flex-1">
                <Link href="/">Back to home</Link>
              </Button>
            </div>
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
