import Link from "next/link";

import { Button } from "@/components/ui/button";
import { LegalLinks } from "@/components/legal/legal";
import { TopicLinks } from "@/components/marketing/seo-page";
import { getCurrentUser } from "@/lib/server/auth";
import { SITE } from "@/lib/site";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { LegalNav } from "@/components/legal/legal-nav";
import { getEmergency } from "@/lib/server/site-controls";
import { EmergencyScreen } from "@/components/shared/emergency-screen";

export const dynamic = "force-dynamic";

/** Public pages (pricing and policies): readable without signing in. */
export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  // Emergency mode (admin › Site): only its message, nothing else on this page.
  const emergency = await getEmergency();
  if (emergency.on) return <EmergencyScreen title={emergency.title} message={emergency.message} />;
  const user = await getCurrentUser();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/80 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4 sm:h-16 sm:px-6 xl:max-w-6xl">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <BrandLogo className="h-9 w-9" />
            <BrandWordmark className="text-lg" />
          </Link>
          {/* Large screens: the name of the page being viewed. */}
          <LegalNav className="ml-auto" />
          <nav className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2 lg:ml-2">
            {/* No "Pricing" button in the header (it's in the footer links).
            <Button asChild variant="ghost" size="sm" className="hidden xs:inline-flex">
              <Link href="/pricing">Pricing</Link>
            </Button> */}
            {user ? (
              // Signed in: no "Open app" button for now.
              // <Button asChild size="sm">
              //   <Link href="/dashboard">Open app</Link>
              // </Button>
              null
            ) : (
              <>
                <span aria-hidden className="mr-1 hidden h-5 w-px bg-border lg:block" />
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/signup">Get started</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-14">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-4 py-8 text-center sm:px-6">
          <TopicLinks />
          <LegalLinks />
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} {SITE.name} ·{" "}
            <a href={`mailto:${SITE.email}`} className="hover:text-foreground hover:underline">
              {SITE.email}
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
