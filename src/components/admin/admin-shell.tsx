"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { usePathname, useRouter } from "next/navigation";
import { useNavStore } from "@/stores/nav-store";
import { BarChart3, LogOut, Mail, Megaphone, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, Field, Input, Skeleton } from "@/components/ui/primitives";
import { PasswordInput } from "@/components/auth/auth-forms";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { api, errorMessage } from "@/lib/api-client";
import { adminLoginSchema, type AdminLoginInput } from "@/lib/validation";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";

function Brand() {
  return (
    <Link href="/admin" className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <BrandLogo className="h-9 w-9" />
      <BrandWordmark className="text-[17px]" />
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
        <ShieldCheck className="h-3.5 w-3.5" /> Admin
      </span>
    </Link>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => {
    setLeaving(true);
    try {
      await api("/api/admin/logout", { method: "POST" });
    } finally {
      window.location.assign("/admin");
    }
  };
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 border-b bg-background/80 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-2 px-4 sm:px-6 md:h-16 lg:px-8">
          <Brand />
          {/* Tablets and computers: menu in the header. Phones: the tab bar at the bottom. */}
          <TopNav />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Button variant="outline" size="sm" onClick={signOut} loading={leaving} aria-label="Sign out of admin">
              {!leaving && <LogOut />} <span className="hidden lg:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-[1400px] px-4 pb-32 pt-5 sm:px-6 sm:pt-6 md:pb-16 lg:px-8 lg:pt-8">
        <AdminPage>{children}</AdminPage>
      </main>
      <BottomNav />
      <AdminRouting />
    </div>
  );
}

/** The page area's placeholder while a page is on its way (also app/admin/loading.tsx). */
export function AdminPageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    </div>
  );
}

/**
 * Clicking a tab switches at once: the skeleton replaces the old page straight away,
 * whether or not the new page was loaded ahead, and the page's own skeletons take over
 * once it arrives and fetches its data.
 */
function AdminPage({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const pending = useNavStore((s) => s.pending);
  const switching = !!pending && pending.startsWith("/admin") && pending !== pathname;
  return switching ? <AdminPageSkeleton /> : <>{children}</>;
}

const ADMIN_PAGES = ["/admin", "/admin/insights", "/admin/messages", "/admin/emails", "/admin/site"];

/**
 * Like the app: loads every admin page in the background once this one is idle,
 * so a click switches straight away (the page's skeleton shows while its data loads).
 * Also clears the "just clicked" tab once the page has arrived, and starts it at the top.
 */
function AdminRouting() {
  const router = useRouter();
  const pathname = usePathname();
  const setPending = useNavStore((s) => s.setPending);
  useEffect(() => {
    const run = () => ADMIN_PAGES.forEach((h) => router.prefetch(h));
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const first = w.requestIdleCallback ? w.requestIdleCallback(run) : window.setTimeout(run, 1200);
    const again = window.setInterval(run, 150_000);
    return () => {
      window.clearInterval(again);
      if (!w.requestIdleCallback) window.clearTimeout(first);
    };
  }, [router]);
  useEffect(() => {
    setPending(null);
  }, [pathname, setPending]);
  return null;
}

/** Marks a clicked tab as active right away (plain clicks only, not "open in new tab"). */
function useTap() {
  const pathname = usePathname();
  const setPending = useNavStore((s) => s.setPending);
  return (href: string) => (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (pathname === href) return;
    setPending(href);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    // Safety net if the navigation is cancelled: don't keep a stale tab highlighted.
    window.setTimeout(() => useNavStore.getState().pending === href && setPending(null), 15000);
  };
}

function useAdminNav() {
  const pathname = usePathname();
  const pending = useNavStore((s) => s.pending);
  // The tab just clicked shows as active at once, before its page arrives.
  const path = pending?.startsWith("/admin") ? pending : pathname;
  return [
    { href: "/admin", label: "Users", icon: Users, active: path === "/admin" || path.startsWith("/admin/users") },
    { href: "/admin/insights", label: "Insights", icon: BarChart3, active: path.startsWith("/admin/insights") },
    { href: "/admin/messages", label: "Messages", icon: Megaphone, active: path.startsWith("/admin/messages") },
    { href: "/admin/emails", label: "Email users", short: "Email", icon: Mail, active: path.startsWith("/admin/emails") },
    { href: "/admin/site", label: "Site", icon: SlidersHorizontal, active: path.startsWith("/admin/site") || path.startsWith("/admin/logs") },
  ];
}

function TopNav() {
  const items = useAdminNav();
  const tap = useTap();
  return (
    <nav aria-label="Admin" className="ml-2 hidden items-center gap-1 md:flex lg:ml-4">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          onClick={tap(i.href)}
          aria-current={i.active ? "page" : undefined}
          aria-label={i.label}
          title={i.label}
          className={cn(
            "flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            i.active && "bg-accent text-foreground",
          )}
        >
          <i.icon className="h-4 w-4" /> <span className="hidden xl:inline">{i.label}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Phones: floating glass tab bar, like the app's. */
function BottomNav() {
  const items = useAdminNav();
  const tap = useTap();
  const index = items.findIndex((i) => i.active);
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-24 bg-gradient-to-t from-background/70 via-background/30 to-transparent md:hidden" />
      <nav aria-label="Admin" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:hidden">
        <div
          className={cn(
            "pointer-events-auto relative mx-auto max-w-md rounded-full border p-1",
            "border-white/60 bg-white/40 backdrop-blur-xl backdrop-saturate-[1.8]",
            "shadow-[0_16px_40px_-14px_rgba(15,23,42,0.35),0_2px_6px_-2px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)]",
            "dark:border-white/[0.09] dark:bg-[hsl(228_20%_14%/0.42)] dark:shadow-[0_16px_40px_-12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]",
          )}
        >
          <div className="relative grid grid-cols-5">
            {index >= 0 && (
              <span
                aria-hidden
                className={cn(
                  "absolute inset-y-0 left-0 w-1/5 rounded-full transition-transform duration-500 [transition-timing-function:cubic-bezier(0.34,1.4,0.64,1)]",
                  "bg-white/70 ring-1 ring-black/[0.04] shadow-[0_4px_14px_-4px_rgba(79,70,229,0.35),inset_0_1px_0_rgba(255,255,255,1)]",
                  "dark:bg-white/[0.11] dark:ring-white/10",
                )}
                style={{ transform: `translateX(${index * 100}%)` }}
              />
            )}
            {items.map((i) => (
              <Link
                key={i.href}
                href={i.href}
                onClick={tap(i.href)}
                aria-current={i.active ? "page" : undefined}
                aria-label={i.label}
                className={cn(
                  "relative z-10 flex h-[3.25rem] flex-col items-center justify-center rounded-full transition-[color,transform] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-90",
                  i.active ? "text-primary" : "text-foreground/60 hover:text-foreground/80",
                )}
              >
                <i.icon className="h-[22px] w-[22px]" strokeWidth={i.active ? 2.25 : 1.9} />
                <span className="mt-1 max-w-full truncate px-0.5 text-[10px] font-semibold leading-none tracking-tight">{i.short ?? i.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </nav>
    </>
  );
}

export function AdminLogin() {
  const form = useForm<AdminLoginInput>({ resolver: zodResolver(adminLoginSchema), defaultValues: { username: "", password: "" } });
  const err = form.formState.errors;
  const [entering, setEntering] = useState(false);
  const busy = form.formState.isSubmitting || entering;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/admin/login", { method: "POST", json: v });
      setEntering(true);
      // Reload so the server renders the admin area for this session.
      window.location.reload();
    } catch (e) {
      form.setError("root", { message: errorMessage(e) });
      form.resetField("password");
    }
  });

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm animate-fade-in">
        <div className="mb-6 flex justify-center">
          <Brand />
        </div>
        <Card className="p-5 sm:p-6">
          <h1 className="text-xl font-semibold tracking-tight">Admin sign-in</h1>
          <p className="mt-1 text-sm text-muted-foreground">Restricted area. Sign in with the admin credentials.</p>
          <form onSubmit={onSubmit} noValidate className="mt-5" aria-busy={busy}>
            <fieldset disabled={busy} className="space-y-4">
              <Field label="Username" htmlFor="admin-username" error={err.username?.message}>
                <Input id="admin-username" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus aria-invalid={!!err.username} {...form.register("username")} />
              </Field>
              <Field label="Password" htmlFor="admin-password" error={err.password?.message}>
                <PasswordInput id="admin-password" autoComplete="current-password" invalid={!!err.password} {...form.register("password")} />
              </Field>
              {err.root?.message && (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {err.root.message}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full" loading={busy}>
                {entering ? "Opening admin…" : busy ? "Checking…" : "Sign in"}
              </Button>
            </fieldset>
          </form>
        </Card>
      </div>
    </div>
  );
}

export function AdminNotConfigured({ missing = ["ADMIN_USERNAME", "ADMIN_PASSWORD"] }: { missing?: string[] }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md p-6">
        <ShieldCheck className="mx-auto h-8 w-8 text-muted-foreground" />
        <h1 className="mt-3 text-center text-lg font-semibold">Admin isn&apos;t set up on this server</h1>
        <p className="mt-1.5 text-center text-sm text-muted-foreground">
          Missing: {missing.map((m, i) => (
            <span key={m}>
              {i > 0 && " and "}
              <code className="font-mono text-foreground">{m}</code>
            </span>
          ))}
        </p>
        <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>
            In Vercel, open <span className="text-foreground">Project → Settings → Environment Variables</span>.
          </li>
          <li>
            Add <code className="font-mono text-foreground">ADMIN_USERNAME</code> and <code className="font-mono text-foreground">ADMIN_PASSWORD</code> (values without quotes), ticking <span className="text-foreground">Production</span>.
          </li>
          <li>
            Go to <span className="text-foreground">Deployments</span>, open the latest one&apos;s ⋯ menu and choose <span className="text-foreground">Redeploy</span>. New variables only apply after a redeploy.
          </li>
        </ol>
      </Card>
    </div>
  );
}
