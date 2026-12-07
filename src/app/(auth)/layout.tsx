import { redirect } from "next/navigation";
import Link from "next/link";
import { BarChart3, Calculator, PauseCircle, ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/lib/server/auth";
import { getSignInPause, liveNotices } from "@/lib/server/site-controls";
import { NoticeBanners } from "@/components/shared/notice-banners";
import { LegalLinks } from "@/components/legal/legal";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";

export const dynamic = "force-dynamic";

const FEATURES = [
  { icon: BarChart3, title: "See where your money goes", text: "Dashboards and reports built from your own expenses." },
  { icon: Calculator, title: "Combine categories with formulas", text: "Drag-and-drop calculated categories that update themselves." },
  { icon: ShieldCheck, title: "Private to you", text: "Your data is only visible when you're signed in." },
];

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/dashboard");
  const [pause, notices] = await Promise.all([getSignInPause(), liveNotices(false)]);
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-violet-800 p-10 text-white lg:flex lg:flex-col xl:p-14">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" aria-hidden />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl" aria-hidden />
        <Link href="/" aria-label="Totalio home" className="relative flex w-fit items-center gap-2.5 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
          <BrandLogo className="h-10 w-10" />
          <BrandWordmark className="text-xl" accentClassName="text-violet-200" />
        </Link>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-balance text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">Every expense, totalled the way you think.</h2>
          <ul className="mt-8 space-y-5">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20">
                  <f.icon className="h-[18px] w-[18px]" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{f.title}</span>
                  <span className="block text-sm text-white/75">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative mt-12 space-y-2">
          <LegalLinks className="justify-start" linkClassName="text-white/70 hover:text-white" />
          <p className="text-xs text-white/60">© {new Date().getFullYear()} Totalio</p>
        </div>
      </aside>
      <main className="flex min-w-0 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[400px]">
          {/* App logo above the form, on every screen size */}
          <div className="mb-3 flex justify-center">
            <Link href="/" aria-label="Totalio home" className="rounded-[22%] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><BrandLogo className="h-14 w-14" /></Link>
          </div>
          {pause.paused && (
            <p role="status" className="mb-4 flex gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-900 dark:text-amber-200">
              <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{pause.message}</span>
            </p>
          )}
          <NoticeBanners notices={notices} variant="card" className="mb-4" />
          {children}
          {/* Phones/tablets (the side panel is hidden there) */}
          <LegalLinks className="mt-10 lg:hidden" />
        </div>
      </main>
    </div>
  );
}
