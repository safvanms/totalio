import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";

import { getCurrentUser, loadCurrentUser } from "@/lib/server/auth";
import { PageRetry } from "@/components/shared/page-retry";
import { prisma } from "@/lib/server/db";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import { BrandLogo } from "@/components/shared/brand-logo";
import { getEmergency } from "@/lib/server/site-controls";
import { EmergencyScreen } from "@/components/shared/emergency-screen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verify your email", robots: { index: false } };

/**
 * After email sign-up: enter the emailed code to create the account
 * (?email=…), or, for accounts created before that, to confirm the address.
 */
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  // Emergency mode (admin › Site): only its message, nothing else on this page.
  const emergency = await getEmergency();
  if (emergency.on) return <EmergencyScreen title={emergency.title} message={emergency.message} />;
  const load = async (currentUser: typeof getCurrentUser) => {
    const user = await currentUser();
    if (user && (!user.emailPending || user.viaAdmin)) redirect("/dashboard");
    if (user) return { email: user.email, pending: false };
    const raw = ((await searchParams).email ?? "").trim().toLowerCase();
    const row = raw ? await prisma.pendingSignup.findUnique({ where: { email: raw }, select: { email: true } }) : null;
    if (!row) redirect("/signup");
    return { email: row.email, pending: true };
  };

  // A database hiccup (it sleeps when idle) must not end on a 500 error: try once more,
  // then let the browser keep retrying behind the loader.
  let found: { email: string; pending: boolean };
  try {
    found = await load(getCurrentUser);
  } catch (e) {
    unstable_rethrow(e); // redirects
    await new Promise((r) => setTimeout(r, 1000));
    try {
      found = await load(loadCurrentUser); // not the per-request cache, which keeps the failure
    } catch (e2) {
      unstable_rethrow(e2);
      console.error("[verify-email] couldn't load the page; the browser will retry", e2);
      return <PageRetry />;
    }
  }
  const { email, pending } = found;

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex justify-center">
          <BrandLogo className="h-14 w-14" label="Totalio" />
        </div>
        <VerifyEmailForm email={email} pending={pending} />
      </div>
    </main>
  );
}
