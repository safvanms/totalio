import type { MetadataRoute } from "next";

/**
 * Web app manifest for "Add to Home Screen". `scope: "/"` keeps every page
 * inside the installed app; without it iPhone treats the page the app was
 * added from (e.g. /dashboard) as the whole app and opens all other pages in
 * an in-app Safari view.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Totalio",
    short_name: "Totalio",
    description: "Track personal and business expenses, income, cash and bank balances, and see where your money goes.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f8fc",
    theme_color: "#f7f8fc",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
