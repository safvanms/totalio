import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Banknote,
  Briefcase,
  Calculator,
  Camera,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Frown,
  HandCoins,
  HelpCircle,
  Home,
  IndianRupee,
  Landmark,
  Layers,
  Lock,
  Mail,
  Plus,
  Repeat,
  Search,
  ShieldCheck,
  Sparkles,
  Smartphone,
  Split,
  Wallet,
  Zap,
} from "lucide-react";
import { getCurrentUser } from "@/lib/server/auth";
import { plans as getPlans } from "@/lib/server/billing";
import { durationLabel, startingPrice, type PlanOffer } from "@/lib/plans";
import { FeatureList } from "@/components/billing/feature-list";
import { FREE_DAYS, FREE_ENTRIES, FREE_RULE, FREE_RULE_SHORT } from "@/lib/billing";
import { AppWaitlist } from "@/components/marketing/app-waitlist";
import { StatementDemo } from "@/components/marketing/statement-demo";
import { RETENTION_MONTHS } from "@/lib/dates";
import { LEGAL_LINKS, SITE } from "@/lib/site";
import { SEO_PAGES } from "@/lib/seo-pages";
import { cn } from "@/lib/utils";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { NoticeBanners } from "@/components/shared/notice-banners";
import { LandingEffects } from "@/components/marketing/landing-effects";
import { ExpensesScreen, HeroPhones, MoneyScreen, PhoneFrame, ReportsScreen, RingPhone, SpinBadge } from "@/components/marketing/landing-visuals";
import { liveNotices } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "Totalio · Money Management & Expense Tracker App" },
  description:
    "Totalio is a simple online money management and money tracking app. Track daily expenses and income, cash and every bank balance, borrowing and lending, with charts and reports, for personal or business use. Totalio Business is end-to-end encrypted. Start free.",
  alternates: { canonical: "/" },
  // Page-level openGraph replaces the root one, so the shared fields are repeated here.
  openGraph: {
    type: "website",
    siteName: "Totalio",
    locale: "en_IN",
    url: "/",
    title: "Totalio · Money Management & Expense Tracker App",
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
        ? `Yes, to start. ${FREE_RULE} For example, if you add ${FREE_ENTRIES} entries in your first week, you still have the rest of your ${FREE_DAYS} days; if ${FREE_DAYS} days pass with only 5 entries, you can keep going until you reach ${FREE_ENTRIES}. After that it's ${priceLine}, a one-time payment with no auto-renewal. Importing a bank statement needs a paid plan; everything else can be tried for free.`
        : `${SITE.name} costs ${priceLine}, a one-time payment with no auto-renewal.`,
    },
    {
      q: "Can I add expenses from a bill or a bank statement?",
      a: `Yes. Take a photo of a bill or pick an image or PDF, and ${SITE.name} fills in the amount, date and shop, as one total or item by item. On the General and Business plans you can also upload a PDF, Excel or CSV statement from your bank to add months of expenses at once. No bank login and no SMS permission: you upload a statement you downloaded yourself. On the website, bills and statements are read on your device and never uploaded.`,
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


/* ------------------------------------------------------------------ */
/* Content                                                              */
/* ------------------------------------------------------------------ */

const PROBLEMS = [
  { title: "Salary gone by the 20th", text: "Money comes in, small spends happen everywhere, and by month-end you can't say where it all went." },
  { title: "Cash and banks mixed up", text: "Some in your wallet, some in SBI, some in HDFC. Nobody knows what's really left to spend." },
  { title: "Writing every expense is tiring", text: "A notebook or a spreadsheet is slow, so most expenses never get written down at all." },
  { title: "Who owes whom?", text: "Money lent to a friend or borrowed for rent is easy to forget, until the day it isn't." },
];

const AI_FEATURE = {
  icon: Sparkles,
  title: "AI-powered insights",
  text: "Simple summaries of where your money went, early alerts on unusual spends, and tips to save more.",
};

const FEATURES = [
  { icon: Banknote, title: "Know what's left", text: "Add your salary. See what's left to spend, every day." },
  { icon: Landmark, title: "Cash and banks", text: "Cash and each bank kept apart. Pick where you paid from." },
  { icon: BarChart3, title: "Clear charts", text: "See where your money goes, month by month." },
  { icon: Calculator, title: "Your own totals", text: "Make your own, like Train + Bus + Flight = Travel." },
  { icon: HandCoins, title: "Borrowing & lending", text: "Who owes you, whom you owe, and by when." },
  { icon: FileSpreadsheet, title: "Export any time", text: "Download it all as CSV, Excel or JSON." },
];

const STEPS = [
  { title: "Create your account", text: "Sign up with email or Google in under a minute." },
  { title: "Add money and expenses", text: "Add your income, then snap bills, upload a statement or type expenses as they happen." },
  { title: "See the picture", text: "Your dashboard shows balances, top categories and trends." },
];

/** Why Totalio over the usual ways: one short line each, so it reads at a glance. */
const WHY = [
  { icon: Zap, t: "More automatic", s: "than manual expense trackers" },
  { icon: Lock, t: "More private", s: "than apps that read your SMS" },
  { icon: FileSpreadsheet, t: "Easier", s: "than a spreadsheet" },
  { icon: IndianRupee, t: "Cheaper", s: "than international budgeting apps" },
  { icon: Banknote, t: "Built for UPI", s: "and for cash too" },
];

const BAND = [
  { icon: Camera, t: "Snap a bill" },
  { icon: FileText, t: "Upload a statement" },
  { icon: Landmark, t: "Cash & every bank" },
  { icon: BarChart3, t: "Charts & reports" },
  { icon: HandCoins, t: "Borrowing & lending" },
  { icon: Lock, t: "Encrypted Business" },
  { icon: Smartphone, t: "Phone, tablet & computer" },
];

/* ------------------------------------------------------------------ */
/* Type scale and small pieces                                          */
/* ------------------------------------------------------------------ */

/** Section titles: large and tight, the second line in the brand colour. */
const H2 = "text-balance text-[36px] font-[650] leading-[1.05] tracking-[-0.05em] sm:text-[50px] lg:text-[62px]";
const LEAD = "text-[16px] leading-[1.75] text-muted-foreground sm:text-[17px]";
const CARD_TITLE = "text-[19px] font-[650] leading-snug tracking-[-0.025em]";
const CARD_TEXT = "mt-2 text-[14.5px] leading-[1.65] text-muted-foreground";
const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-6";
/** The brand gradient for the hero's second line. */
const GRADIENT_TEXT = "bg-gradient-to-r from-indigo-500 via-violet-500 to-purple-500 bg-clip-text text-transparent";

type IconType = React.ComponentType<{ className?: string }>;

/** The small label above each section title. */
function Eyebrow({ icon: Icon, children, className }: { icon: IconType; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3.5 text-[13.5px] font-semibold shadow-sm", className)}>
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Icon className="h-3.5 w-3.5" />
      </span>
      {children}
    </span>
  );
}

function SectionHead({ id, icon, eyebrow, title, accent, sub }: { id: string; icon: IconType; eyebrow: string; title: string; accent: string; sub?: string }) {
  return (
    <div data-reveal className="mx-auto max-w-3xl text-center">
      <Eyebrow icon={icon}>{eyebrow}</Eyebrow>
      <h2 id={id} className={cn(H2, "mt-5")}>
        {title} <span className="text-primary">{accent}</span>
      </h2>
      {sub && <p className={cn(LEAD, "mx-auto mt-5 max-w-xl text-balance")}>{sub}</p>}
    </div>
  );
}

/** The dark pill button with a round arrow, used under cards and panels. */
function PillLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-3 rounded-full bg-slate-900 py-1.5 pl-6 pr-1.5 text-[15px] font-semibold text-white shadow-[0_14px_30px_-12px_rgba(15,23,42,0.6)] transition hover:-translate-y-0.5 dark:bg-white dark:text-slate-900",
        className,
      )}
    >
      {children}
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 transition-transform group-hover:translate-x-0.5 dark:bg-slate-900 dark:text-white">
        <ArrowRight className="h-4 w-4" />
      </span>
    </Link>
  );
}

const delay = (i: number, step = 90) => ({ ["--reveal-delay" as string]: `${i * step}ms` });

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label={`${SITE.name} home`}>
      <BrandLogo className="h-9 w-9 lg:h-11 lg:w-11" />
      <BrandWordmark className="text-lg lg:text-[24px]" />
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                             */
/* ------------------------------------------------------------------ */

function Header() {
  return (
    <header className="sticky top-0 z-40 bg-background/70 pt-[env(safe-area-inset-top,0px)] backdrop-blur-xl">
      <div className={cn(WRAP, "flex h-16 items-center gap-3 sm:h-[76px]")}>
        <Logo />
        <nav aria-label="Sections" className="absolute left-1/2 hidden -translate-x-1/2 items-center rounded-full bg-muted/60 p-1 text-[15px] backdrop-blur lg:flex">
          {[
            ["#demo", "Demo"],
            ["#who", "Who it's for"],
            ["#features", "Features"],
            ["#pricing", "Pricing"],
            ["#faq", "FAQ"],
          ].map(([href, label]) => (
            <a key={href} href={href} className="rounded-full px-4 py-1.5 text-muted-foreground transition-colors hover:bg-card hover:text-foreground hover:shadow-sm">
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Link href="/login" className="rounded-full px-3.5 py-2 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground">
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-slate-900 px-4 py-2.5 text-[14px] font-semibold text-white shadow-lg shadow-slate-900/20 transition hover:-translate-y-px dark:bg-white dark:text-slate-900 sm:px-5"
          >
            Get started
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero({ hasFree, priceLine }: { hasFree: boolean; priceLine: string }) {
  return (
    <section className="relative overflow-hidden pt-10 sm:pt-14">
      <div className="pointer-events-none absolute -left-40 top-0 h-[34rem] w-[34rem] rounded-full bg-indigo-300/25 blur-[120px] dark:bg-indigo-500/15" aria-hidden />
      <div className="pointer-events-none absolute -right-40 top-10 h-[34rem] w-[34rem] rounded-full bg-violet-200/40 blur-[120px] dark:bg-violet-500/10" aria-hidden />
      {hasFree && (
        <SpinBadge text={`Free ${FREE_DAYS} days · No auto-renewal · Start today ·`} className="absolute right-[7%] top-10 hidden xl:block" />
      )}

      <div className={cn(WRAP, "relative text-center")}>
        <div className="landing-rise inline-flex items-center gap-3 rounded-full border bg-card/80 py-1.5 pl-1.5 pr-1.5 shadow-sm backdrop-blur">
          <span className="flex -space-x-2">
            {[
              ["A", "from-violet-300 to-purple-600"],
              ["R", "from-sky-300 to-indigo-500"],
              ["S", "from-indigo-300 to-violet-600"],
            ].map(([l, g]) => (
              <span key={l} className={cn("flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-bold text-white ring-2 ring-card", g)} aria-hidden>
                {l}
              </span>
            ))}
          </span>
          <span className="hidden text-[14px] font-medium sm:inline">For households, freelancers &amp; small businesses</span>
          <Link href="/signup" className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-[13px] font-semibold text-primary-foreground transition hover:brightness-110">
            Start free <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <h1 className="landing-rise mx-auto mt-7 max-w-4xl text-balance text-[42px] font-[550] leading-[1.06] tracking-[-0.05em] [--rise-delay:80ms] sm:text-[60px] lg:text-[68px]">
          Know where every rupee goes,
          <span className={cn(GRADIENT_TEXT, "block pb-2 font-[650]")}>without linking your bank.</span>
        </h1>
        <p className={cn(LEAD, "landing-rise mx-auto mt-5 max-w-2xl text-balance [--rise-delay:160ms]")}>
          Import a statement or scan a bill. {SITE.name} organises your spending, cash and bank balances in seconds.
        </p>
        <div className="landing-rise mt-9 flex flex-col items-center justify-center gap-3 [--rise-delay:240ms] sm:flex-row">
          <Link
            href="/signup"
            className="group inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-8 text-[16px] font-semibold text-white shadow-xl shadow-slate-900/25 transition hover:-translate-y-0.5 dark:bg-white dark:text-slate-900 sm:w-auto"
          >
            Get started free <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <Link
            href="/demo"
            className="inline-flex h-14 w-full items-center justify-center rounded-2xl border bg-card/80 px-8 text-[16px] font-semibold shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:bg-card sm:w-auto"
          >
            Try the live demo
          </Link>
        </div>
        {/* Promise strip: every claim here is explained and kept true on /security. */}
        <Link
          href="/security"
          className="landing-rise mx-auto mt-7 flex max-w-full flex-col items-center gap-1.5 text-[13.5px] font-medium transition [--rise-delay:280ms] hover:opacity-80 sm:inline-flex sm:flex-row sm:gap-4 sm:rounded-full sm:border sm:border-success/30 sm:bg-success/[0.06] sm:px-5 sm:py-2"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-success" />
            Import your bank statement.
          </span>
          <span className="inline-flex items-center gap-x-4">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-4 w-4 shrink-0 text-success" strokeWidth={3} />
              No bank login.
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-4 w-4 shrink-0 text-success" strokeWidth={3} />
              No SMS permission.
            </span>
          </span>
        </Link>
        {hasFree && (
          <p className="landing-rise mx-auto mt-4 max-w-sm text-balance text-[12.5px] text-muted-foreground [--rise-delay:300ms] sm:max-w-none">
            Free for {FREE_RULE_SHORT}. Then {priceLine}.
          </p>
        )}
        <div className="landing-rise mt-6 [--rise-delay:340ms]">
          <AppWaitlist />
        </div>
      </div>

      <div className="relative mt-14 px-5">
        <HeroPhones />
      </div>
    </section>
  );
}

/** The bold feature band that scrolls sideways over the bottom of the hero. */
function FeatureBand() {
  const row = [...BAND, ...BAND];
  return (
    <section aria-label="What Totalio does" className="relative z-10 -mt-20 bg-primary py-5 text-primary-foreground shadow-[0_24px_60px_-20px_hsl(var(--primary)/0.6)] sm:py-6">
      <div className="overflow-hidden">
        <ul className="landing-marquee flex w-max items-center">
          {row.map((b, i) => (
            <li key={i} aria-hidden={i >= BAND.length} className="flex items-center whitespace-nowrap">
              <span className="flex items-center gap-3 px-7 text-[22px] font-[650] tracking-[-0.03em] sm:text-[28px]">
                <b.icon className="h-6 w-6 opacity-90" /> {b.t}
              </span>
              <Sparkles className="h-5 w-5 text-violet-300" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A quiet strip under the band: how Totalio compares, without a big section of its own. */
function Why() {
  return (
    <section aria-labelledby="why-title" className="border-b py-10 sm:py-12">
      <div className={WRAP}>
        <h2 id="why-title" className="text-center text-[13px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Why {SITE.name}
        </h2>
        {/* Phones: one card, a row per point, each read as one sentence. Larger screens: a quiet row of columns. */}
        <ul className="mx-auto mt-5 max-w-md divide-y overflow-hidden rounded-3xl border bg-card shadow-[0_18px_40px_-28px_rgba(15,23,42,0.35)] sm:mt-6 sm:grid sm:max-w-none sm:grid-cols-3 sm:gap-x-4 sm:gap-y-6 sm:divide-y-0 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent sm:shadow-none lg:grid-cols-5">
          {WHY.map((w, i) => (
            <li key={w.t} data-reveal style={delay(i, 60)} className="flex items-center gap-3.5 px-4 py-3.5 sm:items-start sm:gap-3 sm:p-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:h-9 sm:w-9">
                <w.icon className="h-[18px] w-[18px] sm:h-4 sm:w-4" />
              </span>
              <span className="min-w-0 flex-1 text-[14.5px] leading-snug sm:text-[13px]">
                <span className="font-[650] tracking-[-0.02em] sm:block sm:text-[15px] sm:leading-tight">{w.t}</span>{" "}
                <span className="text-muted-foreground sm:mt-0.5 sm:block">{w.s}</span>
              </span>
              <Check aria-hidden className="h-4 w-4 shrink-0 text-success sm:hidden" strokeWidth={3} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Problems() {
  return (
    <section className="relative bg-gradient-to-b from-violet-50/70 via-background to-background py-20 dark:from-violet-500/[0.04] sm:py-28" aria-labelledby="problems-title">
      <div className={WRAP}>
        <SectionHead id="problems-title" icon={Frown} eyebrow="Sound familiar?" title="The money worries Totalio" accent="takes off your mind" />
        <ul className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PROBLEMS.map((p, i) => (
            <li
              key={p.title}
              data-reveal
              style={delay(i)}
              className="relative overflow-hidden rounded-3xl border bg-card p-6 shadow-[0_20px_50px_-30px_rgba(15,23,42,0.35)] transition-transform duration-300 hover:-translate-y-1"
            >
              <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-violet-400/10 blur-2xl" aria-hidden />
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/10 text-violet-500">
                  <Frown className="h-5 w-5" />
                </span>
                <span className="text-[14px] font-semibold text-violet-400/80">0{i + 1}</span>
              </div>
              <h3 className={cn(CARD_TITLE, "mt-6")}>{p.title}</h3>
              <p className={CARD_TEXT}>{p.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The three ways to add expenses: tinted cards, each with a small picture and a button. */
function AddWays() {
  const card = "relative flex flex-col rounded-[2rem] border p-3 shadow-[0_24px_60px_-36px_rgba(15,23,42,0.45)] transition duration-300 hover:-translate-y-1";
  const stage = "relative h-52 overflow-hidden rounded-[1.5rem] border bg-card/70 p-5";
  const body = "flex flex-1 flex-col px-4 pb-4 pt-6";
  return (
    <section id="add" className="relative scroll-mt-24 overflow-hidden py-20 sm:py-28" aria-labelledby="add-title">
      <div className={WRAP}>
        <SectionHead
          id="add-title"
          icon={Zap}
          eyebrow="No more typing every expense"
          title="Add expenses"
          accent="in seconds."
          sub="Take a photo of a bill, upload your bank statement, or type a few in a row. Check them, and save."
        />

        <ul className="mt-14 grid gap-5 md:grid-cols-3">
          {/* Bill */}
          <li data-reveal style={delay(0)} className={cn(card, "bg-card")}>
            <div className={stage} aria-hidden>
              <div className="mx-auto w-40 rounded-md bg-background p-3 shadow-md">
                <p className="text-center text-[9px] font-bold tracking-wide">CAFE MADRAS</p>
                {[
                  ["Masala dosa", "120"],
                  ["Filter coffee", "40"],
                  ["Idli (2)", "60"],
                ].map(([a, b]) => (
                  <p key={a} className="mt-1 flex justify-between text-[8.5px] text-muted-foreground">
                    <span>{a}</span>
                    <span>{b}</span>
                  </p>
                ))}
                <p className="mt-1.5 flex justify-between border-t border-dashed pt-1 text-[9px] font-bold">
                  <span>TOTAL</span>
                  <span>₹220</span>
                </p>
              </div>
              <span className="absolute inset-x-8 h-0.5 animate-scan rounded-full bg-emerald-500 shadow-[0_0_12px_2px_rgba(16,185,129,0.6)] motion-reduce:hidden" />
              <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-semibold text-white shadow">
                <Check className="h-3 w-3" /> ₹220 · Food
              </span>
            </div>
            <div className={body}>
              <h3 className={CARD_TITLE}>Snap a bill.</h3>
              <p className={CARD_TEXT}>Take a photo or pick a bill (image or PDF). The amount, date and shop are filled in for you, as one total or item by item.</p>
              <div className="mt-auto pt-6">
                <PillLink href="/signup">Try it free</PillLink>
              </div>
            </div>
          </li>

          {/* Statement */}
          <li data-reveal style={delay(1)} className={cn(card, "border-indigo-200/70 bg-[#eef0ff] dark:border-indigo-500/20 dark:bg-[#16163a]")}>
            <div className={cn(stage, "flex flex-col justify-center gap-1.5")} aria-hidden>
              {[
                ["Swiggy", "₹386", "2 Mar"],
                ["Uber", "₹212", "3 Mar"],
                ["Amazon", "₹1,499", "5 Mar"],
                ["Electricity", "₹940", "8 Mar"],
              ].map(([a, b, c], i) => (
                <div key={a} className="flex items-center gap-2 rounded-lg bg-background px-2.5 py-1.5 text-[10px] shadow-sm">
                  <Check className="h-3 w-3 shrink-0 text-primary" style={{ opacity: 1 - i * 0.15 }} />
                  <span className="font-medium">{a}</span>
                  <span className="rounded bg-muted px-1 text-[9px] text-muted-foreground">{c}</span>
                  <span className="ml-auto font-semibold">{b}</span>
                </div>
              ))}
              <div className="mt-0.5 flex items-center justify-between rounded-lg bg-primary px-2.5 py-1.5 text-[10px] font-semibold text-primary-foreground">
                <span>42 expenses found</span>
                <span>Add all</span>
              </div>
            </div>
            <div className={body}>
              <h3 className={CARD_TITLE}>Upload your bank statement.</h3>
              <p className={CARD_TEXT}>Add a PDF, Excel or CSV statement from your bank and bring in months of spending and money in at once. Even password-protected PDFs.</p>
              <p className="mt-2 text-[12.5px] font-semibold text-primary">On the General and Business plans.</p>
              <div className="mt-auto pt-6">
                <PillLink href="/pricing">See the plans</PillLink>
              </div>
            </div>
          </li>

          {/* Type */}
          <li data-reveal style={delay(2)} className={cn(card, "border-violet-200/70 bg-[#f4efff] dark:border-violet-500/20 dark:bg-[#1d1838]")}>
            <div className={cn(stage, "flex flex-col justify-center gap-1.5")} aria-hidden>
              {[
                ["Groceries", "Cash", "₹640"],
                ["Auto", "SBI", "₹80"],
                ["Movie", "HDFC", "₹450"],
              ].map(([a, w, b]) => (
                <div key={a} className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-[10px]">
                  <span className="flex-1 font-medium">{a}</span>
                  <span className="rounded bg-muted px-1 text-[9px] text-muted-foreground">{w}</span>
                  <span className="font-semibold">{b}</span>
                </div>
              ))}
              <div className="mt-1 rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 py-1.5 text-center text-[10px] font-semibold text-white">Add 3 expenses</div>
            </div>
            <div className={body}>
              <h3 className={CARD_TITLE}>Or type a few at once.</h3>
              <p className={CARD_TEXT}>Add several expenses in one go, each with its own category and where you paid from: cash or a bank. Split one bill across categories too.</p>
              <div className="mt-auto pt-6">
                <PillLink href="/signup">Start adding</PillLink>
              </div>
            </div>
          </li>
        </ul>

        <p data-reveal className="mx-auto mt-10 flex max-w-xl items-start justify-center gap-2 text-balance text-center text-[14px] text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <span>
            No bank login. No SMS permission. On the website, bills and statements are read right on your device and never uploaded.{" "}
            <Link href="/security" className="font-medium text-primary underline-offset-4 hover:underline">
              How we protect your data
            </Link>
          </span>
        </p>
      </div>
    </section>
  );
}

const PARTS = [
  {
    tag: "Money in",
    icon: ArrowDownLeft,
    title: "Every penny, in its place.",
    text: "Add your salary and other income to cash in hand or to any bank: SBI, HDFC, ICICI and more. Once, every month or every year.",
    rows: [
      { icon: Wallet, t: "Cash in hand and every bank, kept apart" },
      { icon: Repeat, t: "Once, every month or every year" },
      { icon: Landmark, t: "Pick where each expense was paid from" },
    ],
    cta: { href: "/signup", label: "Start free" },
    note: "Money in. All sorted.",
    screen: "money",
    bg: "bg-card",
    chip: "bg-primary",
  },
  {
    tag: "Money out",
    icon: ArrowUpRight,
    title: "Find any expense.",
    text: "See your spending by category, or open History and filter by date, category or amount. Every entry says where it was paid from.",
    rows: [
      { icon: Search, t: "Search and filter your whole history" },
      { icon: Layers, t: "By category, or by ledger in Business" },
      { icon: Split, t: "Split one bill across categories" },
    ],
    cta: { href: "#how", label: "See how it works" },
    note: "Spent where? Now you know.",
    screen: "expenses",
    bg: "bg-[#eef0ff] dark:bg-[#15153a]",
    chip: "bg-violet-500",
  },
  {
    tag: "The big picture",
    icon: BarChart3,
    title: "Charts that explain themselves.",
    text: "Your dashboard and reports show balances, top categories and monthly trends. Build your own totals with formulas, and export anything.",
    rows: [
      { icon: BarChart3, t: "Dashboard, reports and trends" },
      { icon: Calculator, t: "Formulas, like Train + Bus + Flight" },
      { icon: Download, t: "Export as CSV, Excel or PDF" },
    ],
    cta: { href: "/pricing", label: "Find your plan" },
    note: "A clear picture, every month.",
    screen: "reports",
    bg: "bg-[#f4efff] dark:bg-[#1c1735]",
    chip: "bg-slate-900 dark:bg-white dark:text-slate-900",
  },
] as const;

/** Three panels that stack on top of each other as you scroll. */
function Parts() {
  return (
    <section className="relative py-20 sm:py-28" aria-labelledby="parts-title">
      <div className={WRAP}>
        <SectionHead
          id="parts-title"
          icon={Clock}
          eyebrow="From payday to month-end"
          title="Three parts of your money."
          accent="One app that gets it."
          sub="Scroll through a simpler month."
        />
      </div>
      <div className="mx-auto mt-14 w-full max-w-[90rem] space-y-6 px-3 sm:px-5">
        {PARTS.map((p, i) => {
          const flip = i % 2 === 1;
          return (
            <article key={p.tag} className={cn("rounded-[2.5rem] border shadow-[0_-20px_60px_-40px_rgba(15,23,42,0.35)] lg:sticky lg:top-[92px]", p.bg)}>
              <div className={cn(WRAP, "grid items-center gap-6 py-14 lg:min-h-[640px] lg:grid-cols-2 lg:gap-10 lg:py-10")}>
                <div className={cn(flip && "lg:order-2")}>
                  <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-[13.5px] font-semibold shadow-sm">
                    <p.icon className="h-4 w-4 text-primary" /> {p.tag}
                  </span>
                  <p className="mt-5 select-none text-[88px] font-[700] leading-none tracking-[-0.07em] text-foreground/10 sm:text-[104px]" aria-hidden>
                    0{i + 1}
                  </p>
                  <h3 className="mt-2 text-balance text-[34px] font-[650] leading-[1.05] tracking-[-0.05em] sm:text-[48px] lg:text-[56px]">{p.title}</h3>
                  <p className={cn(LEAD, "mt-5 max-w-lg")}>{p.text}</p>
                  <ul className="mt-7 max-w-md space-y-2.5">
                    {p.rows.map((r) => (
                      <li key={r.t} className="flex items-center gap-3 rounded-2xl bg-card/80 p-2 pr-4 text-[15px] font-medium shadow-sm ring-1 ring-border/60 backdrop-blur">
                        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white", p.chip)}>
                          <r.icon className="h-4 w-4" />
                        </span>
                        {r.t}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-8">
                    <PillLink href={p.cta.href}>{p.cta.label}</PillLink>
                  </div>
                </div>
                <div className={cn("hidden sm:block", flip && "lg:order-1")}>
                  <RingPhone
                    flip={flip}
                    note={p.note}
                    screen={p.screen === "money" ? <MoneyScreen /> : p.screen === "expenses" ? <ExpensesScreen /> : <ReportsScreen />}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** Three audiences, each its own section with an anchor: /#personal, /#freelancer, /#business. */
function ForWho() {
  const audiences = [
    {
      id: "personal",
      label: "Personal",
      title: "For you and your family",
      text: "Salary comes in, bills go out. See what's left for the month in cash and in every bank, without spreadsheets.",
      plan: `${SITE.name} General`,
      icon: Home,
      points: ["See what's left to spend after every expense", "Cash in hand and each bank (SBI, HDFC…) kept apart", "Your own totals, like Train + Bus + Flight = Travel", "Money lent to and borrowed from family and friends"],
      cta: { href: "/signup", label: "Start free" },
      tone: "from-indigo-500 to-violet-600",
    },
    {
      id: "freelancer",
      label: "Freelancer",
      title: "For freelancers and consultants",
      text: "Client payments arrive at odd times. Keep work and personal money in one place but clearly apart, and know who still has to pay you.",
      plan: `${SITE.name} General`,
      icon: Zap,
      points: ["Record each client payment as money in", "Separate categories for work and personal spending", "Track who still owes you, and by when", "Export to Excel or CSV for your CA at tax time"],
      cta: { href: "/signup", label: "Start free" },
      tone: "from-sky-500 to-indigo-600",
    },
    {
      id: "business",
      label: "Business",
      title: "For shops and small businesses",
      text: "Run your shop's money in ledgers and groups, end-to-end encrypted so that not even Totalio can read your numbers.",
      plan: `${SITE.name} Business`,
      icon: Briefcase,
      points: ["Ledgers and groups for your business", "End-to-end encrypted: not even Totalio can read it", "Business income, expenses and balances", "Reports for every ledger"],
      cta: { href: "/pricing", label: "See Business pricing" },
      tone: "from-violet-500 to-purple-600",
    },
  ];
  return (
    <section id="who" className="landing-dots relative scroll-mt-24 overflow-hidden border-y bg-muted/30 py-20 sm:py-28" aria-labelledby="who-title">
      <div className={cn(WRAP, "relative")}>
        <div data-reveal className="mx-auto max-w-3xl text-center">
          <span className="rounded-full bg-card px-3.5 py-1.5 text-[14px] font-semibold shadow-sm">Made for you</span>
          <h2 id="who-title" className={cn(H2, "mt-5")}>
            Personal, freelance or business, <span className="text-primary">it fits the way you work.</span>
          </h2>
          <nav aria-label="Who it's for" className="mt-7 inline-flex rounded-full border bg-card p-1 text-[14px] font-medium shadow-sm">
            {audiences.map((a) => (
              <a key={a.id} href={`#${a.id}`} className="rounded-full px-4 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                {a.label}
              </a>
            ))}
          </nav>
        </div>
        <div className="mx-auto mt-14 max-w-5xl space-y-6">
          {audiences.map((a, i) => (
            <article
              key={a.id}
              id={a.id}
              data-reveal
              style={delay(i, 120)}
              aria-labelledby={`${a.id}-title`}
              className="grid scroll-mt-28 gap-6 rounded-[2rem] border bg-card p-7 shadow-[0_30px_70px_-40px_rgba(15,23,42,0.45)] sm:p-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center"
            >
              <div>
                <div className="flex items-center gap-3">
                  <span className={cn("flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg", a.tone)}>
                    <a.icon className="h-6 w-6" />
                  </span>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-[12.5px] font-semibold text-primary">{a.label}</span>
                </div>
                <h3 id={`${a.id}-title`} className="mt-5 text-[26px] font-[650] leading-tight tracking-[-0.035em]">
                  {a.title}
                </h3>
                <p className={CARD_TEXT}>{a.text}</p>
                <p className="mt-4 text-[13.5px] text-muted-foreground">
                  Best plan: <span className="font-semibold text-foreground">{a.plan}</span>
                </p>
                <div className="mt-6">
                  <PillLink href={a.cta.href}>{a.cta.label}</PillLink>
                </div>
              </div>
              <ul className="space-y-2.5">
                {a.points.map((x) => (
                  <li key={x} className="flex items-start gap-2.5 rounded-xl border bg-background/60 px-3.5 py-3 text-[14.5px]">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {x}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-24 py-20 sm:py-28" aria-labelledby="features-title">
      <div className={WRAP}>
        <SectionHead
          id="features-title"
          icon={Wallet}
          eyebrow="What you get"
          title="Money management"
          accent={`with ${SITE.name}.`}
          sub="Everything you need, nothing you don't. Powered by AI and built for everyday use on your phone, tablet and computer."
        />
        <ul className="mt-14 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          <li
            data-reveal
            className="relative col-span-2 flex flex-col gap-4 overflow-hidden rounded-3xl border border-violet-500/30 bg-gradient-to-br from-indigo-500/10 via-violet-500/10 to-purple-400/10 p-6 sm:flex-row sm:items-center sm:gap-6 sm:p-7 lg:col-span-3"
          >
            <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-violet-500/20 blur-3xl" aria-hidden />
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-glow">
              <AI_FEATURE.icon className="h-6 w-6" />
            </span>
            <div className="relative min-w-0">
              <h3 className={CARD_TITLE}>{AI_FEATURE.title}</h3>
              <p className={cn(CARD_TEXT, "mt-1.5")}>{AI_FEATURE.text}</p>
            </div>
          </li>
          {FEATURES.map((f, i) => (
            <li key={f.title} data-reveal style={delay(i % 3)} className="group rounded-3xl border bg-card p-4 transition duration-300 hover:-translate-y-1 hover:shadow-elevated-hover sm:p-7">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary sm:h-11 sm:w-11 text-primary-foreground shadow-lg shadow-primary/30 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className={cn(CARD_TITLE, "mt-4 text-[16px] sm:mt-5 sm:text-[19px]")}>{f.title}</h3>
              <p className={cn(CARD_TEXT, "text-[13px] leading-[1.55] sm:text-[14.5px] sm:leading-[1.65]")}>{f.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Steps() {
  return (
    <section id="how" className="scroll-mt-24 border-t bg-muted/30 py-20 sm:py-28" aria-labelledby="how-title">
      <div className={WRAP}>
        <SectionHead id="how-title" icon={Clock} eyebrow="Start in minutes" title="How to" accent="get started." />
        <ol className="mt-14 grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} data-reveal style={delay(i, 120)} className="relative overflow-hidden rounded-3xl border bg-card p-6 transition duration-300 hover:-translate-y-1 hover:shadow-elevated-hover sm:p-7">
              <span className="pointer-events-none absolute right-5 top-3 select-none text-[64px] font-[700] leading-none tracking-[-0.06em] text-primary/10" aria-hidden>
                0{i + 1}
              </span>
              <h3 className={cn(CARD_TITLE, "relative pr-16")}>{s.title}</h3>
              <p className={cn(CARD_TEXT, "relative")}>{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Plans and prices, read from the same plan list as /pricing. */
function Pricing({ offers, hasFree }: { offers: PlanOffer[]; hasFree: boolean }) {
  const cards = offers.length + (hasFree ? 1 : 0);
  return (
    <section id="pricing" className="relative scroll-mt-24 overflow-hidden border-t py-20 sm:py-28" aria-labelledby="pricing-title">
      <div className="pointer-events-none absolute inset-x-0 top-24 mx-auto h-72 max-w-3xl rounded-full bg-primary/15 blur-3xl" aria-hidden />
      <div className={cn(WRAP, "relative")}>
        <div data-reveal className="mx-auto max-w-3xl text-center">
          <Eyebrow icon={Sparkles}>Pricing</Eyebrow>
          <h2 id="pricing-title" className={cn(H2, "mt-5")}>
            {hasFree ? "Free to start." : "Simple, honest pricing."}
            <span className={cn(GRADIENT_TEXT, "block pb-1")}>Plans that grow with you.</span>
          </h2>
          <p className={cn(LEAD, "mx-auto mt-5 max-w-xl text-balance")}>
            {hasFree
              ? `Start free: ${FREE_RULE_SHORT}. Not for you? Simply don't pay; nothing is ever charged automatically.`
              : "Pay once for the period you choose. No auto-renewal, no hidden charges."}
          </p>
        </div>

        <div
          className={cn(
            "mx-auto mt-14 grid items-stretch gap-8 md:gap-5",
            cards <= 1 && "max-w-md",
            cards === 2 && "max-w-3xl md:grid-cols-2",
            cards >= 3 && "md:grid-cols-2 lg:grid-cols-3",
          )}
        >
          {hasFree && (
            <div data-reveal className="flex flex-col rounded-3xl border bg-card p-6 transition duration-300 hover:-translate-y-1 hover:shadow-elevated-hover sm:p-7">
              <p className={CARD_TITLE}>Free</p>
              <p className="mt-0.5 text-sm text-muted-foreground">Try it before you pay</p>
              <PlanPrice label="₹0" period={`${FREE_DAYS} days + ${FREE_ENTRIES} entries`} />
              <p className="mt-2 text-xs text-muted-foreground">No card needed. Nothing is charged automatically.</p>
              <hr className="my-6 border-border/70" />
              <FeatureList features={[`${FREE_DAYS} days and ${FREE_ENTRIES} entries, whichever comes last`, "Every General feature except bank-statement import", "Your data stays when you upgrade"]} />
              <Link
                href="/signup"
                className="mt-auto flex min-h-12 items-center justify-center rounded-full border px-5 text-[15px] font-semibold transition-colors hover:bg-muted"
              >
                Start free
              </Link>
            </div>
          )}
          {offers.map((o, i) => {
            const business = o.tier === "business";
            const popular = o.highlight && !business;
            return (
              <div
                key={o.id}
                data-reveal
                style={delay(i + 1)}
                className={cn(
                  "relative flex rounded-3xl transition duration-300 hover:-translate-y-1",
                  business && "bg-gradient-to-br from-violet-500 via-indigo-500 to-fuchsia-500 p-px shadow-[0_20px_60px_-20px_rgba(124,50,249,0.55)]",
                  cards % 2 === 1 && i === offers.length - 1 && cards > 1 && "md:col-span-2 lg:col-span-1",
                )}
              >
                {(popular || business) && (
                  <span
                    className={cn(
                      "absolute -top-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold shadow-md",
                      business ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white" : "bg-primary text-primary-foreground",
                    )}
                  >
                    {business ? <ShieldCheck className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                    {business ? "End-to-end encrypted" : "Most popular"}
                  </span>
                )}
                <div
                  className={cn(
                    "relative flex flex-1 flex-col overflow-hidden rounded-3xl bg-card p-6 sm:p-7",
                    !business && "border",
                    popular && "border-primary/50 shadow-glow",
                  )}
                >
                  {business && <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-primary/25 blur-3xl" aria-hidden />}
                  <div className="relative flex flex-1 flex-col">
                    <p className={CARD_TITLE}>{business ? `${SITE.name} Business` : o.name}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{o.tagline}</p>
                    <PlanPrice label={o.label} period={o.period} />
                    <p className="mt-2 text-xs text-muted-foreground">{durationLabel(o.months)} of access per payment · No auto-renewal</p>
                    <hr className="my-6 border-border/70" />
                    <FeatureList features={o.features} visible={4} />
                    <Link
                      href="/signup"
                      className={cn(
                        "group mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition hover:opacity-95",
                        business ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white" : "bg-primary text-primary-foreground",
                      )}
                    >
                      Get started with {o.name}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <Compare offers={offers} hasFree={hasFree} />

        <p data-reveal className="mt-10 text-center text-[14px] text-muted-foreground">
          Payments by Razorpay: UPI, cards &amp; net banking.{" "}
          <Link href="/pricing" className="font-medium text-primary hover:underline">
            Full pricing details
          </Link>
        </p>
      </div>
    </section>
  );
}

function PlanPrice({ label, period }: { label: string; period: string }) {
  return (
    <p className="mt-6 flex items-baseline gap-1.5">
      <span className="text-[44px] font-[650] leading-none tracking-[-0.04em]">{label}</span>
      <span className="text-sm text-muted-foreground">/ {period}</span>
    </p>
  );
}

function Faq({ faq }: { faq: { q: string; a: string }[] }) {
  return (
    <section id="faq" className="scroll-mt-24 pb-12 pt-20 sm:pb-16 sm:pt-28" aria-labelledby="faq-title">
      <div className="mx-auto w-full max-w-3xl px-5 sm:px-6">
        <div data-reveal>
          <Eyebrow icon={HelpCircle}>FAQ</Eyebrow>
          <h2 id="faq-title" className="mt-5 text-[30px] font-[700] leading-[1.15] tracking-[-0.035em] sm:text-[36px]">
            Questions about {SITE.name}
          </h2>
        </div>
        <div className="mt-8 border-t">
          {faq.map((f, i) => (
            <details key={f.q} data-reveal style={delay(i, 50)} className="group border-b [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6">
                <h3 className="text-[16px] font-semibold tracking-[-0.01em] sm:text-[17px]">{f.q}</h3>
                <Plus className="h-5 w-5 shrink-0 text-primary transition-transform duration-300 group-open:rotate-45" aria-hidden />
              </summary>
              <p className="-mt-2 pb-6 pr-10 text-[15px] leading-[1.75] text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Cta({ offers, priceLine, hasFree }: { offers: number; priceLine: string; hasFree: boolean }) {
  return (
    <section className="pb-10 sm:pb-14">
      <div className={WRAP}>
        <div
          data-reveal
          className="relative overflow-hidden rounded-[2.5rem] border bg-gradient-to-br from-violet-200 via-indigo-100 to-purple-200 px-6 py-14 dark:from-violet-950 dark:via-indigo-950 dark:to-purple-950 sm:px-12 lg:grid lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-8 lg:py-0 lg:pl-16"
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-50 [background-image:linear-gradient(to_right,rgba(255,255,255,0.35)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.35)_1px,transparent_1px)] [background-size:32px_32px] dark:opacity-10"
            aria-hidden
          />
          <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-indigo-500/40 blur-[100px]" aria-hidden />
          <div className="pointer-events-none absolute -right-20 -top-20 h-96 w-96 rounded-full bg-purple-400/40 blur-[100px]" aria-hidden />

          <div className="relative text-center lg:py-20 lg:text-left">
            <h2 className="text-balance text-[38px] font-[650] leading-[1.03] tracking-[-0.05em] text-slate-900 dark:text-white sm:text-[54px] lg:text-[64px]">
              Take charge of your money today.
            </h2>
            <p className="mx-auto mt-5 max-w-lg text-balance text-[16px] leading-[1.7] text-slate-700 dark:text-white/80 sm:text-[17px] lg:mx-0">
              {offers > 1 ? `Simple plans, ${priceLine}.` : `One simple plan: ${priceLine}.`} {hasFree ? `Try it free first: ${FREE_RULE_SHORT}.` : ""}
            </p>
            <ul className="mx-auto mt-6 grid max-w-lg gap-2.5 text-left text-[15px] text-slate-800 dark:text-white/90 sm:grid-cols-2 lg:mx-0">
              {["Add expenses from bills and statements", "Cash and bank balances", "Charts and reports", "No auto-renewal"].map((x) => (
                <li key={x} className="flex gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-emerald-600 dark:bg-white/10 dark:text-emerald-300">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  {x}
                </li>
              ))}
            </ul>
            <div className="mt-9 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <PillLink href="/signup">Create your free account</PillLink>
              <Link
                href="/pricing"
                className="inline-flex h-12 items-center justify-center rounded-full border border-slate-900/10 bg-white/60 px-6 text-[15px] font-semibold text-slate-900 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/80 dark:border-white/15 dark:bg-white/10 dark:text-white"
              >
                See pricing
              </Link>
            </div>
          </div>
          <div className="relative hidden translate-y-16 lg:block">
            <PhoneFrame className="mx-auto h-[470px] w-[270px]">
              <MoneyScreen />
            </PhoneFrame>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const col = "text-[12px] font-semibold uppercase tracking-[0.16em] text-indigo-300";
  const link = "text-[14px] text-white/65 transition-colors hover:text-white";
  return (
    <footer className="bg-[#0e0f26] text-white">
      <div className={cn(WRAP, "pt-14")}>
        <div className="flex flex-col gap-6 border-b border-white/10 pb-12 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 -rotate-6 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-600 shadow-lg shadow-violet-900/50">
              <Wallet className="h-7 w-7" />
            </span>
            <p className="text-[24px] font-[650] leading-tight tracking-[-0.03em] sm:text-[28px]">
              Every penny, totalled.
              <br />
              <span className="text-white/55">Every month, a little clearer.</span>
            </p>
          </div>
          <a
            href={`mailto:${SITE.email}`}
            className="inline-flex items-center gap-2 self-start rounded-full border border-white/15 px-5 py-3 text-[14px] font-medium transition-colors hover:bg-white/10 sm:self-auto"
          >
            <Mail className="h-4 w-4" /> Write to us <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>

        <div className="grid gap-10 pt-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandLogo className="h-9 w-9" />
              <span className="text-[22px] font-semibold tracking-tight">{SITE.name}</span>
            </div>
            <p className="mt-4 max-w-xs text-[14px] leading-[1.75] text-white/65">
              Expenses, income, cash and every bank.
              <br />
              For you, your home and your business.
            </p>
            <a href={`mailto:${SITE.email}`} className="mt-4 inline-block text-[13px] font-medium text-white/90 hover:underline">
              {SITE.email}
            </a>
          </div>
          <nav aria-label="Product">
            <p className={col}>Product</p>
            <ul className="mt-5 space-y-3">
              {[
                ["/signup", "Create an account"],
                ["/login", "Log in"],
                ["/pricing", "Plans & pricing"],
                ["#features", "Features"],
                ["#faq", "FAQ"],
              ].map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className={link}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Topics">
            <p className={col}>Use it for</p>
            <ul className="mt-5 space-y-3">
              {SEO_PAGES.map((p) => (
                <li key={p.path}>
                  <Link href={p.path} className={link}>
                    {p.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Policies">
            <p className={col}>Support</p>
            <ul className="mt-5 space-y-3">
              {LEGAL_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={link}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>

      {/* Giant wordmark: each letter rises from behind the rule below, one after another. */}
      <div className={cn(WRAP, "mt-8")}>
        <div data-reveal="repeat" className="landing-wordmark overflow-hidden" aria-hidden="true">
          <p className="flex select-none justify-center text-[clamp(96px,23vw,310px)] font-[700] leading-[0.8]">
            {SITE.name.split("").map((ch, i) => (
              <span
                key={i}
                className={cn(
                  "landing-wordmark-letter bg-gradient-to-b bg-clip-text pb-[0.04em] pr-[0.1em] text-transparent",
                  // Tight spacing via margin, not letter-spacing, so the padded fill box
                  // always covers the whole glyph (letter-spacing clipped the last "o").
                  i < SITE.name.length - 1 && "-mr-[0.165em]",
                  // "Total" in white, "io" in the brand indigo, as in the logo.
                  i < SITE.name.length - 2
                    ? "from-white via-white/90 to-white/45"
                    : "from-indigo-300 via-indigo-400 to-violet-600/70",
                )}
                style={{ "--i": i } as React.CSSProperties}
              >
                {ch}
              </span>
            ))}
          </p>
        </div>
      </div>
      <div className={WRAP}>
        <div className="flex flex-col gap-2 border-t border-white/10 py-6 text-[13px] text-white/45 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE.name}. All rights reserved.
          </p>
          <p>Every penny, totalled.</p>
        </div>
      </div>
    </footer>
  );
}

/** The 30-second statement import, and which statements it can read. */
function DemoSection() {
  const formats = [
    { icon: FileText, title: "PDF", text: "Downloaded from net banking or your bank's app, including password-protected PDFs." },
    { icon: FileSpreadsheet, title: "Excel", text: ".xlsx files, and the “.xls” downloads most net-banking sites give you." },
    { icon: FileSpreadsheet, title: "CSV", text: "Comma- or tab-separated exports from any bank." },
  ];
  return (
    <section id="demo" className="relative scroll-mt-24 py-20 sm:py-28" aria-labelledby="demo-title">
      <div className={WRAP}>
        <SectionHead
          id="demo-title"
          icon={FileText}
          eyebrow="30-second demo"
          title="From bank statement to balances,"
          accent="in 30 seconds."
          sub="Watch an import, step by step. No bank login, no SMS access: just the statement you download yourself."
        />
        <div data-reveal className="mt-14">
          <StatementDemo />
        </div>
        <div data-reveal className="mt-8 text-center">
          <PillLink href="/demo">Open the live demo, no sign-up</PillLink>
        </div>

        {/* Supported banks and formats */}
        <div id="banks" data-reveal className="mt-20 scroll-mt-24 rounded-[2rem] border bg-muted/30 p-7 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <div>
              <h3 className="text-[26px] font-[650] leading-tight tracking-[-0.035em]">Works with your bank&apos;s statement</h3>
              <p className={CARD_TEXT}>
                {SITE.name} reads the transactions table, so it isn&apos;t tied to one bank. It needs columns like <strong className="text-foreground">Date</strong>,{" "}
                <strong className="text-foreground">Narration</strong>, <strong className="text-foreground">Withdrawal / Deposit</strong> (or Debit / Credit, or one
                Amount column with Dr / Cr) and, ideally, <strong className="text-foreground">Balance</strong>, which every row is checked against.
              </p>
              <p className={CARD_TEXT}>
                Tested with SBI and HDFC statement layouts. Statements from other Indian banks with these columns are read the same way.
              </p>
              <p className="mt-4 text-[13.5px] text-muted-foreground">
                Not supported: photos or scans of statements, and very old Excel files (save them as .xlsx or CSV). Statement doesn&apos;t read?{" "}
                <a href={`mailto:${SITE.email}?subject=Statement%20format`} className="font-medium text-primary hover:underline">
                  Tell us your bank
                </a>
                .
              </p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {formats.map((x) => (
                <li key={x.title} className="rounded-2xl border bg-card p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <x.icon className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-[16px] font-semibold">{x.title}</p>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{x.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Every plan side by side. Rows are limited to what the app does today; Business rows only when it's on sale. */
function Compare({ offers, hasFree }: { offers: PlanOffer[]; hasFree: boolean }) {
  const cols = [
    ...(hasFree ? [{ id: "free", name: "Free", tier: "free" as const }] : []),
    ...offers.map((o) => ({ id: o.id, name: o.tier === "business" ? `${SITE.name} Business` : o.name, tier: o.tier })),
  ];
  const hasBusiness = offers.some((o) => o.tier === "business");
  const yes = "yes" as const;
  const no = "no" as const;
  type Cell = typeof yes | typeof no | string;
  const all = (v: Cell) => cols.map(() => v);
  const rows: { label: string; cells: Cell[] }[] = [
    { label: "Price", cells: cols.map((c) => (c.tier === "free" ? "₹0" : `${offers.find((o) => o.id === c.id)!.label} / ${offers.find((o) => o.id === c.id)!.period}`)) },
    { label: "How long", cells: cols.map((c) => (c.tier === "free" ? FREE_RULE_SHORT : `${durationLabel(offers.find((o) => o.id === c.id)!.months)} per payment`)) },
    { label: "Auto-renewal", cells: all("Never") },
    { label: "Expenses, income and categories", cells: all(yes) },
    { label: "Cash in hand and every bank", cells: all(yes) },
    { label: "Snap a bill (read on your device)", cells: all(yes) },
    { label: "Import bank statements", cells: cols.map((c) => (c.tier === "free" ? no : yes)) },
    { label: "Formula categories", cells: all(yes) },
    { label: "Borrowing & lending", cells: all(yes) },
    { label: "Charts, reports and exports", cells: all(yes) },
    { label: "History kept", cells: all(`${RETENTION_MONTHS} months`) },
    ...(hasBusiness
      ? [
          { label: "Ledgers and groups for business", cells: cols.map((c) => (c.tier === "business" ? yes : no)) },
          { label: "End-to-end encryption", cells: cols.map((c) => (c.tier === "business" ? yes : no)) },
        ]
      : []),
  ];
  return (
    <div data-reveal className="mx-auto mt-16 max-w-4xl">
      <h3 id="compare" className="scroll-mt-24 text-center text-[24px] font-[650] tracking-[-0.03em]">
        Compare the plans
      </h3>
      <div className="mt-6 overflow-x-auto rounded-3xl border bg-card">
        <table className="w-full min-w-[520px] text-[14px]">
          <caption className="sr-only">What each plan includes</caption>
          <thead>
            <tr className="border-b bg-muted/40">
              <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
                Feature
              </th>
              {cols.map((c) => (
                <th key={c.id} scope="col" className="px-4 py-3 text-center font-semibold">
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  {r.label}
                </th>
                {r.cells.map((v, i) => (
                  <td key={cols[i].id} className="px-4 py-3 text-center">
                    {v === yes ? (
                      <Check className="mx-auto h-4 w-4 text-success" strokeWidth={3} aria-label="Included" />
                    ) : v === no ? (
                      <span className="text-muted-foreground" aria-label="Not included">
                        –
                      </span>
                    ) : (
                      <span className="text-[13px]">{v}</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasBusiness && (
        <p className="mt-3 text-center text-[13px] text-muted-foreground">
          See every Business feature on the{" "}
          <Link href="/pricing" className="font-medium text-primary hover:underline">
            pricing page
          </Link>
          .
        </p>
      )}
    </div>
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
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <script
        type="application/ld+json"
        // "<" is escaped so the JSON can never close the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(offers, faq)).replace(/</g, "\\u003c") }}
      />
      <LandingEffects />
      <NoticeBanners notices={notices} />
      <Header />
      <main className="flex-1">
        <Hero hasFree={hasFree} priceLine={priceLine} />
        <FeatureBand />
        <Why />
        <DemoSection />
        <Problems />
        <AddWays />
        <Parts />
        <ForWho />
        <Features />
        <Steps />
        <Pricing offers={offers} hasFree={hasFree} />
        <Faq faq={faq} />
        <Cta offers={offers.length} priceLine={priceLine} hasFree={hasFree} />
      </main>
      <Footer />
    </div>
  );
}
