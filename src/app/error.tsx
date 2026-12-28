"use client";

import { AppErrorFallback } from "@/components/shared/app-error-fallback";

/** A page crashed: show the friendly fallback inside the normal layout (theme and fonts still work). */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <AppErrorFallback error={error} reset={reset} />;
}
