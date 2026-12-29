import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { checkResetToken } from "@/lib/server/password-reset";
import { PageRetry } from "@/components/shared/page-retry";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const t = typeof token === "string" ? token : "";
  // A database hiccup must not end on a 500 error (or call a good link expired): one more try,
  // then the browser keeps retrying behind the loader.
  const check = () => checkResetToken(t);
  const result = await check().catch(() => new Promise((r) => setTimeout(r, 1000)).then(check)).catch((e) => {
    console.error("[reset-password] couldn't check the link; the browser will retry", e);
    return null;
  });
  if (!result) return <PageRetry />;
  const { valid, email } = result;
  return <ResetPasswordForm token={t} valid={valid} email={email} />;
}
