"use client";

/* eslint-disable @next/next/no-img-element -- must work even when the app itself failed to load */
import { startTransition, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Shown instead of Next's bare "Application error" page when a page fails to load.
 *
 * Nearly every such failure fixes itself: a server hiccup while the page is built (the error
 * has a `digest`, e.g. the database waking up), a dropped connection, or a stale page after an
 * update (the browser asks for app files that were replaced). So the person never has to act:
 * the app shows its loader and recovers on its own:
 *   1. offline: waits for the connection to come back;
 *   2. stale files: a full reload straight away;
 *   3. otherwise: quiet retries of the page (1s, 2.5s, 5s, 8s: the database can take a while
 *      to wake up), then a full reload.
 * Only if all of that keeps failing (3 reloads in 2 minutes) does it show a message, with a
 * button to try again. A real bug therefore can never loop.
 */

const RELOADS_KEY = "totalio:recover-reloads";
const RELOAD_WINDOW_MS = 120_000;
const MAX_RELOADS = 3;
const RETRY_DELAYS = [1000, 2500, 5000, 8000];

/** Quiet retries for the current failure (kept outside the component: the fallback remounts on each retry). */
let softTries = { n: 0, at: 0 };

function isStaleBuild(error: Error) {
  return /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(`${error.name} ${error.message}`);
}

function isNetwork(error: Error) {
  return /Failed to fetch|Load failed|NetworkError|Network request failed|fetch failed|ERR_NETWORK|connection/i.test(`${error.name} ${error.message}`);
}

/** Sends the crash to the server logs ("[client-error]"), so its real cause can be found and fixed. */
let reported = 0;
export function reportClientError(kind: string, error: Error & { digest?: string }) {
  try {
    if (reported++ >= 5) return; // a few per page load is plenty
    const body = JSON.stringify({
      kind,
      message: String(error?.message ?? error).slice(0, 500),
      digest: error?.digest,
      stack: error?.stack?.slice(0, 3000),
      path: window.location.pathname, // never the query: it can hold an email address
    });
    if (!navigator.sendBeacon?.("/api/client-error", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/client-error", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
    }
  } catch {
    /* reporting must never cause an error of its own */
  }
}

export function reloadApp() {
  // A full reload of the current page (not a client-side navigation, which could hit the same error).
  window.location.reload();
}

/** Reloads made to recover in the last 2 minutes. */
function recentReloads(): number[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(RELOADS_KEY) ?? "[]") as number[];
    return list.filter((t) => Date.now() - t < RELOAD_WINDOW_MS);
  } catch {
    return [];
  }
}

/** A full reload, unless that has already been tried too often. Returns false when it gave up. */
function tryReload(max = MAX_RELOADS): boolean {
  const list = recentReloads();
  if (list.length >= max) return false;
  try {
    sessionStorage.setItem(RELOADS_KEY, JSON.stringify([...list, Date.now()]));
  } catch {
    // Storage blocked: can't count reloads, so don't risk a loop.
    return false;
  }
  reloadApp();
  return true;
}

function Loader() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background" role="status" aria-label="Loading">
      <img src="/brand/loader.svg" width={576} height={576} alt="" aria-hidden draggable={false} className="h-[54px] w-[54px] select-none" />
    </main>
  );
}

export function AppErrorFallback({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    console.error("Page failed to load; recovering", error);
    reportClientError("page-error", error);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop = false;

    const retry = () => {
      if (stop) return;
      // A failure long after the last one starts a fresh round of quiet retries.
      if (Date.now() - softTries.at > 30_000) softTries = { n: 0, at: 0 };
      if (reset && !isStaleBuild(error) && softTries.n < RETRY_DELAYS.length) {
        const delay = RETRY_DELAYS[softTries.n];
        softTries = { n: softTries.n + 1, at: Date.now() };
        timer = setTimeout(() => {
          // Ask the server for the page again, then re-render it.
          startTransition(() => {
            router.refresh();
            reset();
          });
        }, delay);
        return;
      }
      softTries = { n: 0, at: 0 };
      // Known passing causes get up to 3 reloads; an unexplained error in the page itself just one.
      const known = isStaleBuild(error) || isNetwork(error) || !!error.digest;
      if (!tryReload(known ? MAX_RELOADS : 1)) setGaveUp(true);
    };

    // No connection: wait for it, then retry (whatever the error said).
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      const back = () => retry();
      window.addEventListener("online", back, { once: true });
      return () => {
        stop = true;
        window.removeEventListener("online", back);
      };
    }
    retry();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [error, reset, router]);

  if (!gaveUp) return <Loader />;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-sm text-center animate-fade-in">
        <img src="/brand/logo-128.png" alt="" width={64} height={64} className="mx-auto mb-6 h-16 w-16 drop-shadow-[0_6px_16px_rgba(124,50,249,0.35)]" />
        <h1 className="text-xl font-semibold tracking-tight">Totalio couldn&apos;t load</h1>
        <p className="mt-2 text-balance text-sm leading-6 text-muted-foreground">
          {isNetwork(error) ? "Check your internet connection and try again." : "We tried a few times without luck. Please try again in a moment."}
        </p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">Your data is safe.</p>
        <button
          type="button"
          onClick={() => {
            try {
              sessionStorage.removeItem(RELOADS_KEY);
            } catch {
              /* ignore */
            }
            reloadApp();
          }}
          autoFocus
          className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-auto sm:min-w-40"
        >
          Try again
        </button>
        {error.digest && <p className="mt-6 text-[11px] text-muted-foreground/70">Reference: {error.digest}</p>}
      </div>
    </main>
  );
}
