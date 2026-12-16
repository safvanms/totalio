import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** /sitemap.xml: the public pages search engines should know about. */
export default function sitemap(): MetadataRoute.Sitemap {
  const policiesUpdated = new Date(SITE.updated);
  const updated = Number.isNaN(policiesUpdated.getTime()) ? new Date() : policiesUpdated;
  const page = (path: string, priority: number, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"], lastModified = new Date()) => ({
    url: `${SITE.url}${path}`,
    lastModified,
    changeFrequency,
    priority,
  });
  return [
    page("", 1, "weekly"),
    page("/money-management-app", 0.9, "monthly"),
    page("/expense-tracker", 0.9, "monthly"),
    page("/business-expense-tracker", 0.9, "monthly"),
    page("/pricing", 0.9, "monthly"),
    page("/demo", 0.8, "monthly"),
    page("/signup", 0.8, "monthly"),
    page("/login", 0.5, "monthly"),
    page("/contact", 0.5, "yearly", updated),
    page("/terms", 0.3, "yearly", updated),
    page("/privacy", 0.3, "yearly", updated),
    page("/security", 0.4, "yearly", updated),
    page("/refunds", 0.3, "yearly", updated),
    page("/shipping", 0.2, "yearly", updated),
  ];
}
