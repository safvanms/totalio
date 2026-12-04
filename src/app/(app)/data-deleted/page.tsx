"use client";

import Link from "next/link";
import { CheckCircle2, LayoutDashboard, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { ImportDataButton } from "@/components/data/data-transfer";
import { useDialogs } from "@/stores/dialog-store";

/** Shown after Settings → Danger zone → "Delete all data". */
export default function DataDeletedPage() {
  const openCategory = useDialogs((s) => s.openCategory);
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-6 text-center sm:py-12">
      <Card className="relative w-full overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl" aria-hidden />
        <div className="relative">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white shadow-glow animate-pop-in">
            <Trash2 className="h-7 w-7" />
          </div>
          <h1 className="mt-6 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">All your data has been deleted.</h1>
          <p className="mt-2 text-balance text-muted-foreground">You have a clean slate. Your account and settings are still here, ready when you are. ✨</p>

          <ul className="mt-6 space-y-2 rounded-2xl bg-muted/50 p-4 text-left text-sm">
            {[
              "Categories and formulas removed",
              "Expenses and money added removed",
              "Your account, plan and preferences are kept",
            ].map((t) => (
              <li key={t} className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <span>{t}</span>
              </li>
            ))}
          </ul>

          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5" /> Start again
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 [&_button]:w-full">
            <Button onClick={() => openCategory({ type: "NORMAL" })}>
              <Plus /> Create a category
            </Button>
            <ImportDataButton label="Import a backup" size="default" />
          </div>
          <Button asChild variant="ghost" className="mt-2 w-full text-muted-foreground">
            <Link href="/dashboard">
              <LayoutDashboard /> Go to dashboard
            </Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
