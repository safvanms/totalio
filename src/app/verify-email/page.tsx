import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/server/auth";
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
  const user = await getCurrentUser();
  if (user && (!user.emailPending || user.viaAdmin)) redirect("/dashboard");

  let email: string;
  let pending = false;
  if (user) email = user.email;
  else {
    const raw = ((await searchParams).email ?? "").trim().toLowerCase();
    const row = raw ? await prisma.pendingSignup.findUnique({ where: { email: raw }, select: { email: true } }) : null;
    if (!row) redirect("/signup");
    email = row.email;
    pending = true;
  }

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
