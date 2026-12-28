"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Banknote, MoreHorizontal, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardDescription, CardHeader, CardTitle, Skeleton } from "@/components/ui/primitives";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/overlays";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/common";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CashAmountCard, CashPeriodCard, OverspentCard, useCashPosition } from "./cash-summary";
import { useDeleteCash } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { daysInRange, todayKey } from "@/lib/dates";
import { cn, pluralize } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";
import type { CashEntry } from "@/lib/types";
import { SourceBalancesCard } from "./source-balances";
import { useSourceStyle, type SourceStyle } from "./source-style";

function SourceChip({ style: s }: { style: SourceStyle }) {
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", s.chip)}>
      <s.Icon className="h-4 w-4" />
    </span>
  );
}
import { LoansSection } from "./loans";
import { sourceLabel } from "@/lib/sources";
import { TransferDialog } from "./transfer-dialog";

/**
 * A transfer is two rows (money out of one account, into another). The list
 * shows it once, on the row the money arrives in, with the other account
 * as "from". A half whose partner is missing is shown on its own.
 */
function withTransfersPaired(list: CashEntry[], all: CashEntry[]) {
  const out: { entry: CashEntry; from: CashEntry | null }[] = [];
  for (const e of list) {
    if (!e.transferId) {
      out.push({ entry: e, from: null });
      continue;
    }
    const partner = all.find((o) => o.transferId === e.transferId && o.id !== e.id) ?? null;
    if (e.amount < 0 && partner) continue; // shown with its incoming half
    out.push({ entry: e, from: e.amount > 0 ? partner : null });
  }
  return out;
}

type Status = "active" | "upcoming" | "ended";

function statusOf(e: CashEntry, today: string, inPool: Set<string>): Status {
  if (e.startDate > today) return "upcoming";
  return inPool.has(e.id) ? "active" : "ended";
}

const GROUPS: { status: Status; title: string; description: string }[] = [
  { status: "active", title: "Current period", description: "Counted in your cash in hand today." },
  { status: "upcoming", title: "Upcoming", description: "Counted from their start date." },
  { status: "ended", title: "Past", description: "Their periods are over; nothing carries over." },
];

export function CashView() {
  const { position, entries, points, loading, error } = useCashPosition();
  const styleOf = useSourceStyle();
  const { money, date } = useFormat();
  const openCash = useDialogs((s) => s.openCash);
  const del = useDeleteCash();
  const [deleting, setDeleting] = useState<CashEntry | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const today = todayKey();

  const inPool = useMemo(() => new Set(position.state === "active" ? position.entries.map((e) => e.id) : []), [position]);
  const grouped = useMemo(() => {
    const by: Record<Status, CashEntry[]> = { active: [], upcoming: [], ended: [] };
    for (const e of entries) by[statusOf(e, today, inPool)].push(e);
    by.upcoming.sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
    return by;
  }, [entries, today, inPool]);

  return (
    <>
      <PageHeader
        title="Account"
        // Large screens only; on phones the card below has the Add money button.
        actionsClassName="hidden md:flex"
        actions={
          <Button onClick={() => openCash()}>
            <Plus /> Add money
          </Button>
        }
      />

      {error ? (
        <ErrorState error={error} />
      ) : (
        <>
          {/* Combined balance first, then each account, then the period */}
          <CashAmountCard position={position} loading={loading} />

          {!loading && position.state === "active" && (
            <div className="mt-3 flex items-center justify-between gap-3 sm:mt-5">
              <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Your Accounts</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setTransferOpen(true)}
                className="group gap-2 rounded-full border border-primary/25 bg-primary/10 pl-1 pr-3.5 text-primary shadow-sm hover:border-primary/40 hover:bg-primary/15 hover:text-primary hover:shadow-glow"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform duration-300 group-hover:rotate-180 motion-reduce:transition-none [&_svg]:size-3.5">
                  <ArrowLeftRight />
                </span>
                Transfer
                <span className="hidden font-normal text-primary/70 sm:inline">between accounts</span>
              </Button>
            </div>
          )}
          {!loading && <SourceBalancesCard position={position} points={points} className="mt-2 sm:mt-3" />}

          <div className="mt-3 grid grid-cols-2 gap-3 sm:mt-5 sm:gap-5 lg:grid-cols-4">
            <CashPeriodCard
              position={position}
              loading={loading}
              className={cn("col-span-2", !(position.state === "active" && position.overspent > 0) && "lg:col-span-4")}
            />
            <OverspentCard position={position} className="col-span-2" />
          </div>

          {loading ? (
            <div className="mt-5 space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <Card className="mt-5">
              <EmptyState
                icon={Banknote}
                title="Nothing added yet"
                description="Add your salary, a bonus or any income with the period it should last. Expenses in that period are deducted from it."
                action={
                  <Button onClick={() => openCash()}>
                    <Plus /> Add money
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="mt-5 space-y-5">
              {GROUPS.filter((g) => grouped[g.status].length).map((g) => (
                <Card key={g.status} className="overflow-hidden">
                  <CardHeader>
                    <CardTitle>{g.title}</CardTitle>
                    <CardDescription>{g.description}</CardDescription>
                  </CardHeader>
                  <ul className="divide-y border-t">
                    {withTransfersPaired(grouped[g.status], entries).map(({ entry: e, from }) => {
                      if (e.savingId) {
                        const into = e.amount < 0;
                        return (
                          <li key={e.id} className={cn("flex items-center gap-3 px-4 py-3 sm:px-6", g.status === "ended" && "opacity-75")}>
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
                              <PiggyBank className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                                <span className="truncate">{e.title}</span>
                                <Badge variant="secondary">Savings</Badge>
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {into ? "From" : "Into"} {sourceLabel(e)} · {date(e.startDate)}
                                {e.note ? ` · ${e.note}` : ""}
                              </p>
                            </div>
                            <span className={cn("shrink-0 text-sm font-semibold tabular", !into && "text-success")}>
                              {into ? "−" : "+"}
                              {money(Math.abs(e.amount))}
                            </span>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" aria-label="Actions for this savings entry" className="-mr-2">
                                  <MoreHorizontal />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link href="/budgets#savings">
                                    <PiggyBank /> Open Savings
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => setDeleting(e)} className="text-destructive focus:text-destructive">
                                  <Trash2 /> Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </li>
                        );
                      }
                      if (e.transferId) {
                        const src = from ? sourceLabel(from) : e.amount < 0 ? sourceLabel(e) : "Another account";
                        const dst = from || e.amount > 0 ? sourceLabel(e) : "another account";
                        return (
                          <li key={e.id} className={cn("flex items-center gap-3 px-4 py-3 sm:px-6", g.status === "ended" && "opacity-75")}>
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                              <ArrowLeftRight className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                                <span className="truncate">Transfer</span>
                                <Badge variant="secondary">Contra</Badge>
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {src} → {dst} · {date(e.startDate)}
                                {e.note ? ` · ${e.note}` : ""}
                              </p>
                            </div>
                            <span className="shrink-0 text-sm font-semibold tabular">{money(Math.abs(e.amount))}</span>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" aria-label="Actions for this transfer" className="-mr-2">
                                  <MoreHorizontal />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => setDeleting(e)} className="text-destructive focus:text-destructive">
                                  <Trash2 /> Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </li>
                        );
                      }
                      const days = daysInRange(e.startDate, e.endDate);
                      return (
                        <li key={e.id} className={cn("flex items-center gap-3 px-4 py-3 sm:px-6", g.status === "ended" && "opacity-75")}>
                          <SourceChip style={styleOf(e)} />
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                              <span className="truncate">{e.title}</span>
                              {g.status === "active" && <Badge variant="success">Active</Badge>}
                              {g.status === "upcoming" && <Badge variant="secondary">Upcoming</Badge>}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {sourceLabel(e)} · {e.startDate === e.endDate ? date(e.startDate) : `${date(e.startDate)} – ${date(e.endDate)}`} · {pluralize(days, "day")}
                              {e.note ? ` · ${e.note}` : ""}
                            </p>
                          </div>
                          <span className="shrink-0 text-sm font-semibold tabular">{money(e.amount)}</span>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${e.title}`} className="-mr-2">
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => openCash(e)}>
                                <Pencil /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => setDeleting(e)} className="text-destructive focus:text-destructive">
                                <Trash2 /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* Everyone: borrowing & lending. Business: the Credit Book above it. General: the Credit Book shown locked. */}
      <BorrowOrBook />

      <TransferDialog open={transferOpen} onOpenChange={setTransferOpen} position={position} points={points} />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting?.savingId ? "Delete this savings entry?" : deleting?.transferId ? "Delete this transfer?" : `Delete "${deleting?.title ?? ""}"?`}
        description={
          !deleting
            ? ""
            : deleting.savingId
              ? deleting.amount < 0
                ? `${money(-deleting.amount)} goes back to ${sourceLabel(deleting)} and out of Savings.`
                : `${money(deleting.amount)} goes back into Savings and out of ${sourceLabel(deleting)}.`
              : deleting.transferId
              ? `The ${money(Math.abs(deleting.amount))} goes back to the account it came from. Your total balance doesn't change.`
              : `${money(deleting.amount)} will no longer count towards your balance (${sourceLabel(deleting)}). Your expenses are not affected.`
        }
        loading={del.isPending}
        onConfirm={async () => {
          if (!deleting) return;
          await del.mutateAsync(deleting.id);
          toast.success("Deleted");
          setDeleting(null);
        }}
      />
    </>
  );
}

/** Borrowing & lending, for everyone (the Business Credit Book has its own page). */
function BorrowOrBook() {
  return <LoansSection />;
}
