import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/auth-forms";
import { signupsAllowed } from "@/lib/server/accounts";
import { prisma } from "@/lib/server/db";
import { enabledProviders } from "@/lib/server/oauth";

export const metadata: Metadata = {
  title: "Create your free account",
  description: "Create a free Totalio account in under a minute. Track personal and business expenses, income, cash and bank balances, and loans, with charts and reports.",
  alternates: { canonical: "/signup" },
};

export default async function SignupPage() {
  // The very first account can always be created, even with sign-ups closed.
  // (If the count can't be read right now, sign-ups simply stay as configured: no 500 error.)
  const allowed = signupsAllowed() || (await prisma.user.count({ where: { isDemo: false } }).catch(() => 1)) === 0;
  return <SignupForm allowed={allowed} providers={enabledProviders()} />;
}
