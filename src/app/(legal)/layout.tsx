import Link from "next/link";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LegalLinks } from "@/components/legal/legal";
import { getCurrentUser } from "@/lib/server/auth";
import { SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Public pages (pricing and policies): readable without signing in. */
export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/80 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4 sm:h-16 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white">
              <Wallet className="h-[18px] w-[18px]" />
            </span>
            <span className="text-lg font-semibold tracking-tight">{SITE.name}</span>
          </Link>
          <nav className="ml-auto flex items-center gap-1 sm:gap-2">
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
