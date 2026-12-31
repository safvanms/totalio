"use client";

import { Suspense, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider, useTheme } from "next-themes";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlays";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { ApiRequestError } from "@/lib/api-client";
import { EmergencyGate } from "@/components/shared/emergency-screen";

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{ classNames: { toast: "!rounded-xl !text-sm" } }}
    />
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => {
    const qc = new QueryClient({
      defaultOptions: {
        // Each thing loads once and is shown from memory after that, also when you come back to a page,
        // to keep database work down. Reloading the browser page starts fresh and fetches everything again;
        // a save refreshes what it changed. lib/api-client already retries dropped connections and brief
        // outages; retry is one more try for anything else.
        queries: { staleTime: Infinity, gcTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: (n, e) => n < 1 && !(e instanceof ApiRequestError && (e.status === 0 || e.status >= 400)) },
        mutations: { retry: 0 },
      },
    });
    return qc;
  });
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <TooltipProvider delayDuration={250}>
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <EmergencyGate>{children}</EmergencyGate>
          <ThemedToaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
