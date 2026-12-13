import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // pdfjs-dist: the server reads PDF statements for the mobile app with its Node build (not bundled).
  serverExternalPackages: ["@prisma/client", "pdfjs-dist"],
  experimental: {
    // Keep visited/prefetched pages in the browser for a few minutes, so moving
    // between tabs never waits for the server. (Pages load their data on the
    // client and show their own skeletons, so a cached page shell is never stale.)
    staleTimes: { dynamic: 180, static: 300 },
  },
  // Common alternative addresses for the policy pages.
  async redirects() {
    const to = (sources: string[], destination: string) => sources.map((source) => ({ source, destination, permanent: true }));
    return [
      ...to(["/policy", "/privacy-policy"], "/privacy"),
      ...to(["/terms-and-conditions", "/tos"], "/terms"),
      ...to(["/refund", "/refund-policy", "/cancellation", "/cancellation-policy"], "/refunds"),
      ...to(["/delivery", "/shipping-policy"], "/shipping"),
      ...to(["/contact-us", "/support"], "/contact"),
    ];
  },
};

export default nextConfig;
