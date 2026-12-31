"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ServerCrash } from "lucide-react";
import { SERVER_EVENT, isServerDown } from "@/lib/api-client";
import { SERVER_BANNER } from "@/lib/server-status";

const CHECK_EVERY_MS = 8_000;

/**
 * A calm bar above the page while Totalio's server isn't answering (lib/api-client.ts reports
 * it). It checks /api/health every few seconds, and when the server is back it hides and
 * reloads the data that failed, so nobody has to refresh the page themselves.
 */
export function ServerStatusBanner() {
  const queryClient = useQueryClient();
  const [down, setDown] = useState(isServerDown);

  useEffect(() => {
    const onChange = (e: Event) => setDown((e as CustomEvent<string>).detail === "down");
    window.addEventListener(SERVER_EVENT, onChange);
    return () => window.removeEventListener(SERVER_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!down) return;
    let stopped = false;
    const check = async () => {
      if (navigator.onLine === false) return;
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (res.ok && !stopped) {
          setDown(false);
          void queryClient.invalidateQueries();
        }
      } catch {
        /* still down: the next check */
      }
    };
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [down, queryClient]);

  if (!down) return null;
  return (
    <div className="flex items-center justify-center gap-2 bg-amber-400 px-4 py-2 text-center text-[13px] font-medium text-amber-950" role="status" aria-live="polite">
      <ServerCrash className="h-4 w-4 shrink-0" aria-hidden />
      <span className="text-balance">{SERVER_BANNER}</span>
    </div>
  );
}
