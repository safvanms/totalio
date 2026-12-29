import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "@/components/providers";
import { Tracking } from "@/components/tracking";
import { RecoveryScript } from "@/components/shared/recovery-script";
import { SITE, TRACKING } from "@/lib/site";
import "./globals.css";

/**
 * Absolute site URL, so link previews (WhatsApp, Slack, iMessage…) get a full
 * image URL and canonical links use the real domain. Set NEXT_PUBLIC_SITE_URL to
 * override; otherwise production uses SITE.url and previews their own address.
 */
function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  // Production always uses the real domain (www.totalio.in), so canonical links never point at a
  // *.vercel.app or bare-domain address, which search engines would treat as duplicate pages.
  const raw =
    explicit ||
    (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview"
      ? SITE.url
      : vercel
        ? `https://${vercel}`
        : `http://localhost:${process.env.PORT ?? 3000}`);
  try {
    return new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return new URL("http://localhost:3000");
  }
}

const description =
  "Totalio is an online money management and money tracking app for personal and business use. Track daily expenses and income, cash and bank balances, borrowing and lending, with ledgers, charts and reports. Totalio Business adds end-to-end encryption.";
const title = "Totalio · Money Management & Expense Tracker App";

const indexable = process.env.VERCEL_ENV !== "preview";

/**
 * Meta Pixel and Google Analytics 4 (IDs in src/lib/site.ts): production only,
 * so local development and preview deployments never send events.
 */
const tracked = process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview";
const metaPixelId = tracked ? TRACKING.metaPixelId || undefined : undefined;
const gaId = tracked ? TRACKING.gaMeasurementId || undefined : undefined;

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: title, template: "%s · Totalio" },
  description,
  applicationName: "Totalio",
  keywords: [
    "money management",
    "money management app",
    "online money management",
    "money tracking",
    "money tracking app",
    "money tracker",
    "expense tracker",
    "personal expense tracker",
    "daily expense tracker",
    "money manager",
    "budget app",
    "budget planner",
    "spending tracker",
    "personal finance app",
    "track expenses online",
    "cash and bank balance tracker",
    "loan and lending tracker",
    "business expense tracker",
    "small business accounting app",
    "business money management",
    "income and expense tracker for business",
    "ledger app",
    "shop expense tracker",
    "encrypted finance app",
    "Totalio",
    "Totalio Business",
  ],
  authors: [{ name: SITE.owner, url: SITE.url }],
  creator: SITE.owner,
  publisher: SITE.owner,
  category: "finance",
  formatDetection: { telephone: false, email: false, address: false },
  // Preview deployments stay out of search results; only the real site is indexed.
  robots: {
    index: indexable,
    follow: indexable,
    googleBot: { index: indexable, follow: indexable, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  // Set GOOGLE_SITE_VERIFICATION / BING_SITE_VERIFICATION to the codes from Search Console / Bing Webmaster Tools.
  verification: {
    // Public code from Search Console (not a secret); the env var can override it.
    google: process.env.GOOGLE_SITE_VERIFICATION || "MASEr3SSeJt16D57wuBw7_EfPvr_Ugojl0neyVl3zVU",
    ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } } : {}),
  },
  openGraph: {
    type: "website",
    siteName: "Totalio",
    title,
    description,
    url: "/",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
  appleWebApp: { title: "Totalio", capable: true, statusBarStyle: "default" },
  // Next.js 15 emits only the standard "mobile-web-app-capable"; older iOS still looks for the Apple one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0d14" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        {/* Runs before the app: never leaves Next's bare "Application error" screen up (see the file). */}
        <RecoveryScript />
      </head>
      <body className="min-h-dvh font-sans">
        <Providers>{children}</Providers>
        <Tracking metaPixelId={metaPixelId} gaId={gaId} />
      </body>
    </html>
  );
}
