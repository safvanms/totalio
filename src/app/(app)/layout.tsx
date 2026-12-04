import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server/auth";
import { AppShell } from "@/components/layout/app-shell";
import { UserProvider } from "@/components/auth/user-context";
import { BillingProvider } from "@/components/billing/billing";
import { getBilling } from "@/lib/server/billing";

// Every page in this group needs a signed-in user; the check runs on the server.
export const dynamic = "force-dynamic";
// Private pages: never shown in search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // New email sign-ups confirm their address before using the app.
  if (user.emailPending && !user.viaAdmin) redirect("/verify-email");
  const billing = await getBilling(user);
  return (
    <UserProvider user={user}>
      <BillingProvider initial={billing}>
        <AppShell>{children}</AppShell>
      </BillingProvider>
    </UserProvider>
  );
}
