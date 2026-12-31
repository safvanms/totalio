"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Banknote, BarChart3, BookUser, ChevronsLeft, Ellipsis, FileText, FlaskConical, LayoutDashboard, PiggyBank, Plus, Receipt, ReceiptText, Settings, Shapes, Sigma, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/overlays";
import { UserMenu } from "./user-menu";
import { useUiStore } from "@/stores/ui-store";
import { useDialogs } from "@/stores/dialog-store";
import { useAddExpenses } from "@/hooks/use-add-expenses";
import { useCategories } from "@/hooks/use-data";
import { useNavStore } from "@/stores/nav-store";
import { GlobalDialogs } from "./global-dialogs";
import { useUser } from "@/components/auth/user-context";
import { errorMessage } from "@/lib/api-client";
import { Paywall, PlanBanner, useLocked, usePlan } from "@/components/billing/billing";
import { exitDemo } from "./demo";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { BusinessBadge } from "@/components/billing/business-badge";
import { useTerms, type Terms } from "@/hooks/use-terms";
import { VaultGate, VaultHeaderMark, useVaultReady } from "@/components/vault/vault-gate";
import { NoticeBanners } from "@/components/shared/notice-banners";
import { ServerStatusBanner } from "@/components/shared/server-status-banner";
import type { PublicNotice } from "@/lib/notices";
import { PageSkeleton, type PageSkeletonKind } from "@/components/shared/page-skeleton";
import { WelcomeLoader } from "@/components/shared/welcome-loader";

type NavItem = { href: string; label: string; short?: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", short: "Dashboard", icon: LayoutDashboard },
  { href: "/cash", label: "Account", short: "Account", icon: Banknote },
  { href: "/budgets", label: "Budgets", icon: PiggyBank },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/categories", label: "Categories", icon: Shapes },
  { href: "/credit-book", label: "Credit Book", icon: BookUser },
  { href: "/invoices", label: "Tax invoices", short: "Invoices", icon: ReceiptText },
  { href: "/bills", label: "Bills", short: "Bills", icon: FileText },
  { href: "/income-expense", label: "Income & Expense", short: "Income", icon: ArrowLeftRight },
  { href: "/formula-builder", label: "Formula Builder", icon: Sigma },
  { href: "/reports", label: "Reports & Analytics", short: "Reports", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

/** A nav item's label in the plan's wording (Business: Ledgers, Group Builder). */
function navLabel(n: NavItem, t: Terms, short = false): string {
  if (n.href === "/categories") return t.Categories;
  if (n.href === "/formula-builder") return t.builder;
  return short ? (n.short ?? n.label) : n.label;
}

/** Phones/tablets: four tabs, then "More" (/more) for everything else. */
const TABS = ["/dashboard", "/cash", "/expenses", "/categories"].map((h) => NAV.find((n) => n.href === h)!);

/**
 * Loads every page of the app in the background once the current page is idle,
 * so tapping a tab switches immediately (its skeleton shows while its data loads)
 * instead of first waiting for the server. Repeats every few minutes to stay fresh.
 */
function PrefetchRoutes() {
  const router = useRouter();
  useEffect(() => {
    const run = () => [...NAV.map((n) => n.href), "/more"].forEach((h) => router.prefetch(h));
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const first = w.requestIdleCallback ? w.requestIdleCallback(run) : window.setTimeout(run, 1200);
    const again = window.setInterval(run, 150_000);
    return () => {
      window.clearInterval(again);
      if (!w.requestIdleCallback) window.clearTimeout(first);
    };
  }, [router]);
  return null;
}

const matches = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/** Active = the page just tapped (instantly), otherwise the current page. */
function useActive() {
  const pathname = usePathname();
  const pending = useNavStore((s) => s.pending);
  const current = pending?.split("#")[0] ?? pathname;
  return (href: string) => matches(current, href);
}

/** The loading screen for each page, shown the moment its link is clicked. */
const SKELETONS: [string, PageSkeletonKind][] = [
  ["/dashboard", "dashboard"],
  ["/cash", "cash"],
  ["/expenses", "list"],
  ["/categories", "cards"],
  ["/budgets", "cards"],
  ["/credit-book", "cash"],
  ["/invoices", "list"],
  ["/bills", "list"],
  ["/income-expense", "reports"],
  ["/formula-builder", "builder"],
  ["/reports", "reports"],
  ["/settings", "form"],
];

/**
 * Switches to the clicked page straight away: while the server sends it, its
 * skeleton replaces the old page (then the page's own skeletons cover its data).
 */
function AppPage({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const pending = useNavStore((s) => s.pending);
  const target = pending?.split("#")[0];
  const kind = target && target !== pathname ? SKELETONS.find(([h]) => target === h)?.[1] : undefined;
  return kind ? <PageSkeleton kind={kind} /> : <>{children}</>;
}

/** Marks a tapped link as active right away (plain clicks only, not "open in new tab"). */
export function useTap() {
  const pathname = usePathname();
  const setPending = useNavStore((s) => s.setPending);
  return (href: string) => (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (pathname === href.split("#")[0]) return;
    setPending(href);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    // Safety net if the navigation is cancelled: don't keep a stale tab highlighted.
    window.setTimeout(() => useNavStore.getState().pending === href && setPending(null), 15000);
  };
}

function Brand({ compact }: { compact?: boolean }) {
  const t = useTerms();
  const tap = useTap();
  return (
    <Link
      href="/dashboard"
      onClick={tap("/dashboard")}
      className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`${t.appName} home`}
    >
      <BrandLogo className="h-9 w-9" />
      {!compact && (
        <span className="min-w-0 leading-tight">
          <BrandWordmark className="block truncate text-[17px]" />
          {t.business && <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Business</span>}
        </span>
      )}
    </Link>
  );
}

function NavLinks({ compact }: { compact?: boolean }) {
  const isActive = useActive();
  const tap = useTap();
  const t = useTerms();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map((item) => {
        const { href, icon: Icon } = item;
        const label = navLabel(item, t);
        const active = isActive(href);
        const link = (
          <Link
            key={href}
            href={href}
            onClick={tap(href)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              compact && "justify-center px-0",
              active && "bg-sidebar-accent text-primary hover:text-primary",
            )}
          >
            {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-primary" aria-hidden />}
            <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
            {!compact && <span className="truncate">{label}</span>}
          </Link>
        );
        return compact ? (
          <Hint key={href} label={label} side="right">
            {link}
          </Hint>
        ) : (
          link
        );
      })}
    </nav>
  );
}

function SidebarFooterCard() {
  const openCash = useDialogs((s) => s.openCash);
  return (
    <div className="rounded-xl border bg-gradient-to-br from-primary/10 via-violet-500/5 to-success/10 p-3.5">
      <p className="text-[13px] font-semibold">Track as you go</p>
      <p className="mt-0.5 text-xs text-muted-foreground">Add your income to see how much cash you have left to spend.</p>
      <Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => openCash()}>
        <Banknote /> Add money
      </Button>
    </div>
  );
}

/**
 * Phones/tablets: shrink the tab bar while scrolling down (like iOS), restore
 * it when scrolling up, near the top, or on a new page.
 */
function CompactBarWatcher() {
  const pathname = usePathname();
  const setCompact = useNavStore((s) => s.setCompact);
  useEffect(() => setCompact(false), [pathname, setCompact]);
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 24;
        if (y < 48 || nearBottom) setCompact(false);
        else if (y - last > 6) setCompact(true);
        else if (last - y > 6) setCompact(false);
        last = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [setCompact]);
  return null;
}

/** The frosted "liquid glass" surface shared by the tab pill and the More button. */
const BAR_GLASS = cn(
  "border-white/60 bg-white/40 backdrop-blur-xl backdrop-saturate-[1.8]",
  "shadow-[0_16px_40px_-14px_rgba(15,23,42,0.35),0_2px_6px_-2px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(255,255,255,0.35)]",
  "dark:border-white/[0.09] dark:bg-[hsl(228_20%_14%/0.42)]",
  "dark:shadow-[0_16px_40px_-12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12),inset_0_-1px_0_rgba(255,255,255,0.04)]",
);
/** The glass lens that marks the active tab. */
const LENS = cn(
  "bg-white/70 ring-1 ring-black/[0.04] shadow-[0_4px_14px_-4px_rgba(79,70,229,0.35),inset_0_1px_0_rgba(255,255,255,1),inset_0_-1px_0_rgba(15,23,42,0.04)]",
  "dark:bg-white/[0.11] dark:ring-white/10 dark:shadow-[0_4px_16px_-6px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.16)]",
);

/**
 * Phones/tablets: floating "liquid glass" tab bar in two parts: a pill with the four main tabs (a glass
 * lens slides to the active one) and a round More button on its own. Labels tuck away while scrolling down.
 * Every page that isn't one of the four tabs (Reports, Budgets, Settings…) counts as More.
 */
function BottomBar() {
  const compact = useNavStore((s) => s.compact);
  const isActive = useActive();
  const tap = useTap();
  const index = TABS.findIndex((t) => isActive(t.href));
  const moreActive = index < 0;
  const terms = useTerms();
  const label = cn(
    "max-w-full truncate px-0.5 text-[10px] font-semibold leading-none tracking-tight transition-all duration-300",
    compact ? "mt-0 h-0 opacity-0" : "mt-1 h-3 opacity-100",
  );
  return (
    <>
      {/* Soft fade so content doesn't clash with the floating bar */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-24 bg-gradient-to-t from-background/70 via-background/30 to-transparent md:hidden"
      />
      <nav
        aria-label="Main"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:hidden"
      >
        <div className={cn("mx-auto flex items-center gap-2.5 transition-[max-width] duration-300 ease-out", compact ? "max-w-[19rem]" : "max-w-md")}>
          <div className={cn("pointer-events-auto relative min-w-0 flex-1 rounded-full border p-1", BAR_GLASS)}>
            <div className="relative grid grid-cols-4">
              {/* Sliding glass lens behind the active tab */}
              {index >= 0 && (
                <span
                  aria-hidden
                  className={cn("absolute inset-y-0 left-0 w-1/4 rounded-full transition-transform duration-500 [transition-timing-function:cubic-bezier(0.34,1.4,0.64,1)]", LENS)}
                  style={{ transform: `translateX(${index * 100}%)` }}
                />
              )}
              {TABS.map((item) => {
                const { href, icon: Icon } = item;
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={tap(href)}
                    aria-current={active ? "page" : undefined}
                    aria-label={navLabel(item, terms)}
                    className={cn(
                      "relative z-10 flex flex-col items-center justify-center rounded-full transition-[height,color,transform] duration-300 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-90",
                      compact ? "h-11" : "h-[3.25rem]",
                      active ? "text-primary" : "text-foreground/60 hover:text-foreground/80",
                    )}
                  >
                    <Icon className={cn("h-[22px] w-[22px] transition-transform duration-300", active && "scale-105")} strokeWidth={active ? 2.25 : 1.9} />
                    <span className={label}>{navLabel(item, terms, true)}</span>
                  </Link>
                );
              })}
            </div>
          </div>
          {/* More: its own round glass button */}
          <Link
            href="/more"
            onClick={tap("/more")}
            aria-current={moreActive ? "page" : undefined}
            aria-label="More"
            className={cn(
              "pointer-events-auto relative flex shrink-0 items-center justify-center rounded-full border p-1 transition-[height,width,transform] duration-300 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-90",
              BAR_GLASS,
              compact ? "h-[3.25rem] w-[3.25rem]" : "h-[3.75rem] w-[3.75rem]",
            )}
          >
            <span
              className={cn(
                "flex h-full w-full flex-col items-center justify-center rounded-full transition-colors duration-300",
                moreActive ? cn(LENS, "text-primary") : "text-foreground/60 hover:text-foreground/80",
              )}
            >
              <Ellipsis className="h-[22px] w-[22px]" strokeWidth={moreActive ? 2.6 : 2.2} />
              <span className={label}>More</span>
            </span>
          </Link>
        </div>
      </nav>
    </>
  );
}

/**
 * Phones: the floating + adds what the current page is about. Elsewhere it
 * opens the multi-row quick add (or the single form until a normal category exists).
 */
function AddFab() {
  const compact = useNavStore((s) => s.compact);
  // Page still loading (a tab was tapped, or the categories aren't in yet): the + would open the wrong thing.
  const navigating = useNavStore((s) => s.pending !== null);
  const { isPending: categoriesLoading } = useCategories();
  const loading = navigating || categoriesLoading;
  const pathname = usePathname();
  const { openCash, openCategory, openBudget } = useDialogs();
  const addExpenses = useAddExpenses();
  const t = useTerms();
  // Opening any page: spell out what the + adds there for 2 seconds (once it's usable), then fold back to "+".
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(true), [pathname]);
  useEffect(() => {
    if (!expanded || loading) return;
    const id = window.setTimeout(() => setExpanded(false), 2000);
    return () => window.clearTimeout(id);
  }, [expanded, loading]);
  // The formula builder has its own sticky save bar there; the Credit Book has its own add buttons; More is a menu.
  if (pathname.startsWith("/formula-builder") || pathname.startsWith("/credit-book") || pathname.startsWith("/invoices") || pathname.startsWith("/bills") || pathname.startsWith("/income-expense") || pathname === "/more") return null;
  const action = pathname.startsWith("/cash")
    ? { label: "Add Money", run: () => openCash() }
    : pathname === "/categories"
      ? { label: `Add ${t.Category}`, run: () => openCategory({ type: "NORMAL" }) }
      : pathname === "/budgets"
        ? { label: "Add Budget", run: () => openBudget() }
        : { label: "Add Expenses", run: () => addExpenses() }; // Dashboard, Expenses, Reports and the rest
  return (
    <button
      type="button"
      onClick={action.run}
      disabled={loading}
      aria-busy={loading}
      aria-label={action.label}
      title={action.label}
      className={cn(
        // Width follows the label, so it grows and shrinks smoothly (48px when it's just the +).
        "group fixed right-4 z-40 flex h-12 min-w-12 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 pl-[13px] text-white transition-[bottom,transform,padding] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105",
        expanded ? "pr-5" : "pr-[13px]",
        "motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40 active:scale-90 disabled:pointer-events-none disabled:opacity-50 disabled:saturate-50 md:hidden",
        "shadow-[0_10px_24px_-6px_rgba(79,70,229,0.6),inset_0_1px_0_rgba(255,255,255,0.35)]",
        compact ? "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom,0px))+4.25rem)]" : "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom,0px))+5rem)]",
      )}
    >
      <Plus className="h-[22px] w-[22px] shrink-0 transition-transform duration-200 group-hover:rotate-90" strokeWidth={2.5} />
      <span
        aria-hidden
        className={cn(
          "overflow-hidden whitespace-nowrap text-[15px] font-semibold transition-[max-width,margin,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          expanded ? "ml-2 max-w-[10rem] opacity-100" : "ml-0 max-w-0 opacity-0",
        )}
      >
        {action.label}
      </span>
    </button>
  );
}

/**
 * Each page starts at the top, wherever the previous one was scrolled to.
 * Links to a section (e.g. /settings#account) scroll to it once it has loaded.
 */
function ScrollToTop() {
  const pathname = usePathname();
  const setPending = useNavStore((s) => s.setPending);
  useEffect(() => {
    setPending(null);
  }, [pathname, setPending]);
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      return;
    }
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 40) {
        window.clearInterval(timer);
        el?.scrollIntoView({ block: "start" });
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [pathname]);
  return null;
}

export function AppShell({ children, notices = [] }: { children: React.ReactNode; notices?: PublicNotice[] }) {
  // "locked" = plan ended (payment screen) or encrypted data not open yet: hide the add buttons.
  const vaultReady = useVaultReady();
  const locked = useLocked() || !vaultReady;
  const planLocked = useLocked();
  const plan = usePlan();
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggle = useUiStore((s) => s.toggleSidebar);
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isCollapsed = mounted && collapsed;
  const current = NAV.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
  const terms = useTerms();

  return (
    <div className="flex min-h-dvh">
      <ScrollToTop />
      <WelcomeLoader />
      <PrefetchRoutes />
      {/* Tablet landscape (md): compact icon rail. Desktop (lg+): full sidebar, collapsible. */}
      <aside
        className={cn(
          "sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar/95 backdrop-blur transition-[width] duration-200 md:flex",
          "md:w-[72px]",
          isCollapsed ? "lg:w-[72px]" : "lg:w-64",
        )}
      >
        <div className={cn("flex h-16 items-center px-4", isCollapsed ? "lg:justify-center lg:px-0" : "")}>
          <div className="lg:hidden">
            <Brand compact />
          </div>
          <div className="hidden lg:block">
            <Brand compact={isCollapsed} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2 scrollbar-thin">
          <div className="lg:hidden">
            <NavLinks compact />
          </div>
          <div className="hidden lg:block">
            <NavLinks compact={isCollapsed} />
          </div>
        </div>
        <div className="space-y-3 p-3">
          {!isCollapsed && !locked && (
            <div className="hidden lg:block">
              <SidebarFooterCard />
            </div>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={toggle}
            className={cn("hidden w-full text-muted-foreground lg:flex", isCollapsed ? "justify-center px-0" : "justify-start")}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <ChevronsLeft className={cn("transition-transform", isCollapsed && "rotate-180")} />
            {!isCollapsed && "Collapse"}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <AdminViewBanner />
        <DemoBanner />
        <PlanBanner />
        <NoticeBanners notices={notices} />
        <ServerStatusBanner />
        <header className="sticky top-0 z-20 border-b bg-background/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md supports-[backdrop-filter]:bg-background/90">
          <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center gap-2 px-4 sm:gap-3 sm:px-6 md:h-16 lg:px-8">
            <div className="md:hidden">
              <Brand />
            </div>
            <div className="hidden min-w-0 md:block">
              <p className="flex min-w-0 items-center truncate text-sm text-muted-foreground">
                {terms.appName}
                {terms.business && <BusinessBadge className="ml-2" />}
                <VaultHeaderMark />
                <span className="mx-1.5 text-border">/</span>
                <span className="font-medium text-foreground">{current ? navLabel(current, terms) : terms.appName}</span>
              </p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {/* Larger screens: Add expense lives in the header (phones use the floating button). */}
              {!locked && <HeaderAddExpense />}
              <UserMenu />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 overflow-x-clip px-4 pb-40 pt-5 sm:px-6 sm:pt-6 md:pb-16 lg:px-8 lg:pt-8">{planLocked && plan ? <Paywall plan={plan} /> : <VaultGate>
            <AppPage>{children}</AppPage>
          </VaultGate>}</main>
      </div>
      <CompactBarWatcher />
      <BottomBar />
      {!locked && <AddFab />}
      <GlobalDialogs />
    </div>
  );
}

function HeaderAddExpense() {
  const addExpenses = useAddExpenses();
  return (
    <Button onClick={() => addExpenses()} className="hidden h-9 px-4 md:inline-flex">
      <Plus /> Add expenses
    </Button>
  );
}

/** Shown while the site admin is inside this account via "Open their account". */
function AdminViewBanner() {
  const user = useUser();
  const [leaving, setLeaving] = useState(false);
  if (!user.viaAdmin) return null;
  const leave = async () => {
    setLeaving(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.assign(`/admin/users/${user.id}`);
  };
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 bg-amber-500 px-4 py-2 text-center text-[13px] font-medium text-amber-950" role="status">
      <span>
        Admin view: you&apos;re inside <strong>{user.name}</strong>&apos;s account ({user.email}). Changes affect their real data.
      </span>
      <button
        type="button"
        onClick={leave}
        disabled={leaving}
        className="rounded-md bg-amber-950/90 px-2.5 py-1 text-xs font-semibold text-amber-50 hover:bg-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-950 disabled:opacity-70"
      >
        {leaving ? "Leaving…" : "Back to admin"}
      </button>
    </div>
  );
}

/** Shown inside the temporary demo account. */
function DemoBanner() {
  const user = useUser();
  const [leaving, setLeaving] = useState(false);
  if (!user.isDemo) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 bg-violet-600 px-4 py-2 text-center text-[13px] font-medium text-white" role="status">
      <FlaskConical className="h-4 w-4 shrink-0" />
      <span>Demo mode: you&apos;re exploring sample data. Your own data is untouched.</span>
      <button
        type="button"
        disabled={leaving}
        onClick={async () => {
          setLeaving(true);
          try {
            await exitDemo();
          } catch (e) {
            toast.error(errorMessage(e));
            setLeaving(false);
          }
        }}
        className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-70"
      >
        {leaving ? "Leaving…" : "Exit demo"}
      </button>
    </div>
  );
}
