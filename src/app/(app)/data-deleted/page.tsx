"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutDashboard, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImportDataButton } from "@/components/data/data-transfer";
import { OutcomeCard } from "@/components/shared/outcome-card";
import { useCategories } from "@/hooks/use-data";
import { useDialogs } from "@/stores/dialog-store";

/** Shown after Settings → Danger zone → "Delete all data", until there's data again. */
export default function DataDeletedPage() {
  const openCategory = useDialogs((s) => s.openCategory);
  const router = useRouter();
  const { data: categories, isFetching } = useCategories();

  // A category was made (or a backup imported): the clean slate is over, so move on to it.
  // Waits for a settled list, so the categories cached from before the delete never count.
  useEffect(() => {
    if (isFetching || !categories?.length) return;
    router.replace(categories.length === 1 ? `/categories/${categories[0].id}` : "/dashboard");
  }, [categories, isFetching, router]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-6 sm:py-12">
      <OutcomeCard
        icon={Trash2}
        title="All your data has been deleted."
        description="You have a clean slate. Your account and settings are still here, ready when you are. ✨"
        done={["Categories and formulas removed", "Expenses and money added removed", "Your account, plan and preferences are kept"]}
      >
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
      </OutcomeCard>
    </div>
  );
}
