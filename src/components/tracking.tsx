"use client";

import { useEffect } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { flushQueuedSignUp, initTracking, trackPageView } from "@/lib/tracking";

/**
 * Loads the Meta Pixel and Google Analytics 4 (whichever has an ID) and sends a
 * Meta PageView on every route change. Not on /admin. The root layout passes no
 * IDs outside production, so development and preview deployments send nothing.
 */
export function Tracking({ metaPixelId, gaId }: { metaPixelId?: string; gaId?: string }) {
  const pathname = usePathname();
  const off = !pathname || pathname.startsWith("/admin");

  useEffect(() => {
    if (off) return;
    initTracking({ metaPixelId, gaId });
    trackPageView();
    flushQueuedSignUp();
  }, [off, pathname, metaPixelId, gaId]);

  if (off) return null;
  return (
    <>
      {metaPixelId && <Script id="meta-pixel" src="https://connect.facebook.net/en_US/fbevents.js" strategy="afterInteractive" />}
      {gaId && <Script id="ga4" src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`} strategy="afterInteractive" />}
    </>
  );
}
