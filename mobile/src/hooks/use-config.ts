import { useQuery } from "@tanstack/react-query";
import { api } from "~/lib/api";
import type { PublicEmergency, PublicNotice } from "@/lib/notices";

/** GET /api/mobile/config: sign-in options, admin notices, minimum app version. */
export interface MobileConfig {
  providers: ("google" | "apple")[];
  canReset: boolean;
  signupsOpen: boolean;
  billing: boolean;
  pause: { paused: boolean; message: string };
  notices: PublicNotice[];
  minVersion: string | null;
  /** Changes whenever the logo does (festival logo on, changed or off); older servers leave it out. */
  logoVersion?: string;
  /** Emergency mode: the app shows only its message while it's on (older servers leave it out). */
  emergency?: PublicEmergency;
}

export function useMobileConfig() {
  return useQuery({ queryKey: ["mobile-config"], queryFn: () => api<MobileConfig>("/api/mobile/config"),
    staleTime: 5 * 60_000,
    // Re-checked whenever the app comes back to the front (one request, shared by every user of the config), so emergency mode on or off shows straight away.
    refetchOnWindowFocus: "always",
    // Emergency mode: checked every 20 s while on (to come back quickly), every 10 min otherwise (only while the app is open;
    // coming back to the app checks at once, above, and the server refuses saves during emergency mode anyway).
    refetchInterval: (q) => (q.state.data?.emergency?.on ? 20_000 : 10 * 60_000),
  });
}

/** "1.2.10" < "1.10.0" aware comparison. */
export function versionBelow(a: string, b: string) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0;
  }
  return false;
}
