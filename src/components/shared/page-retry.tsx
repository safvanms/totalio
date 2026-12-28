"use client";

/* eslint-disable @next/next/no-img-element -- a static animated SVG; <img> keeps its own CSS animation */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const DELAYS = [1000, 2000, 4000, 8000];
const RELOAD_KEY = "totalio:page-retry-reload";

/**
 * The server couldn't load the account just now (e.g. the database was waking up and
 * stayed slow). Instead of an error, show the loader and ask for the page again a few
 * times (1s, 2s, 4s, 8s); the real page replaces this as soon as one works. Then one
 * full reload; only if that fails too, a message with a button.
 */
export function PageRetry() {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (tries < DELAYS.length) {
      const t = setTimeout(() => {
        router.refresh();
        setTries((n) => n + 1);
      }, DELAYS[tries]);
      return () => clearTimeout(t);
    }
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last > 120_000) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        window.location.reload();
        return;
      }
    } catch {
      /* storage blocked: fall through to the button */
    }
    setGaveUp(true);
  }, [tries, router]);

  // Coming back online or to the app: try again straight away.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [router]);

  if (!gaveUp) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background" role="status" aria-label="Loading">
        <img src="/brand/loader.svg" width={576} height={576} alt="" aria-hidden draggable={false} className="h-[54px] w-[54px] select-none" />
      </main>
    );
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-center text-foreground">
      <div className="w-full max-w-sm">
        <img src="/brand/logo-128.png" alt="" width={64} height={64} className="mx-auto mb-6 h-16 w-16" />
        <h1 className="text-xl font-semibold tracking-tight">Totalio couldn&apos;t load</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Please check your connection and try again. Your data is safe.</p>
        <button
          type="button"
          autoFocus
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 sm:w-auto sm:min-w-40"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
