"use client";

import { GeistSans } from "geist/font/sans";
import { AppErrorFallback } from "@/components/shared/app-error-fallback";
import "./globals.css";

/**
 * The root layout itself crashed (or its files failed to load). This replaces the whole
 * page, so it brings its own <html>, styles and dark-mode setting.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" suppressHydrationWarning className={GeistSans.variable}>
      <head>
        {/* Same theme as the app (next-themes keeps it in localStorage "theme"). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("theme");if(t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`,
          }}
        />
        <title>Totalio</title>
      </head>
      <body className="min-h-dvh font-sans">
        <AppErrorFallback error={error} reset={reset} />
      </body>
    </html>
  );
}
