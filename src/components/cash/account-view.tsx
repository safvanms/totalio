"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, PiggyBank, Plus, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { EmptyState, ErrorState } from "@/components/shared/common";
import { useCategories } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { accountActivity, byDay, type ActivityRow } from "@/lib/account-activity";
import { accountKeyFromSlug } from "@/lib/bank-cards";
import { balancesBySource } from "@/lib/cash";
import { cn } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";
import { BankActions } from "./bank-actions";
import { BankCard } from "./bank-card";
import { useCashPosition } from "./cash-summary";
import { spentShare } from "./source-balances";

const LOOK: Record<ActivityRow["kind"], { icon: React.ComponentType<{ className?: string }>; tint: string; label: string }> = {
  added: { icon: ArrowDownLeft, tint: "bg-success/10 text-success", label: "Money added" },
  "transfer-in": { icon: ArrowLeftRight, tint: "bg-sky-500/10 text-sky-600 dark:text-sky-400", label: "Transfer in" },
  "transfer-out": { icon: ArrowLeftRight, tint: "bg-muted text-muted-foreground", label: "Transfer out" },
  "to-savings": { icon: PiggyBank, tint: "bg-violet-500/10 text-violet-600 dark:text-violet-400", label: "Into Savings" },
  "from-savings": { icon: PiggyBank, tint: "bg-success/10 text-success", label: "From Savings" },
  expense: { icon: ArrowUpRight, tint: "bg-rose-500/10 text-rose-600 dark:text-rose-400", label: "Expense" },
};

/**
 * One account (Account › tap a card): its card stays at the top while the
 * transactions of the current period scroll underneath.
 */
export function AccountView({ slug }: { slug: string }) {
  const key = accountKeyFromSlug(slug);
  const router = useRouter();
  const { position, entries, points, loading, error } = useCashPosition();
  const { data: categories = [] } = useCategories();
  const { money, date } = useFormat();
  const openCash = useDialogs((s) => s.openCash);
  const showExpense = useDialogs((s) => s.showExpense);

  const rows = useMemo(() => balancesBySource(position, points), [position, points]);
  const account = rows.find((r) => r.key === key) ?? null;
  const activity = useMemo(() => accountActivity(key, position, entries, points), [key, position, entries, points]);
  const days = useMemo(() => byDay(activity), [activity]);
  const ledger = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  // Renamed, deleted or no longer in this period: back to the list.
  useEffect(() => {
    if (!loading && !error && !account) router.replace("/cash");
  }, [loading, error, account, router]);

  const moved = account ? account.transferredIn - account.transferredOut : 0;

  return (
    <>
      <div className="mb-3 flex items-center gap-2 sm:mb-4">
        <Button asChild variant="ghost" size="sm" className="-ml-2 gap-1.5 text-muted-foreground">
          <Link href="/cash">
            <ArrowLeft /> Account
          </Link>
        </Button>
      </div>

      {error ? (
        <ErrorState error={error} />
      ) : loading || !account ? (
        <div className="space-y-4">
          <Skeleton className="aspect-[1160/730] rounded-[20px] sm:max-w-md" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start lg:gap-8">
          {/* The card, fixed at the top while the list scrolls (beside it on big screens). */}
          <div className="sticky top-[calc(env(safe-area-inset-top,0px)+3.5rem)] z-10 -mx-4 bg-background/85 px-4 pb-3 pt-1 backdrop-blur-md sm:-mx-6 sm:px-6 md:top-16 lg:mx-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none">
            <div className="sm:max-w-md lg:max-w-none">
            <BankCard
              source={account}
              balance={account.balance}
              share={spentShare(account)}
              actions={account.sourceType === "BANK" ? <span className="[&_button]:text-white [&_button:hover]:bg-white/15 [&_button]:ml-0 [&_button]:mr-0"><BankActions bank={account} others={rows} /></span> : null}
            />
            <Button className="mt-3 w-full" onClick={() => openCash(null, { sourceType: account.sourceType, bankName: account.bankName })}>
              <Plus /> Add money
            </Button>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Stat label="Added" value={money(account.added)} className="text-success" />
              <Stat label="Moved" value={`${moved > 0 ? "+" : moved < 0 ? "−" : ""}${money(Math.abs(moved))}`} />
              <Stat label="Spent" value={money(account.spent)} className="text-rose-600 dark:text-rose-400" />
            </dl>
            </div>
          </div>

          <section aria-label="Transactions" className="mt-2 lg:mt-0">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold tracking-tight">Transactions</h2>
              {position.state === "active" && (
                <p className="truncate text-xs text-muted-foreground">
                  {date(position.from)} – {date(position.to)}
                </p>
              )}
            </div>
            {days.length === 0 ? (
              <Card>
                <EmptyState
                  icon={ReceiptText}
                  title="No transactions yet"
                  description="Money added to this account, transfers and the expenses paid from it this period show here."
                  action={
                    <Button onClick={() => openCash(null, { sourceType: account.sourceType, bankName: account.bankName })}>
                      <Plus /> Add money
                    </Button>
                  }
                />
              </Card>
            ) : (
              <div className="space-y-4">
                {days.map((d) => (
                  <div key={d.date}>
                    <p className="mb-1.5 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{date(d.date)}</p>
                    <Card className="overflow-hidden">
                      <ul className="divide-y">
                        {d.rows.map((r) => {
                          const look = LOOK[r.kind];
                          const sub =
                            r.kind === "expense"
                              ? (r.categoryId && ledger.get(r.categoryId)) || look.label
                              : r.kind === "transfer-in"
                                ? `From ${r.other ?? "another account"}`
                                : r.kind === "transfer-out"
                                  ? `To ${r.other ?? "another account"}`
                                  : look.label;
                          const open = r.kind === "expense" ? () => showExpense(r.id) : r.kind === "added" && r.entry ? () => openCash(r.entry) : null;
                          const body = (
                            <>
                              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", look.tint)}>
                                <look.icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">{r.title}</span>
                                <span className="block truncate text-xs text-muted-foreground">
                                  {sub}
                                  {r.note ? ` · ${r.note}` : ""}
                                </span>
                              </span>
                              <span className={cn("tabular shrink-0 text-sm font-semibold", r.amount > 0 ? "text-success" : r.kind === "expense" && "text-rose-600 dark:text-rose-400")}>
                                {r.amount > 0 ? "+" : "−"}
                                {money(Math.abs(r.amount))}
                              </span>
                            </>
                          );
                          return (
                            <li key={`${r.kind}-${r.id}`}>
                              {open ? (
                                <button type="button" onClick={open} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/60 focus-visible:bg-accent focus-visible:outline-none">
                                  {body}
                                </button>
                              ) : (
                                <div className="flex items-center gap-3 px-4 py-3">{body}</div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </Card>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-2 py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={cn("tabular mt-0.5 truncate text-sm font-semibold", className)}>{value}</dd>
    </div>
  );
}
