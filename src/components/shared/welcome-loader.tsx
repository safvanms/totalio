"use client";

import { useEffect, useRef, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

/*
 * The animated logo (public/brand/loader.svg) shown right after a successful
 * sign-in or passphrase, until the first data has loaded. Sign-in leaves the
 * page (a full navigation), so the request to show it is kept in
 * sessionStorage and picked up by the app on its first render.
 */

const FLAG = "totalio:welcome-loader";
const EVENT = "totalio:welcome-loader";
/** Shown at least this long, so it never just flickers */
const MIN_MS = 900;
/** And never longer than this, whatever is still loading */
const MAX_MS = 6000;

/** Ask for the loader: on this page now, and on the next one after a sign-in redirect. */
export function armWelcomeLoader() {
  try {
    sessionStorage.setItem(FLAG, String(Date.now()));
  } catch {
    /* private mode: shown on this page only */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The logo, centred on a full screen (the same size as the header logo). */
export function LoaderScreen({ label, className }: { label?: string; className?: string }) {
  return (
    <div className={cn("fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-background text-sm text-muted-foreground", className)} role="status" aria-label={label ?? "Loading"}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a static animated SVG; <img> keeps its own CSS animation */}
      <img src="/brand/loader.svg" width={576} height={576} alt="" aria-hidden draggable={false} className="h-[54px] w-[54px] select-none" />
      {label && <span>{label}</span>}
    </div>
  );
}

/** Mounted once inside the app: shows the loader when asked, until the data is in. */
export function WelcomeLoader() {
  const [since, setSince] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [tick, setTick] = useState(0);
  const fetching = useIsFetching();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const take = () => {
      let at: string | null = null;
      try {
        at = sessionStorage.getItem(FLAG);
        sessionStorage.removeItem(FLAG);
      } catch {
        at = String(Date.now());
      }
      // Only a fresh request (a stale flag from long ago is ignored).
      if (at && Date.now() - Number(at) < 60_000) {
        setLeaving(false);
        setSince(Date.now());
      }
    };
    take();
    window.addEventListener(EVENT, take);
    return () => window.removeEventListener(EVENT, take);
  }, []);

  useEffect(() => {
    if (since === null) return;
    const elapsed = Date.now() - since;
    const done = (fetching === 0 && elapsed >= MIN_MS) || elapsed >= MAX_MS;
    if (timer.current) clearTimeout(timer.current);
    if (done) {
      setLeaving(true);
      timer.current = setTimeout(() => setSince(null), 250);
    } else {
      // Check again when the minimum (or the cap) is reached.
      timer.current = setTimeout(() => setTick((n) => n + 1), fetching === 0 ? MIN_MS - elapsed : Math.min(MAX_MS - elapsed, 500));
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [since, fetching, tick]);

  if (since === null) return null;
  return <LoaderScreen className={cn("transition-opacity duration-200", leaving && "opacity-0")} />;
}
