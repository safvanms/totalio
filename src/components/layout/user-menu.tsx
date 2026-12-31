"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, CalendarClock, ChevronRight, Coins, FlaskConical, LogOut, Settings } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/overlays";
import { initials, useUser } from "@/components/auth/user-context";
import { api, errorMessage } from "@/lib/api-client";
import { exitDemo } from "./demo";
import { BusinessBadge } from "@/components/billing/business-badge";
import { useTerms } from "@/hooks/use-terms";
import { forgetKey } from "@/lib/vault/key-store";
import { useTap } from "./app-shell";
import { useUserGuide } from "@/hooks/use-user-guide";
import { focusSection } from "@/hooks/use-section-focus";

export async function signOut(reason = "signedout") {
  await api("/api/auth/logout", { method: "POST" });
  // Encrypted accounts: the unlocked key leaves this device with the session.
  await forgetKey();
  // Full navigation clears every cached query from this account.
  window.location.assign(`/login?reason=${reason}`);
}

export function UserMenu() {
  const user = useUser();
  const t = useTerms();
  const [busy, setBusy] = useState(false);
  const tap = useTap();
  const guideUrl = useUserGuide();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${user.name}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-[13px] font-semibold text-white shadow-sm ring-2 ring-background transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:w-9"
        >
          {initials(user.name, user.email)}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {/* Name + email open the account settings. */}
        <DropdownMenuItem asChild className="block py-2">
          <Link href="/settings?s=account" onClick={tap("/settings")} aria-label={`Account settings for ${user.name}`}>
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium" title={user.name}>
                  {user.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground" title={user.email}>
                  {user.email}
                </span>
                {t.business && <BusinessBadge className="mt-1.5" label="Totalio Business" />}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {user.isDemo && (
          <>
            <DropdownMenuItem
              onSelect={async (e) => {
                e.preventDefault();
                try {
                  await exitDemo();
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
              className="text-violet-600 focus:text-violet-700 dark:text-violet-400"
            >
              <FlaskConical /> Exit demo
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {/* Computers only: on phones the More page lists these. */}
        <DropdownMenuItem asChild className="max-md:hidden">
          <Link href="/budgets#emis" onClick={(e) => (tap("/budgets")(e), focusSection("emis"))}>
            <CalendarClock /> EMIs &amp; bills
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="max-md:hidden">
          <Link href="/budgets#savings" onClick={(e) => (tap("/budgets")(e), focusSection("savings"))}>
            <Coins /> Savings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="max-md:hidden">
          <Link href="/settings" onClick={tap("/settings")}>
            <Settings /> Settings
          </Link>
        </DropdownMenuItem>
        {/* Shown only once the admin has uploaded a guide at /admin/site. */}
        {guideUrl && (
          <DropdownMenuItem asChild className="max-md:hidden">
            <a href={guideUrl} download>
              <BookOpen /> Download user guide
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator className="max-md:hidden" />
        <DropdownMenuItem
          disabled={busy}
          onSelect={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await signOut();
            } catch (err) {
              toast.error(errorMessage(err));
              setBusy(false);
            }
          }}
        >
          <LogOut /> {busy ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
