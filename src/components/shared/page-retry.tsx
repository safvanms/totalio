"use client";

/* eslint-disable @next/next/no-img-element -- a static animated SVG; <img> keeps its own CSS animation */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, ShieldCheck, WifiOff } from "lucide-react";

/** Waits between checks: quick at first, then every 20 seconds, for as long as the page is open. */
const DELAYS = [1000, 2000, 3000, 5000, 8000, 12000, 20000];
/** The plain loader stays up this long; a short hiccup never shows a message at all. */
const SHOW_AFTER_MS = 6000;
/** After this many checks, the message also suggests coming back later. */
const LONG_WAIT_CHECKS = 9;
const RELOAD_KEY = "totalio:page-retry-reload";

type Reason = "server" | "offline";

/** One full page reload every 2 minutes at most (a stale page in the browser), never a loop. */
function mayReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 120_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/**
 * The server couldn't load the account just now (the database was waking up, busy or briefly
 * unreachable). Instead of an error, keep checking (/api/health) and load the real page as soon
 * as the server answers; it replaces this screen. It never gives up by itself: the loader first,
 * then, if it takes a while, a calm message saying whether it is our server or the connection.
 */
export function PageRetry() {
  const router = useRouter();
  const [reason, setReason] = useState<Reason>("server");
  const [showCard, setShowCard] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checks, setChecks] = useState(0);
  const [nextAt, setNextAt] = useState(0);
  const [now, setNow] = useState(0);
  const checkRef = useRef<() => void>(() => {});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const attempt = useRef(0);
  const okCount = useRef(0);

  useEffect(() => {
    const schedule = () => {
      const delay = DELAYS[Math.min(attempt.current, DELAYS.length - 1)];
      attempt.current += 1;
      setNextAt(Date.now() + delay);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => checkRef.current(), delay);
    };

    checkRef.current = async () => {
      if (busy.current) return;
      busy.current = true;
      clearTimeout(timer.current);
      setChecking(true);
      let next: Reason = "server";
      try {
        if (navigator.onLine === false) {
          next = "offline";
        } else {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 10_000);
          const res = await fetch("/api/health", { cache: "no-store", signal: ctrl.signal }).finally(() => clearTimeout(t));
          if (res.ok) {
            // The server is back: ask for the page again. If it still doesn't come after a few
            // tries, the browser may be holding a stale page: reload it once.
            okCount.current += 1;
            if (okCount.current >= 3 && mayReload()) {
              window.location.reload();
              return;
            }
            router.refresh();
          }
        }
      } catch {
        if (navigator.onLine === false) next = "offline";
      }
      busy.current = false;
      setReason(next);
      setChecking(false);
      setChecks((n) => n + 1);
      schedule();
    };

    schedule();
    const show = setTimeout(() => setShowCard(true), SHOW_AFTER_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    // Back online or back to the tab: check straight away.
    const again = () => {
      if (document.visibilityState === "visible") checkRef.current();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearTimeout(timer.current);
      clearTimeout(show);
      clearInterval(tick);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [router]);

  if (!showCard) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background" role="status" aria-label="Loading">
        <img src="/brand/loader.svg" width={576} height={576} alt="" aria-hidden draggable={false} className="h-[54px] w-[54px] select-none" />
      </main>
    );
  }

  const offline = reason === "offline";
  const title = offline ? "You're offline" : "Taking longer than usual";
  const body = offline
    ? "Check your Wi-Fi or mobile data. Totalio will open by itself once you're back online."
    : checks >= LONG_WAIT_CHECKS
      ? "Our server is still busy. We'll keep trying and open Totalio as soon as it's ready, or you can come back in a few minutes."
      : "Our server is busy for a moment. Totalio will open by itself as soon as it's ready, so there's nothing you need to do.";
  const seconds = Math.max(1, Math.ceil((nextAt - now) / 1000));
  const status = checking ? "Checking now…" : offline ? "Waiting for a connection" : `Trying again in ${seconds}s`;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 py-10 text-foreground">
      <div className="w-full max-w-[22rem] text-center" role="status" aria-live="polite">
        <div className="relative mx-auto mb-6 h-16 w-16">
          <img src="/brand/logo-128.png" alt="" width={64} height={64} className="h-16 w-16" />
          {offline && (
            <span className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-muted text-muted-foreground">
              <WifiOff className="h-3.5 w-3.5" aria-hidden />
            </span>
          )}
        </div>
        <h1 className="text-balance text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-balance text-sm leading-6 text-muted-foreground">{body}</p>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs tabular-nums text-muted-foreground">
          <span className="relative flex h-2 w-2" aria-hidden>
            {!offline && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" />}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${offline ? "bg-muted-foreground/60" : "bg-primary"}`} />
          </span>
          {status}
        </div>

        <button
          type="button"
          onClick={() => checkRef.current()}
          disabled={checking}
          className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-70"
        >
          <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} aria-hidden />
          Try now
        </button>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden />
          Your data is safe
        </p>
      </div>
    </main>
  );
}
