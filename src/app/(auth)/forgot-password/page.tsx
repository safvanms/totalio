import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";
import { emailAvailable } from "@/lib/server/email";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false, follow: false } };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  // Without an email provider (in production) there's no way to deliver a link.
  if (!emailAvailable()) redirect("/login");
  const { email } = await searchParams;
  return <ForgotPasswordForm initialEmail={typeof email === "string" ? email.slice(0, 254) : ""} />;
}
