"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

/** The user guide's download link, or null when the admin hasn't uploaded one. */
export function useUserGuide(): string | null {
  const { data } = useQuery({
    queryKey: ["user-guide"],
    queryFn: () => api<{ url: string } | null>("/api/user-guide/info"),
    staleTime: 5 * 60_000,
  });
  return data?.url ?? null;
}
