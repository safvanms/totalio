"use client";

import { api } from "@/lib/api-client";

/** Leaves the demo: deletes the demo account and returns to your own one. */
export async function exitDemo() {
  const r = await api<{ restored: boolean }>("/api/demo", { method: "DELETE" });
  window.location.assign(r.restored ? "/settings" : "/login");
}

/** Starts the demo in a separate temporary account with sample data. */
export async function startDemo() {
  await api("/api/demo", { method: "POST" });
  window.location.assign("/dashboard");
}
