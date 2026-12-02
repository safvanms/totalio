import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Wallet } from "lucide-react";
import { getCurrentUser } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verify your email", robots: { index: false } };

/**
 * After email sign-up: enter the emailed code to create the account
 * (?email=…), or, for accounts created before that, to confirm the address.
 */
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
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
          <span
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white shadow-glow"
            role="img"
            aria-label="Totalio"
          >
            <Wallet className="h-7 w-7" />
          </span>
        </div>
        <VerifyEmailForm email={email} pending={pending} />
      </div>
    </main>
  );
}
