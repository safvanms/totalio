import type { VaultStatusDto } from "@/stores/vault-store";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "~/lib/api";
import { PAYMENTS } from "~/lib/config";
import { on } from "~/lib/events";
import { useAuth } from "~/stores/auth-store";
import type { BillingStatus, PaymentRow } from "@/lib/billing";

/* The website's billing hooks (components/billing/billing.tsx: useBilling, usePlan, usePaidAccess, useLocked). */
export const BILLING_KEY = ["billing"] as const;

type BillingData = { billing: BillingStatus; payments: PaymentRow[] };

/** Paid and not in its last days, or billing off: nothing to watch for. */
export function billingSettled(b: Pick<BillingStatus, "state" | "endingSoon"> | undefined) {
  return !!b && (b.state === "off" || (b.state === "paid" && !b.endingSoon));
}

/** Payments off (store builds): nothing can be bought here, so every pay/upgrade button hides itself. */
const noPaying = (d: BillingData): BillingData => (PAYMENTS ? d : { ...d, billing: { ...d.billing, canPay: false, upgrade: null } });

export function useBilling() {
  return useQuery({
    queryKey: BILLING_KEY,
    queryFn: () => api<BillingData>("/api/billing"),
    select: noPaying,
    // A paid plan can't change by itself before it ends (a 402 from the server or a payment
    // refreshes it at once, as does coming back to the app): no polling. Otherwise hourly.
    refetchInterval: (q) => (billingSettled(q.state.data?.billing) ? false : 60 * 60_000),
  });
}

/** Refresh the plan when the server answers 402 anywhere. Mount once. */
export function useBillingEvents() {
  const qc = useQueryClient();
  useEffect(() => on("billing", () => void qc.invalidateQueries({ queryKey: BILLING_KEY })), [qc]);
}

export function usePlan(): BillingStatus | null {
  return useBilling().data?.billing ?? null;
}

export function usePaidAccess(): "ok" | "demo" | "upgrade" {
  const user = useAuth((s) => s.user);
  const plan = usePlan();
  if (user?.isDemo) return "demo";
  return plan?.state === "free" || plan?.state === "locked" ? "upgrade" : "ok";
}

export function useLocked(): boolean {
  const user = useAuth((s) => s.user);
  const plan = usePlan();
  return !!plan && plan.state === "locked" && !user?.viaAdmin;
}

/** Totalio Business end-to-end encryption: the account's status and its locked keys (opened with the passphrase, see lib/vault.ts). */
export function useVaultStatus() {
  return useQuery({ queryKey: ["vault-status"], queryFn: () => api<VaultStatusDto>("/api/vault"), staleTime: 10 * 60_000 });
}
