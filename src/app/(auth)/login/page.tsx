import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/auth-forms";
import { enabledProviders } from "@/lib/server/oauth";
import { emailAvailable } from "@/lib/server/email";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Totalio to manage your personal and business money: expenses, income, cash and bank balances, and reports.",
  alternates: { canonical: "/login" },
};

const NOTICES: Record<string, string> = {
  expired: "Your session ended. Please sign in again.",
  signedout: "You've been signed out.",
  deleted: "Your account and all of its data have been deleted.",
};

/** Messages for problems coming back from Google / Apple. */
const OAUTH_ERRORS: Record<string, string> = {
  oauth_unavailable: "That sign-in option isn't set up on this site.",
  oauth_cancelled: "Sign-in was cancelled.",
  oauth_expired: "That sign-in link expired or was already used. Please try again.",
  oauth_failed: "We couldn't complete the sign-in. Please try again.",
  oauth_account_exists:
    "An account with this email already exists. Sign in with your password, then connect Google or Apple in Settings → Account.",
  oauth_no_email: "Your account didn't share a verified email address, so we couldn't sign you in.",
  oauth_suspended: "This account has been suspended. Contact the site administrator.",
  oauth_signups_closed: "New sign-ups are closed on this site.",
  oauth_linked_elsewhere: "That account is already connected to a different Totalio account.",
  oauth_not_here: "That isn't available here.",
  oauth_paused: "Sign-ins are paused right now. Please try again later.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string; error?: string }> }) {
  const { reason, error } = await searchParams;
  return (
    <LoginForm
      notice={reason ? NOTICES[reason] ?? null : null}
      error={error ? OAUTH_ERRORS[error] ?? OAUTH_ERRORS.oauth_failed : null}
      providers={enabledProviders()}
      canReset={emailAvailable()}
    />
  );
}
