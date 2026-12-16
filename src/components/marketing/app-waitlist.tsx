"use client";

import { useState } from "react";
import { Check, Smartphone } from "lucide-react";
import { api, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Platform = "android" | "ios" | "any";

/** "Android & iPhone apps are coming. Join the waitlist" with an inline email form. */
export function AppWaitlist({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [platform, setPlatform] = useState<Platform>("android");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      await api("/api/waitlist", { method: "POST", json: { email, platform } });
      setState("done");
    } catch (err) {
      setError(errorMessage(err));
      setState("idle");
    }
  };

  if (state === "done") {
    return (
      <p className={cn("inline-flex items-center gap-2 rounded-full bg-success/10 px-4 py-2 text-[14px] font-medium text-success", className)} role="status">
        <Check className="h-4 w-4" strokeWidth={3} /> You&apos;re on the list. We&apos;ll email you when the app is out.
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("inline-flex items-center gap-2 whitespace-nowrap rounded-full border bg-card/80 px-4 py-2 text-[13.5px] font-medium shadow-sm backdrop-blur transition hover:bg-card", className)}
      >
        <Smartphone className="h-4 w-4 shrink-0 text-primary" />
        <span className="sm:hidden">Mobile app coming soon.</span>
        <span className="hidden sm:inline">Android &amp; iPhone apps are coming.</span>
        <span className="font-semibold text-primary">Join the waitlist</span>
      </button>
    );
  }

  return (
    <form onSubmit={submit} className={cn("mx-auto w-full max-w-md rounded-2xl border bg-card/90 p-4 text-left shadow-sm backdrop-blur sm:max-w-lg", className)}>
      <p className="flex items-center gap-2 text-[14px] font-semibold">
        <Smartphone className="h-4 w-4 shrink-0 text-primary" /> Get an email when the mobile app launches
      </p>
      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
        <label className="sr-only" htmlFor="waitlist-email">
          Email address
        </label>
        <input
          id="waitlist-email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-11 w-full min-w-0 shrink-0 rounded-xl border bg-background px-3.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:flex-1"
        />
        <div className="flex gap-2.5">
          <label className="sr-only" htmlFor="waitlist-platform">
            Your phone
          </label>
          <select
            id="waitlist-platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value as Platform)}
            className="h-11 min-w-0 flex-1 rounded-xl border bg-background px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
          >
            <option value="android">Android</option>
            <option value="ios">iPhone</option>
            <option value="any">Either</option>
          </select>
          <button
            type="submit"
            disabled={state === "busy"}
            className="h-11 flex-1 whitespace-nowrap rounded-xl bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-60 sm:flex-none"
          >
            {state === "busy" ? "Joining…" : "Notify me"}
          </button>
        </div>
      </div>
      {error && (
        <p className="mt-2 text-[13px] text-destructive" role="alert">
          {error}
        </p>
      )}
      <p className="mt-2.5 text-[11.5px] text-muted-foreground">Only used to tell you about the app launch. No spam.</p>
    </form>
  );
}
