"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import type { PublicEmergency } from "@/lib/notices";

/**
 * Emergency mode (admin › Site): the only thing on screen. No links, no buttons,
 * nothing to tap: the page underneath isn't rendered at all.
 */
export function EmergencyScreen({ title, message }: { title: string; message: string }) {
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="emergency-title" aria-describedby="emergency-message" className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-6 py-12">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-violet-500/15 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-indigo-500/10 blur-3xl" aria-hidden />
      <div className="relative w-full max-w-md text-center">
        <div className="flex flex-col items-center gap-3">
          <BrandLogo className="h-16 w-16" />
          <BrandWordmark className="text-2xl" />
        </div>
        <h1 id="emergency-title" className="mt-10 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        <p id="emergency-message" className="mt-3 whitespace-pre-line text-pretty text-[15px] leading-relaxed text-muted-foreground">
          {message}
        </p>
        <p className="mt-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-violet-500" />
          </span>
          This page updates by itself when we&apos;re back.
        </p>
      </div>
    </div>
  );
}

/** Pages that stay open during emergency mode: the landing page and the admin area (to turn it off). */
const open = (path: string) => path === "/" || path === "/admin" || path.startsWith("/admin/");

export const EMERGENCY_EVENT = "totalio:emergency";
const KEY = ["emergency"];

/**
 * Wraps every page. The server already swaps blocked pages for the message on
 * load; this catches emergency mode turning on while a page is open (a check
 * every couple of minutes, on returning to the tab, and at once when any API
 * call is refused), then takes over the whole screen. When it ends, the page reloads.
 */
export function EmergencyGate({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  const qc = useQueryClient();
  const exempt = open(path);
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const res = await fetch("/api/emergency", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as PublicEmergency;
    },
    enabled: !exempt,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    // Quick while it's on (to come back fast), slow while it's off (it's rarely used).
    refetchInterval: (q) => (q.state.data?.on ? 20_000 : 120_000),
  });

  // Any API call refused with the emergency status shows the message straight away.
  useEffect(() => {
    const onEvent = (e: Event) => {
      const d = (e as CustomEvent<PublicEmergency>).detail;
      if (d?.on) qc.setQueryData(KEY, d);
    };
    window.addEventListener(EMERGENCY_EVENT, onEvent);
    return () => window.removeEventListener(EMERGENCY_EVENT, onEvent);
  }, [qc]);

  // Over: reload, so the page and its data come back fresh.
  const wasOn = useRef(false);
  useEffect(() => {
    if (!data) return;
    if (wasOn.current && !data.on) window.location.reload();
    wasOn.current = data.on;
  }, [data]);

  if (!exempt && data?.on) return <EmergencyScreen title={data.title} message={data.message} />;
  return <>{children}</>;
}
