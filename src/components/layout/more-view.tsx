"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeftRight, BarChart3, BookOpen, BookUser, CalendarClock, ChevronRight, Coins, Cookie, FileText, FlaskConical,
  Heart, LifeBuoy, LogOut, Mail, Pencil, PiggyBank, ReceiptIndianRupee, ReceiptText, Scale, Settings, Share2, ShieldCheck, Sigma, Tag,
  Truck, Lock, type LucideIcon,
} from "lucide-react";
import { initials, useUser } from "@/components/auth/user-context";
import { useBilling } from "@/components/billing/billing";
import { BusinessBadge } from "@/components/billing/business-badge";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { useTerms } from "@/hooks/use-terms";
import { useUserGuide } from "@/hooks/use-user-guide";
import { errorMessage } from "@/lib/api-client";
import { moreGroups, moreTools, planLine, type MoreIcon, type MoreItem } from "@/lib/more-menu";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";
import { useTap } from "./app-shell";
import { exitDemo } from "./demo";
import { signOut } from "./user-menu";

const ICONS: Record<MoreIcon, LucideIcon> = {
  reports: BarChart3, budgets: PiggyBank, emis: CalendarClock, savings: Coins, creditBook: BookUser, invoices: ReceiptIndianRupee, bills: FileText, incomeExpense: ArrowLeftRight, builder: Sigma,
  contact: LifeBuoy, guide: BookOpen, feedback: Mail,
  share: Share2, pricing: Tag, shield: ShieldCheck, privacy: Lock, terms: FileText, refund: ReceiptText, delivery: Truck, cookie: Cookie, rules: Scale,
  settings: Settings, exitDemo: FlaskConical, signOut: LogOut,
};

/** Frosted "liquid glass" surface: translucent, blurred, with a bright top edge. */
const GLASS = cn(
  "border border-white/70 bg-white/55 backdrop-blur-2xl backdrop-saturate-[1.8]",
  "shadow-[0_10px_30px_-18px_rgba(15,23,42,0.35),inset_0_1px_0_rgba(255,255,255,0.95)]",
  "dark:border-white/[0.08] dark:bg-white/[0.045] dark:shadow-[0_10px_30px_-16px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.08)]",
);
const PRESS = "transition-[transform,background-color] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Tile({ icon, color, size = "md", plain }: { icon: MoreIcon; color: string; size?: "md" | "lg"; plain?: boolean }) {
  const Icon = ICONS[icon];
  if (plain) {
    return (
      <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center text-muted-foreground">
        <Icon className="h-5 w-5" strokeWidth={1.9} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]", size === "lg" ? "h-11 w-11 rounded-[14px]" : "h-8 w-8 rounded-[9px]")}
      style={{ background: `linear-gradient(160deg, ${color}, ${color}d9)` }}
    >
      <Icon className={size === "lg" ? "h-[22px] w-[22px]" : "h-[17px] w-[17px]"} strokeWidth={2.1} />
    </span>
  );
}

/** One tappable row or card: a link for pages, a button for actions. */
function Target({ item, className, children, onAction, busy }: { item: MoreItem; className: string; children: React.ReactNode; onAction: (i: MoreItem) => void; busy: boolean }) {
  const tap = useTap();
  if ("page" in item.to) {
    const href = item.to.page;
    return (
      <Link href={href} onClick={tap(href.split(/[?#]/)[0])} className={className}>
        {children}
      </Link>
    );
  }
  if ("site" in item.to) {
    return (
      <Link href={item.to.site} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => onAction(item)} disabled={busy} className={cn("w-full text-left disabled:opacity-60", className)}>
      {children}
    </button>
  );
}

/**
 * Phones: the "More" tab. Profile and plan, the tools that aren't in the bottom bar, then every setting,
 * help and policy as grouped lists, like a phone's Settings app.
 */
export function MoreView() {
  const user = useUser();
  const t = useTerms();
  const tap = useTap();
  const guideUrl = useUserGuide();
  const { data: billing } = useBilling();
  const [busy, setBusy] = useState<string | null>(null);

  const plan = planLine(billing?.billing, !!user.isDemo);
  const flags = { builder: t.builder, demo: !!user.isDemo, guide: !!guideUrl };
  const tools = moreTools(flags);
  const groups = moreGroups(flags);

  const run = async (item: MoreItem) => {
    if (!("action" in item.to)) return;
    const action = item.to.action;
    try {
      if (action === "share") {
        const data = { title: "Totalio", text: "Track expenses, budgets and savings with Totalio.", url: SITE.url };
        if (navigator.share) await navigator.share(data).catch(() => {});
        else {
          await navigator.clipboard.writeText(SITE.url);
          toast.success("Link copied");
        }
      } else if (action === "feedback") window.location.href = `mailto:${SITE.email}?subject=Totalio%20feedback`;
      else if (action === "guide" && guideUrl) window.open(guideUrl, "_blank", "noopener");
      else if (action === "exitDemo") {
        setBusy(item.key);
        await exitDemo();
      } else if (action === "signOut") {
        setBusy(item.key);
        await signOut();
      }
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(null);
    }
  };

  const act = (item: MoreItem) => void run(item);

  return (
    <div className="relative mx-auto w-full max-w-xl">
      {/* Soft colour behind the glass, so it has something to frost */}
      <div aria-hidden className="pointer-events-none absolute -inset-x-8 -top-10 -z-10 h-72">
        <div className="absolute -left-10 top-0 h-56 w-56 rounded-full bg-indigo-400/25 blur-3xl dark:bg-indigo-500/20" />
        <div className="absolute right-0 top-10 h-56 w-56 rounded-full bg-fuchsia-400/20 blur-3xl dark:bg-violet-500/20" />
        <div className="absolute left-1/3 top-32 h-40 w-40 rounded-full bg-emerald-300/20 blur-3xl dark:bg-emerald-500/10" />
      </div>

      <h1 className="mb-4 text-[32px] font-bold leading-none tracking-tight">More</h1>

      {/* Profile and plan */}
      <section className={cn("overflow-hidden rounded-[26px]", GLASS)}>
        <div className="flex items-center gap-3.5 p-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-base font-semibold text-white shadow-[0_6px_16px_-6px_rgba(79,70,229,0.7)]">
            {initials(user.name, user.email)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[17px] font-semibold">{user.name}</p>
            <p className="truncate text-[13px] text-muted-foreground">{user.email}</p>
            {t.business && <BusinessBadge className="mt-1.5" label="Totalio Business" />}
          </div>
          <Link
            href="/settings?s=account"
            onClick={tap("/settings")}
            aria-label="Edit profile"
            className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground dark:bg-white/10", PRESS)}
          >
            <Pencil className="h-[18px] w-[18px]" />
          </Link>
        </div>
        {plan && (
          <div className="flex items-center gap-3 border-t border-white/60 bg-primary/[0.07] px-4 py-3 dark:border-white/[0.06] dark:bg-primary/[0.12]">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Your plan</p>
              <p className="truncate text-[13px] text-muted-foreground">{plan}</p>
            </div>
            <Link
              href="/settings?s=plan"
              onClick={tap("/settings")}
              className={cn("shrink-0 rounded-full bg-primary px-4 py-2 text-[13px] font-semibold text-primary-foreground shadow-[0_6px_16px_-8px_rgba(79,70,229,0.9)]", PRESS)}
            >
              {billing?.billing?.state === "paid" ? "Manage" : "View plans"}
            </Link>
          </div>
        )}
      </section>

      {/* Tools */}
      <Target item={tools.wide} onAction={act} busy={false} className={cn("mt-5 flex items-center gap-3.5 rounded-[22px] p-4", GLASS, PRESS)}>
        <Tile icon={tools.wide.icon} color={tools.wide.color} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{tools.wide.label}</span>
          <span className="block truncate text-[13px] text-muted-foreground">{tools.wide.hint}</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" />
      </Target>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {tools.grid.map((item, i) => (
          <Target key={item.key} item={item} onAction={act} busy={busy === item.key} className={cn("flex min-h-[104px] flex-col justify-between rounded-[22px] p-4", GLASS, PRESS, tools.grid.length % 2 === 1 && i === tools.grid.length - 1 && "col-span-2")}>
            <Tile icon={item.icon} color={item.color} size="lg" />
            <span className="mt-3 block truncate text-[15px] font-semibold">{item.label}</span>
          </Target>
        ))}
      </div>

      {/* Settings, support, policies, account */}
      {groups.map((g) => (
        <section key={g.title} className="mt-7">
          <h2 className="mb-2 px-1 text-[20px] font-bold tracking-tight">{g.title}</h2>
          <div className={cn("overflow-hidden rounded-[22px]", GLASS)}>
            {g.items.map((item, i) => (
              <Target key={item.key} item={item} onAction={act} busy={busy === item.key} className={cn("flex items-center gap-3 px-4 transition-colors active:bg-foreground/[0.06] focus-visible:bg-foreground/[0.06] focus-visible:outline-none")}>
                <Tile icon={item.icon} color={item.color} plain={item.plain} />
                <span className={cn("flex min-h-[52px] min-w-0 flex-1 items-center gap-2 py-3", i > 0 && "border-t border-foreground/[0.07] dark:border-white/[0.07]")}>
                  <span className={cn("min-w-0 flex-1 truncate text-[15px]", item.destructive && "font-medium text-destructive")}>
                    {busy === item.key ? (item.key === "sign-out" ? "Signing out…" : "Leaving…") : item.label}
                  </span>
                  {item.hint && <span className="max-w-[45%] truncate text-[13px] text-muted-foreground">{item.hint}</span>}
                  {!("action" in item.to) && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />}
                </span>
              </Target>
            ))}
          </div>
        </section>
      ))}

      <footer className="mt-10 flex flex-col items-center gap-2 pb-4 text-center">
        <BrandLogo className="h-14 w-14 rounded-2xl opacity-90" />
        <BrandWordmark className="text-xl" />
        <p className="text-xs text-muted-foreground">Personal and business expense tracker and money manager.</p>
        <p className="-mt-1 text-xs font-medium text-foreground/80">{t.business ? "Privacy by Design" : "Your Money Only Yours"}</p>
        <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          Developed with full of love <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" aria-label="love" />
        </p>
        <p className="text-[11px] text-muted-foreground/80">© Totalio {new Date().getFullYear()}</p>
      </footer>
    </div>
  );
}
