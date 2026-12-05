import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server/auth";
import { AppShell } from "@/components/layout/app-shell";
import { UserProvider } from "@/components/auth/user-context";
import { BillingProvider } from "@/components/billing/billing";
import { getBilling } from "@/lib/server/billing";
import { vaultStatus } from "@/lib/server/vault";
import { VaultProvider } from "@/components/vault/vault-gate";
import { liveNotices } from "@/lib/server/site-controls";

// Every page in this group needs a signed-in user; the check runs on the server.
export const dynamic = "force-dynamic";
// Private pages: never shown in search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // New email sign-ups confirm their address before using the app.
  if (user.emailPending && !user.viaAdmin) redirect("/verify-email");
  const [billing, vault, notices] = await Promise.all([getBilling(user), vaultStatus(user), liveNotices(true)]);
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
