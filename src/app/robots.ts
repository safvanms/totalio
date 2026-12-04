import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/**
 * /robots.txt: search engines may crawl the public pages (home, pricing,
 * policies, sign up / sign in). The signed-in app, the admin area and the API
 * are private, so they are kept out of search results.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/admin",
          "/dashboard",
          "/expenses",
          "/categories",
          "/cash",
          "/reports",
          "/settings",
          "/formula-builder",
          "/data-deleted",
          "/reset-password",
          "/verify-email",
          "/goodbye",
        ],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
