import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ChevronDown,
  BarChart3,
  Banknote,
  Calculator,
  Camera,
  Check,
  FileSpreadsheet,
  FileText,
  HandCoins,
  Landmark,
  Gamepad2,
  LogIn,
  MoreHorizontal,
  PenLine,
  Plane,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Smartphone,
  UtensilsCrossed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LegalLinks } from "@/components/legal/legal";
import { TopicLinks } from "@/components/marketing/seo-page";
import { getCurrentUser } from "@/lib/server/auth";
import { plans as getPlans } from "@/lib/server/billing";
import { startingPrice } from "@/lib/plans";
import { FREE_DAYS, FREE_ENTRIES } from "@/lib/billing";
import { RETENTION_MONTHS } from "@/lib/dates";
import { SITE } from "@/lib/site";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { NoticeBanners } from "@/components/shared/notice-banners";
import { liveNotices } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "Totalio · Money Management & Expense Tracker App for India" },
  description:
    "Totalio is a simple online money management and money tracking app for India. Track daily expenses and income, cash and every bank balance, borrowing and lending, with charts and reports, for personal or business use. Totalio Business is end-to-end encrypted. Start free.",
  alternates: { canonical: "/" },
  // Page-level openGraph replaces the root one, so the shared fields are repeated here.
  openGraph: {
    type: "website",
    siteName: "Totalio",
    locale: "en_IN",
    url: "/",
    title: "Totalio · Money Management & Expense Tracker App for India",
    description:
      "Manage personal and business money in one place: expenses, income, cash and bank balances, borrowing and lending, ledgers, charts and reports. Business plan is end-to-end encrypted. Start free.",
  },
};

/** Questions shown on the page; the same text feeds the FAQ structured data for search results. */
function faqs(priceLine: string, hasFree: boolean) {
  return [
    {
      q: "What is Totalio?",
      a: `${SITE.name} is an expense tracker and money manager for personal and business use. You add your income and log what you spend, and it shows what's left in cash and in each bank account, your top categories, monthly totals and trends.`,
    },
    {
      q: "Can I use Totalio for my business?",
      a: `Yes. Totalio Business is made for entrepreneurs, shops and small businesses: organise money into ledgers and groups, track business income and expenses, cash and bank balances, and see reports. Your business data is end-to-end encrypted, so not even ${SITE.name} can read it.`,
    },
    {
      q: "Is Totalio free?",
      a: hasFree
        ? `You can start free for your first ${FREE_DAYS} days and ${FREE_ENTRIES} entries. After that it's ${priceLine}, a one-time payment with no auto-renewal.`
        : `${SITE.name} costs ${priceLine}, a one-time payment with no auto-renewal.`,
    },
    {
      q: "Can I add expenses from a bill or a bank statement?",
      a: `Yes. Take a photo of a bill or pick an image or PDF, and ${SITE.name} fills in the amount, date and shop, as one total or item by item. On the General and Business plans you can also upload a PDF, Excel or CSV statement from your bank to add months of expenses at once. Bills and statements are read on your device and never uploaded.`,
    },
    {
      q: "Can I track cash and bank accounts separately?",
      a: "Yes. Keep cash in hand and each bank (like SBI or HDFC) apart, pick where each expense was paid from, and always see the balance left in each.",
    },
    {
      q: "Does it work on my phone?",
      a: `Yes. ${SITE.name} works in the browser on any phone, tablet or computer, and you can add it to your home screen to use it like an app.`,
    },
    {
      q: "Can I export my data?",
      a: "Yes. Download your data any time as CSV, Excel, JSON or a PDF report, and import a JSON backup whenever you need it.",
    },
    {
      q: "Is my data private?",
      a: `Your expenses are visible only to you when you're signed in. ${SITE.name} keeps the last ${RETENTION_MONTHS} months of history, and you can delete your data or your whole account from Settings at any time.`,
    },
  ];
}

/** schema.org structured data so search engines understand the site, the app, its price and the FAQ. */
function structuredData(offers: ReturnType<typeof getPlans>, faq: { q: string; a: string }[]) {
  const orgId = `${SITE.url}/#organization`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": orgId, name: SITE.name, url: SITE.url, logo: `${SITE.url}/icons/icon-512.png`, email: SITE.email },
      { "@type": "WebSite", "@id": `${SITE.url}/#website`, url: SITE.url, name: SITE.name, inLanguage: "en-IN", publisher: { "@id": orgId } },
      {
        "@type": "SoftwareApplication",
        name: SITE.name,
        url: SITE.url,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web, Android, iOS, Windows, macOS",
        description:
          "Expense tracker and money manager for personal and business use: track expenses and income, cash and bank balances, borrowing and lending, with ledgers, charts and reports. Totalio Business is end-to-end encrypted.",
        publisher: { "@id": orgId },
        offers: offers.map((p) => ({
          "@type": "Offer",
          name: `${p.name} plan`,
          price: (p.amount / 100).toFixed(2),
          priceCurrency: p.currency || "INR",
          url: `${SITE.url}/pricing`,
        })),
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}

const AI_FEATURE = {
  icon: Sparkles,
  title: "AI-powered insights",
  text: "Get plain-language summaries of where your money went, spot unusual spending early, and see smart tips to help you save more each month.",
};

const FEATURES = [
  { icon: Banknote, title: "Know what's left", text: "Add your salary for the month and see what's left to spend, day by day." },
  { icon: Landmark, title: "Cash and banks", text: "Keep cash in hand and each bank (SBI, HDFC…) apart, and pick where each expense was paid from." },
  { icon: BarChart3, title: "Clear charts", text: "Top categories, monthly totals and trends, built from your own entries." },
  { icon: Calculator, title: "Your own totals", text: "Combine categories with simple formulas, like Train + Bus + Flight = Travel." },
  { icon: HandCoins, title: "Borrowing & lending", text: "Remember who owes you and whom you owe, with due dates." },
  { icon: FileSpreadsheet, title: "Export any time", text: "Download everything as CSV, Excel or JSON whenever you like." },
];

const STEPS = [
  { n: 1, title: "Create your account", text: "Sign up with email or Google in under a minute." },
  { n: 2, title: "Add money and expenses", text: "Add your income, then snap bills, upload a statement or type expenses as they happen." },
  { n: 3, title: "See the picture", text: "Your dashboard shows balances, top categories and trends." },
];

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label={`${SITE.name} home`}>
      <BrandLogo className="h-9 w-9" />
      <BrandWordmark className="text-lg" />
    </Link>
  );
}

/** Small illustration of the app: balance card and category bars. */
function Preview() {
  const bars = [
    { h: 100, c: "#8b5cf6", p: "42%", name: "Fun", icon: Gamepad2 },
    { h: 67, c: "#6366f1", p: "28%", name: "Food", icon: UtensilsCrossed },
    { h: 36, c: "#0ea5e9", p: "15%", name: "Travel", icon: Plane },
    { h: 24, c: "#10b981", p: "10%", name: "Shopping", icon: ShoppingBag },
    { h: 12, c: "#94a3b8", p: "5%", name: "Others", icon: MoreHorizontal },
  ];
  return (
    <div className="relative mx-auto w-full max-w-md pb-10" aria-hidden>
      <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-violet-500/20 via-indigo-500/10 to-transparent blur-2xl" />
      <div className="rounded-3xl bg-gradient-to-br from-indigo-700 via-violet-600 to-violet-500 p-5 text-white shadow-xl shadow-violet-600/25">
        <p className="text-sm text-white/80">Total Balance</p>
        <p className="mt-1 text-3xl font-bold tracking-tight">₹18,420</p>
        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-white/15 px-3 py-2">
            <p className="text-white/75">Cash in hand</p>
            <p className="font-semibold">₹4,120</p>
          </div>
          <div className="rounded-xl bg-white/15 px-3 py-2">
            <p className="text-white/75">SBI</p>
            <p className="font-semibold">₹14,300</p>
          </div>
        </div>
      </div>
      <div className="-mt-3 ml-6 rounded-2xl border bg-card p-4 shadow-elevated">
        <p className="text-sm font-semibold">Expenses by Category</p>
        <div className="mt-3 flex gap-2 sm:gap-3">
          {bars.map((b, i) => (
            <div key={b.name} className="flex min-w-0 flex-1 flex-col items-center">
              {/* Fixed-height track so the bar's % height has something to measure against */}
              <div className="flex h-28 w-full flex-col items-center justify-end">
                <span className={`mb-1 text-[10px] font-semibold ${i === 0 ? "text-foreground" : "text-muted-foreground"}`}>{b.p}</span>
                <div
                  className="w-full max-w-[44px] rounded-t-md rounded-b-sm"
                  style={{
                    height: `${b.h * 0.8}%`,
                    background: `linear-gradient(180deg, ${b.c}, ${b.c}b3)`,
                    boxShadow: i === 0 ? `0 8px 20px -6px ${b.c}99` : undefined,
                  }}
                />
              </div>
              <span
                className="mt-2 flex h-7 w-7 items-center justify-center rounded-lg"
                style={{ backgroundColor: `${b.c}1f`, color: b.c, boxShadow: `inset 0 0 0 1px ${b.c}2e` }}
              >
                <b.icon className="h-3.5 w-3.5" strokeWidth={2.2} />
              </span>
              <span className="mt-1 w-full truncate text-center text-[10px] text-muted-foreground">{b.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* What just happened: a bill was read, a statement was imported */}
      <div className="absolute -top-5 right-1 flex animate-float items-center gap-2.5 rounded-2xl border bg-card/95 py-2 pl-2 pr-3.5 shadow-elevated backdrop-blur sm:-right-8">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <Camera className="h-4 w-4" />
        </span>
        <div className="leading-tight">
          <p className="text-[11px] font-semibold">Bill read · 3 items</p>
          <p className="text-[10px] text-muted-foreground">₹1,240 added to Food</p>
        </div>
      </div>
      <div className="absolute bottom-0 left-0 flex animate-float items-center gap-2.5 rounded-2xl border bg-card/95 py-2 pl-2 pr-3.5 shadow-elevated backdrop-blur [animation-delay:-2.5s] sm:-left-8">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
          <FileText className="h-4 w-4" />
        </span>
        <div className="leading-tight">
          <p className="text-[11px] font-semibold">Statement imported</p>
          <p className="text-[10px] text-muted-foreground">42 expenses from SBI · March</p>
        </div>
      </div>
    </div>
  );
}

/** The three ways to add expenses, each with a small picture of it. */
function AddWays() {
  return (
    <section className="relative overflow-hidden border-t" aria-labelledby="add-title">
      <div className="pointer-events-none absolute left-1/2 top-0 h-72 w-[40rem] -translate-x-1/2 rounded-full bg-violet-500/10 blur-3xl" aria-hidden />
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <p className="text-center text-xs font-semibold uppercase tracking-widest text-primary">No more typing every expense</p>
        <h2 id="add-title" className="mt-2 text-balance text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Add expenses in seconds
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-balance text-center text-muted-foreground">Take a photo of a bill, upload your bank statement, or type a few in a row. Check them, and save.</p>

        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          {/* Bill */}
          <li className="group flex flex-col rounded-3xl border bg-card p-5 shadow-elevated transition hover:-translate-y-0.5 hover:border-emerald-500/40 sm:p-6">
            <div className="relative mx-auto h-40 w-full max-w-[15rem] overflow-hidden rounded-2xl border bg-gradient-to-b from-muted/60 to-muted/20 p-4" aria-hidden>
              <div className="mx-auto w-32 rounded-md bg-background p-3 shadow-sm">
                <p className="text-center text-[9px] font-bold tracking-wide">CAFE MADRAS</p>
                {[
                  ["Masala dosa", "120"],
                  ["Filter coffee", "40"],
                  ["Idli (2)", "60"],
                ].map(([a, b]) => (
                  <p key={a} className="mt-1 flex justify-between text-[8px] text-muted-foreground">
                    <span>{a}</span>
                    <span>{b}</span>
                  </p>
                ))}
                <p className="mt-1.5 flex justify-between border-t border-dashed pt-1 text-[9px] font-bold">
                  <span>TOTAL</span>
                  <span>₹220</span>
                </p>
              </div>
              <span className="absolute inset-x-6 h-0.5 animate-scan rounded-full bg-emerald-500 shadow-[0_0_12px_2px_rgba(16,185,129,0.6)] motion-reduce:hidden" />
            </div>
            <span className="mt-5 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Camera className="h-5 w-5" />
            </span>
            <h3 className="mt-3 font-semibold">Snap a bill</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Take a photo or pick a bill (image or PDF). The amount, date and shop are filled in for you, as one total or item by item.
            </p>
          </li>

          {/* Statement */}
          <li className="group flex flex-col rounded-3xl border bg-card p-5 shadow-elevated transition hover:-translate-y-0.5 hover:border-sky-500/40 sm:p-6">
            <div className="mx-auto flex h-40 w-full max-w-[15rem] flex-col justify-center gap-1.5 rounded-2xl border bg-gradient-to-b from-muted/60 to-muted/20 p-4" aria-hidden>
              {[
                ["Swiggy", "₹386", "2 Mar"],
                ["Uber", "₹212", "3 Mar"],
                ["Amazon", "₹1,499", "5 Mar"],
                ["Electricity", "₹940", "8 Mar"],
              ].map(([a, b, c], i) => (
                <div key={a} className="flex items-center gap-2 rounded-lg bg-background px-2.5 py-1.5 text-[10px] shadow-sm">
                  <Check className="h-3 w-3 shrink-0 text-sky-500" style={{ opacity: 1 - i * 0.15 }} />
                  <span className="font-medium">{a}</span>
                  <span className="rounded bg-muted px-1 text-[9px] text-muted-foreground">{c}</span>
                  <span className="ml-auto font-semibold">{b}</span>
                </div>
              ))}
            </div>
            <span className="mt-5 flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <FileText className="h-5 w-5" />
            </span>
            <h3 className="mt-3 font-semibold">Upload your bank statement</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Add a PDF, Excel or CSV statement from your bank and bring in months of spending and money in at once. Even password-protected PDFs.
            </p>
            <p className="mt-2 text-xs text-muted-foreground">On the General and Business plans.</p>
          </li>

          {/* Type */}
          <li className="group flex flex-col rounded-3xl border bg-card p-5 shadow-elevated transition hover:-translate-y-0.5 hover:border-violet-500/40 sm:p-6">
            <div className="mx-auto flex h-40 w-full max-w-[15rem] flex-col justify-center gap-1.5 rounded-2xl border bg-gradient-to-b from-muted/60 to-muted/20 p-4" aria-hidden>
              {[
                ["Groceries", "₹640"],
                ["Auto", "₹80"],
                ["Movie", "₹450"],
              ].map(([a, b]) => (
                <div key={a} className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-[10px]">
                  <span className="flex-1 font-medium">{a}</span>
                  <span className="font-semibold">{b}</span>
                </div>
              ))}
              <div className="mt-1 rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 py-1.5 text-center text-[10px] font-semibold text-white">Add 3 expenses</div>
            </div>
            <span className="mt-5 flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
              <PenLine className="h-5 w-5" />
            </span>
            <h3 className="mt-3 font-semibold">Or type a few at once</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Add several expenses in one go, each with its own category and where you paid from: cash or a bank.</p>
          </li>
        </ul>

        <p className="mx-auto mt-8 flex max-w-xl items-start justify-center gap-2 text-balance text-center text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          Bills and statements are read right on your device. They&apos;re never uploaded or shared.
        </p>
      </div>
    </section>
  );
}

export default async function LandingPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  const offers = getPlans();
  const priceLine = startingPrice(offers); // "₹199 a year", or "from ₹29 a month" with several plans
  const hasFree = FREE_DAYS > 0 || FREE_ENTRIES > 0;
  const faq = faqs(priceLine, hasFree);
  // Messages the admin posted for everyone (e.g. festival wishes).
  const notices = await liveNotices(false);

  return (
    <div className="flex min-h-dvh flex-col">
      <script
        type="application/ld+json"
        // "<" is escaped so the JSON can never close the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(offers, faq)).replace(/</g, "\\u003c") }}
      />
      <NoticeBanners notices={notices} />
      <header className="sticky top-0 z-20 border-b bg-background/80 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 sm:h-16 sm:px-6">
          <Logo />
          <nav className="ml-auto flex items-center gap-1 sm:gap-2" aria-label="Main">
            <Button asChild size="sm" variant="ghost">
              <Link href="/pricing">Pricing</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/login">
                <LogIn /> Log in
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-violet-500/15 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" aria-hidden />
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-2 lg:py-24">
            <div className="text-center lg:text-left">
              <span className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-medium text-primary">
                <Sparkles className="h-3.5 w-3.5" /> AI Powered
              </span>
              <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
                Money management, <span className="bg-gradient-to-r from-indigo-500 to-violet-600 bg-clip-text text-transparent">totalled</span> the way you think.
              </h1>
              <p className="mx-auto mt-5 max-w-xl text-balance text-base text-muted-foreground sm:text-lg lg:mx-0">
                {SITE.name} is a simple money tracking and expense tracker app. Snap a bill or upload your bank statement, and it adds the expenses for you. Always know what&apos;s left in cash and in each bank, with smart insights on where your money goes.
              </p>
              <div className="mt-8 grid grid-cols-2 gap-3 sm:flex sm:items-center sm:justify-center lg:justify-start">
                <Button asChild size="lg" className="w-full px-3 sm:w-auto sm:px-8">
                  <Link href="/signup">
                    <span className="sm:hidden">Get started</span>
                    <span className="hidden sm:inline">Get started free</span> <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="w-full px-3 sm:w-auto sm:px-8">
                  <Link href="/login">
                    <span className="sm:hidden">Log in</span>
                    <span className="hidden sm:inline">I already have an account</span>
                  </Link>
                </Button>
              </div>
              {hasFree && (
                <p className="mt-4 text-xs text-muted-foreground">
                  Free for your first {FREE_DAYS} days and {FREE_ENTRIES} entries. Then {priceLine}.
                </p>
              )}
              <ul className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs font-medium text-muted-foreground lg:justify-start">
                {[
                  { icon: Camera, t: "Bills read in seconds" },
                  { icon: ShieldCheck, t: "Read on your device" },
                  { icon: Smartphone, t: "Phone, tablet or computer" },
                ].map((x) => (
                  <li key={x.t} className="inline-flex items-center gap-1.5">
                    <x.icon className="h-3.5 w-3.5 text-primary" /> {x.t}
                  </li>
                ))}
              </ul>
            </div>
            <Preview />
          </div>
        </section>

        <AddWays />

        {/* Features */}
        <section className="border-t bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <h2 className="text-balance text-center text-2xl font-semibold tracking-tight sm:text-3xl">Everything you need, nothing you don&apos;t</h2>
            <p className="mx-auto mt-3 max-w-xl text-balance text-center text-muted-foreground">Powered by AI and built for everyday use on your phone, tablet and computer.</p>
            <ul className="mt-8 grid grid-cols-2 gap-3 sm:mt-10 sm:gap-4 lg:grid-cols-3">
              <li className="col-span-2 flex min-w-0 flex-col gap-3 rounded-2xl border border-violet-500/30 bg-gradient-to-br from-indigo-500/10 via-violet-500/10 to-transparent p-4 shadow-elevated sm:flex-row sm:items-center sm:gap-5 sm:p-6 lg:col-span-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-glow sm:h-12 sm:w-12">
                  <AI_FEATURE.icon className="h-5 w-5 sm:h-6 sm:w-6" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold leading-snug sm:text-base">{AI_FEATURE.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">{AI_FEATURE.text}</p>
                </div>
              </li>
              {FEATURES.map((f) => (
                <li key={f.title} className="min-w-0 rounded-2xl border bg-card p-3.5 shadow-elevated sm:p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl sm:h-10 sm:w-10 bg-primary/10 text-primary">
                    <f.icon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                  </span>
                  <h3 className="mt-3 text-sm font-semibold leading-snug sm:mt-4 sm:text-base">{f.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">{f.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Start in three steps</h2>
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.n} className="flex gap-4 rounded-2xl border bg-card p-5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-semibold text-white">
                    {s.n}
                  </span>
                  <div>
                    <h3 className="font-semibold">{s.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* FAQ (also in the structured data above) */}
        <section className="border-t" aria-labelledby="faq-title">
          <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
            <h2 id="faq-title" className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
              Frequently asked questions
            </h2>
            <div className="mt-8 divide-y rounded-2xl border bg-card">
              {faq.map((f) => (
                <details key={f.q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
                    <h3 className="text-sm font-medium sm:text-base">{f.q}</h3>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing teaser + CTA */}
        <section className="border-t">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-indigo-700 via-violet-600 to-fuchsia-600 px-5 py-10 text-center text-white shadow-xl shadow-violet-600/25 sm:px-10 sm:py-14">
              <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" aria-hidden />
              <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-amber-300/20 blur-3xl" aria-hidden />
              <h2 className="relative text-balance text-2xl font-semibold tracking-tight sm:text-4xl">Take charge of your money today</h2>
              <p className="relative mx-auto mt-3 max-w-lg text-balance text-sm text-white/85 sm:text-base">
                {offers.length > 1 ? `Simple plans, ${priceLine}.` : `One simple plan: ${priceLine}.`} {hasFree ? `Try it free for ${FREE_DAYS} days first.` : ""}
              </p>
              <ul className="relative mx-auto mt-6 grid max-w-xl gap-2 text-left text-sm sm:grid-cols-2">
                {["Add expenses from bills and statements", "Cash and bank balances", "Charts and reports", "No auto-renewal"].map((x) => (
                  <li key={x} className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" /> {x}
                  </li>
                ))}
              </ul>
              <div className="relative mt-8 grid grid-cols-2 gap-3 sm:flex sm:items-center sm:justify-center">
                <Button asChild size="lg" className="w-full bg-white px-3 text-violet-700 shadow-lg hover:bg-white/90 sm:w-auto sm:px-8">
                  <Link href="/signup">
                    <span className="sm:hidden">Sign up free</span>
                    <span className="hidden sm:inline">Create your free account</span> <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="w-full border-white/40 bg-white/10 px-3 text-white hover:bg-white/20 hover:text-white sm:w-auto sm:px-8">
                  <Link href="/pricing">See pricing</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-8 text-center sm:px-6">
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
