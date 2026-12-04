import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { checkResetToken } from "@/lib/server/password-reset";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const t = typeof token === "string" ? token : "";
  const { valid, email } = await checkResetToken(t);
  return <ResetPasswordForm token={t} valid={valid} email={email} />;
}
