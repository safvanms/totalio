import type { Metadata } from "next";
import { adminConfigured, checkAdminSession, isAdminSignedIn, missingAdminEnv } from "@/lib/server/admin-auth";
import { AdminLogin, AdminNotConfigured, AdminShell } from "@/components/admin/admin-shell";
import { PageRetry } from "@/components/shared/page-retry";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

/**
 * /admin is not linked anywhere in the app. Every admin page shows the admin
 * sign-in until ADMIN_USERNAME / ADMIN_PASSWORD have been verified (server-side).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!adminConfigured()) return <AdminNotConfigured missing={missingAdminEnv()} />;
  // The database sleeps when idle: a failed check waits, tries once more (not the per-request
  // cache, which keeps the failure), then leaves it to the browser's retry, never an error screen.
  let signedIn: boolean;
  try {
    signedIn = await isAdminSignedIn();
  } catch (e) {
    console.warn("[admin] checking the admin session failed, retrying", e);
    await new Promise((r) => setTimeout(r, 1200));
    try {
      signedIn = await checkAdminSession();
    } catch (e2) {
      console.error("[admin] checking the admin session failed twice; the browser will retry", e2);
      return <PageRetry />;
    }
  }
  if (!signedIn) return <AdminLogin />;
  return <AdminShell>{children}</AdminShell>;
}
