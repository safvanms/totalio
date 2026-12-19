"use client";

/* eslint-disable @next/next/no-img-element -- must work even when the app itself failed to load */
import { useEffect } from "react";

/**
 * Shown instead of Next's bare "Application error: a client-side exception…" page.
 * The usual causes are a stale page after an update (the browser asks for app files that
 * were replaced) and a brief server hiccup while loading the page (it has a `digest`), e.g.
 * the database waking up. A reload fixes both, so those reload once on their own (the server
 * one after a short pause); anything else waits for the user's "OK, got it".
 */

const RELOAD_KEY = "totalio:auto-reloaded";

function isStaleBuild(error: Error) {
  return /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(`${error.name} ${error.message}`);
}

export function reloadApp() {
  // A full reload of the current page (not a client-side navigation, which could hit the same error).
  window.location.reload();
}

export function AppErrorFallback({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("App error caught by the fallback screen", error);
    const stale = isStaleBuild(error);
    if (!stale && !error.digest) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Reload by itself, but at most once a minute, so a real problem can never loop.
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      if (stale) reloadApp();
      else timer = setTimeout(reloadApp, 1500);
    } catch {
      /* storage blocked: leave it to the button */
    }
    return () => clearTimeout(timer);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-sm text-center animate-fade-in">
        <div className="relative mx-auto mb-6 h-16 w-16">
          <span className="absolute inset-0 animate-ping rounded-2xl bg-primary/20 [animation-duration:2s]" />
          <img src="/brand/logo-128.png" alt="" width={64} height={64} className="relative h-16 w-16 drop-shadow-[0_6px_16px_rgba(124,50,249,0.35)]" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">We&apos;re getting things ready</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Totalio needs a quick refresh to load properly. This can happen right after an update. Your data is safe.
        </p>
        <button
          type="button"
          onClick={reloadApp}
          autoFocus
          className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-auto sm:min-w-40"
        >
          OK, got it
        </button>
        {error.digest && <p className="mt-6 text-[11px] text-muted-foreground/70">Reference: {error.digest}</p>}
      </div>
    </main>
  );
}
