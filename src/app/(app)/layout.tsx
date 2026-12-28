import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";
import { getCurrentUser, loadCurrentUser } from "@/lib/server/auth";
import { PageRetry } from "@/components/shared/page-retry";
import { AppShell } from "@/components/layout/app-shell";
import { UserProvider } from "@/components/auth/user-context";
import { BillingProvider } from "@/components/billing/billing";
import { getBilling } from "@/lib/server/billing";
import { vaultStatus } from "@/lib/server/vault";
import { VaultProvider } from "@/components/vault/vault-gate";
import { liveNotices } from "@/lib/server/site-controls";
import { getEmergency } from "@/lib/server/site-controls";
import { EmergencyScreen } from "@/components/shared/emergency-screen";

// Every page in this group needs a signed-in user; the check runs on the server.
export const dynamic = "force-dynamic";
// Private pages: never shown in search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Everything the app's frame needs; redirects when signed out or not yet verified. */
async function loadFrame(currentUser: typeof getCurrentUser) {
  const user = await currentUser();
  if (!user) redirect("/login");
  // New email sign-ups confirm their address before using the app.
  if (user.emailPending && !user.viaAdmin) redirect("/verify-email");
  const [billing, vault, notices] = await Promise.all([getBilling(user), vaultStatus(user), liveNotices(true)]);
  return { user, billing, vault, notices };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Emergency mode (admin › Site): only its message, nothing else on this page.
  const emergency = await getEmergency();
  if (emergency.on) return <EmergencyScreen title={emergency.title} message={emergency.message} />;

  // A brief database hiccup (it sleeps when idle) must not end on an error screen: wait a
  // moment and try once more; if it still fails, the loader retries from the browser.
  let frame: Awaited<ReturnType<typeof loadFrame>>;
  try {
    frame = await loadFrame(getCurrentUser);
  } catch (e) {
    unstable_rethrow(e); // redirects
    console.warn("[app] loading the app frame failed, retrying", e);
    await sleep(1200);
    try {
      frame = await loadFrame(loadCurrentUser); // not the per-request cache, which keeps the failure
    } catch (e2) {
      unstable_rethrow(e2);
      console.error("[app] loading the app frame failed twice; the browser will retry", e2);
      return <PageRetry />;
    }
  }
  const { user, billing, vault, notices } = frame;
  return (
    <UserProvider user={user}>
      <BillingProvider initial={billing}>
        {/* Totalio Business: end-to-end encryption (setup, unlock, first encryption) */}
        <VaultProvider userId={user.id} initial={vault}>
          <AppShell notices={notices}>{children}</AppShell>
        </VaultProvider>
      </BillingProvider>
    </UserProvider>
  );
}
