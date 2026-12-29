import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, PauseCircle } from "lucide-react";
import { getCurrentUser } from "@/lib/server/auth";
import { getEmergency, getSignInPause, liveNotices } from "@/lib/server/site-controls";
import { EmergencyScreen } from "@/components/shared/emergency-screen";
import { NoticeBanners } from "@/components/shared/notice-banners";
import { LegalLinks } from "@/components/legal/legal";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { AuthShowcase } from "@/components/marketing/landing-visuals";
import { SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

const POINTS = ["Bills and bank statements", "Cash and every bank", "Charts and reports"];

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Emergency mode (admin › Site): only its message, nothing else on this page.
  const emergency = await getEmergency();
  if (emergency.on) return <EmergencyScreen title={emergency.title} message={emergency.message} />;
  if (await getCurrentUser()) redirect("/dashboard");
  const [pause, notices] = await Promise.all([getSignInPause(), liveNotices(false)]);
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Big screens: the brand side, in the landing page's footer colours */}
      <aside className="relative hidden overflow-hidden bg-[#0e0f26] text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_top,#000_30%,transparent_75%)]" aria-hidden />
        <div className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-indigo-600/40 blur-[120px]" aria-hidden />
        <div className="pointer-events-none absolute -bottom-40 -right-24 h-[30rem] w-[30rem] rounded-full bg-violet-600/40 blur-[120px]" aria-hidden />

        <div className="relative flex items-center justify-between px-10 pt-9 xl:px-14">
          <Link href="/" aria-label={`${SITE.name} home`} className="flex items-center gap-2.5 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
            <BrandLogo className="h-10 w-10" />
            <BrandWordmark className="text-xl" accentClassName="text-indigo-300" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[13px] font-medium text-white/80 backdrop-blur transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to home
          </Link>
        </div>

        <div className="relative px-10 pt-12 xl:px-14 xl:pt-14">
          <h2 className="landing-rise text-balance text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] xl:text-[48px]">
            Every penny,{" "}
            <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-purple-300 bg-clip-text text-transparent">totalled.</span>
          </h2>
          <p className="landing-rise mt-4 max-w-md text-[15px] leading-relaxed text-white/70" style={{ ["--rise-delay" as string]: "100ms" }}>
            Snap a bill or upload a bank statement. {SITE.name} adds the expenses for you.
          </p>
          <ul className="landing-rise mt-6 flex flex-wrap gap-2" style={{ ["--rise-delay" as string]: "200ms" }}>
            {POINTS.map((p) => (
              <li key={p} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[13px] text-white/85">
                <Check className="h-3.5 w-3.5 text-indigo-300" /> {p}
              </li>
            ))}
          </ul>
        </div>

        {/* The phone runs off the bottom edge */}
        <div className="relative mt-10 min-h-0 flex-1 px-10">
          <AuthShowcase />
        </div>
      </aside>

      <main className="relative flex min-w-0 flex-col overflow-hidden px-4 py-10 sm:px-8 lg:py-8">
        <div className="landing-dots pointer-events-none absolute inset-0 hidden opacity-60 [mask-image:radial-gradient(ellipse_at_center,#000_20%,transparent_70%)] lg:block" aria-hidden />
        <div className="pointer-events-none absolute right-[-10rem] top-[-10rem] hidden h-[26rem] w-[26rem] rounded-full bg-violet-400/15 blur-[110px] lg:block" aria-hidden />
        {/* Phones and tablets: soft violet glows in the corners, as in the app */}
        <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-violet-500/30 blur-[90px] dark:bg-violet-500/20 lg:hidden" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 -right-28 h-96 w-96 rounded-full bg-indigo-500/25 blur-[90px] dark:bg-indigo-500/15 lg:hidden" aria-hidden />
        <div className="relative flex flex-1 items-center justify-center">
          <div className="w-full max-w-[400px] lg:max-w-[440px] lg:rounded-[1.75rem] lg:border lg:bg-card/90 lg:p-10 lg:shadow-[0_30px_80px_-40px_rgba(49,46,129,0.45)] lg:backdrop-blur">
            {/* App logo above the form, on every screen size */}
            <div className="mb-5 flex justify-center">
              <Link href="/" aria-label={`${SITE.name} home`} className="rounded-[22%] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                <BrandLogo className="h-[72px] w-[72px] lg:h-16 lg:w-16" />
              </Link>
            </div>
            {pause.paused && (
              <p role="status" className="mb-4 flex gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-900 dark:text-amber-200">
                <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pause.message}</span>
              </p>
            )}
            <NoticeBanners notices={notices} variant="card" className="mb-4" />
            {children}
          </div>
        </div>
        <div className="relative mt-10 space-y-2 text-center">
          <LegalLinks className="justify-center" />
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} {SITE.name}</p>
        </div>
      </main>
    </div>
  );
}
