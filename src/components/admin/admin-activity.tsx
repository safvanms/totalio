"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LogIn, MapPin, NotebookPen, Trash2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Card, Checkbox, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/primitives";
import { EmptyState, ErrorState } from "@/components/shared/common";
import { Pagination } from "@/components/shared/pagination";
import { LinkPendingOverlay } from "@/components/shared/link-pending";
import { EncryptedMark } from "@/components/vault/encrypted-mark";
import { api, errorMessage } from "@/lib/api-client";
import { cn, pluralize } from "@/lib/utils";
import type { AdminDeletedList, AdminDeletedRow, AdminRecentEntryRow, AdminSignInList, AdminSignInMethod, AdminSignInRow } from "@/lib/admin-types";
import { Avatar, describeDevice, fullDate, money, placeLabel, relativeTime } from "./admin-shared";

/* Data ---------------------------------------------------------------- */

function useRecentSignIns(page: number, pageSize: number) {
  return useQuery({
    queryKey: ["admin", "activity", "sign-ins", page, pageSize],
    queryFn: () => api<AdminSignInList>(`/api/admin/activity/sign-ins?page=${page}&pageSize=${pageSize}`),
    placeholderData: keepPreviousData,
  });
}

function useRecentEntries() {
  return useQuery({
    queryKey: ["admin", "activity", "entries"],
    queryFn: () => api<{ rows: AdminRecentEntryRow[] }>("/api/admin/activity/entries"),
  });
}

/* Shared bits ---------------------------------------------------------- */

const METHODS: Record<AdminSignInMethod, { label: string; className: string }> = {
  password: { label: "Password", className: "bg-indigo-500/10 text-indigo-700 ring-indigo-500/25 dark:text-indigo-300" },
  google: { label: "Google", className: "bg-rose-500/10 text-rose-700 ring-rose-500/25 dark:text-rose-300" },
  apple: { label: "Apple", className: "bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-zinc-100" },
};

function MethodBadge({ method }: { method: AdminSignInMethod | null }) {
  if (!method) return <span className="text-xs text-muted-foreground">Not recorded</span>;
  const m = METHODS[method];
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", m.className)}>{m.label}</span>;
}

function CountBadge({ n }: { n: number }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular text-muted-foreground" title={`${pluralize(n, "sign-in")} recorded (the log keeps 13 months)`}>
      {pluralize(n, "sign-in")}
    </span>
  );
}

function Time({ at, never = "Never" }: { at: string | null; never?: string }) {
  return (
    <span title={at ? fullDate(at, true) : undefined} className="whitespace-nowrap">
      {relativeTime(at, never)}
    </span>
  );
}

function UserCell({ id, name, email, size = "md" }: { id: string; name: string; email: string; size?: "sm" | "md" }) {
  return (
    <div className="relative flex min-w-0 items-center gap-3">
      <Avatar name={name} email={email} size={size} />
      <div className="min-w-0">
        <Link href={`/admin/users/${id}`} className="block truncate font-medium hover:underline" title={name}>
          {name}
          <LinkPendingOverlay label="Opening…" />
        </Link>
        <p className="truncate text-xs text-muted-foreground" title={email}>
          {email}
        </p>
      </div>
    </div>
  );
}

function SectionHeader({ icon: Icon, title, description, count }: { icon: React.ComponentType<{ className?: string }>; title: string; description: string; count?: number }) {
  return (
    <div className="flex items-start gap-3 border-b p-3 sm:p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0">
        <p className="font-semibold">
          {title}
          {count !== undefined && <span className="ml-2 text-sm font-normal text-muted-foreground">{count.toLocaleString()}</span>}
        </p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

const ListSkeleton = () => (
  <div className="space-y-3 p-4">
    {Array.from({ length: 5 }).map((_, i) => (
      <Skeleton key={i} className="h-12" />
    ))}
  </div>
);

/* Latest sign-ins ------------------------------------------------------ */

function SignedInFrom({ row }: { row: AdminSignInRow }) {
  const where = placeLabel(row.place);
  return (
    <div className="min-w-0">
      <span className="flex min-w-0 items-center gap-1">
        <MapPin className="h-3 w-3 shrink-0 text-muted-foreground" />
        <span className="truncate">{where ?? "Place unknown"}</span>
      </span>
      <p className="truncate text-xs text-muted-foreground">
        {describeDevice(row.userAgent)}
        {row.ip && <span className="font-mono"> · {row.ip}</span>}
      </p>
    </div>
  );
}

function LastLogout({ row }: { row: AdminSignInRow }) {
  return (
    <div>
      <Time at={row.lastLogoutAt} never="Never signed out" />
      {row.signedIn && (
        <p className="flex items-center gap-1 text-xs text-success">
          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden /> Signed in now
        </p>
      )}
    </div>
  );
}

export function RecentSignInsCard() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const { data, isLoading, isFetching, error, refetch } = useRecentSignIns(page, pageSize);

  return (
    <Card className="overflow-hidden">
      <SectionHeader icon={LogIn} title="Latest sign-ins" description="Each person's most recent sign-in, newest first." count={data?.total} />
      {isLoading ? (
        <ListSkeleton />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} className="m-4" />
      ) : !data || data.rows.length === 0 ? (
        <EmptyState icon={LogIn} title="No sign-ins yet" description="Sign-ins appear here as people use the app." compact />
      ) : (
        <div className={cn("transition-opacity", isFetching && "opacity-60")} aria-busy={isFetching}>
          {/* md+: table */}
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[14rem]">Name</TableHead>
                  <TableHead>Last sign-in</TableHead>
                  <TableHead className="min-w-[12rem]">Signed in from</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Last logout</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <UserCell id={r.id} name={r.name} email={r.email} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">
                          <Time at={r.lastSignInAt} />
                        </span>
                        <CountBadge n={r.signIns} />
                      </div>
                      <p className="whitespace-nowrap text-xs text-muted-foreground">{fullDate(r.lastSignInAt, true)}</p>
                    </TableCell>
                    <TableCell className="max-w-[18rem]">
                      <SignedInFrom row={r} />
                    </TableCell>
                    <TableCell>
                      <MethodBadge method={r.method} />
                    </TableCell>
                    <TableCell>
                      <LastLogout row={r} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Phones: cards */}
          <ul className="divide-y md:hidden">
            {data.rows.map((r) => (
              <li key={r.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <UserCell id={r.id} name={r.name} email={r.email} size="sm" />
                  <MethodBadge method={r.method} />
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Last sign-in</dt>
                    <dd className="flex flex-wrap items-center gap-1.5 font-medium">
                      <Time at={r.lastSignInAt} /> <CountBadge n={r.signIns} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Last logout</dt>
                    <dd className="font-medium">
                      <LastLogout row={r} />
                    </dd>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <dt className="text-muted-foreground">Signed in from</dt>
                    <dd className="font-medium">
                      <SignedInFrom row={r} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>

          <Pagination
            page={data.page}
            pageCount={Math.max(1, Math.ceil(data.total / data.pageSize))}
            pageSize={data.pageSize}
            total={data.total}
            onPage={setPage}
            onPageSize={(s) => {
              setPageSize(s);
              setPage(1);
            }}
            sizes={[10, 20, 50]}
          />
        </div>
      )}
    </Card>
  );
}

/* Latest entries ------------------------------------------------------- */

function EntryCell({ row }: { row: AdminRecentEntryRow }) {
  const e = row.entry;
  return (
    <div className="min-w-0">
      {e.encrypted ? (
        <span className="flex items-center gap-1.5">
          <EncryptedMark className="text-sm" /> <span className="text-muted-foreground">entry added</span>
        </span>
      ) : (
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate font-medium" title={e.particular ?? undefined}>
            {e.particular}
          </span>
          {e.amount !== null && <span className="shrink-0 tabular font-semibold">{money(e.amount, e.currency)}</span>}
        </p>
      )}
      <p className="truncate text-xs text-muted-foreground">
        {e.category && <>{e.category} · </>}
        added <Time at={e.addedAt} />
        {row.weekCount > 1 && <> · {pluralize(row.weekCount, "entry", "entries")} this week</>}
      </p>
    </div>
  );
}

export function RecentEntriesCard() {
  const { data, isLoading, error, refetch } = useRecentEntries();
  const rows = data?.rows ?? [];
  return (
    <Card className="overflow-hidden">
      <SectionHeader icon={NotebookPen} title="Recent entries" description="The 20 people who added an entry most recently, with that entry." />
      {isLoading ? (
        <ListSkeleton />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} className="m-4" />
      ) : rows.length === 0 ? (
        <EmptyState icon={NotebookPen} title="No entries yet" description="Entries appear here as people add expenses." compact />
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead className="min-w-[14rem]">Name</TableHead>
                  <TableHead>Last active</TableHead>
                  <TableHead className="min-w-[16rem]">Entry</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={r.userId}>
                    <TableCell className="tabular text-muted-foreground">{i + 1}</TableCell>
                    <TableCell>
                      <UserCell id={r.userId} name={r.name} email={r.email} />
                    </TableCell>
                    <TableCell className="font-medium">
                      <Time at={r.lastActiveAt} />
                    </TableCell>
                    <TableCell className="max-w-[26rem]">
                      <EntryCell row={r} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="divide-y md:hidden">
            {rows.map((r) => (
              <li key={r.userId} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <UserCell id={r.userId} name={r.name} email={r.email} size="sm" />
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <Time at={r.lastActiveAt} />
                  </span>
                </div>
                <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
                  <EntryCell row={r} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/* Deleted accounts ----------------------------------------------------- */

function useDeletedAccounts(page: number, pageSize: number) {
  return useQuery({
    queryKey: ["admin", "activity", "deleted", page, pageSize],
    queryFn: () => api<AdminDeletedList>(`/api/admin/activity/deleted?page=${page}&pageSize=${pageSize}`),
    placeholderData: keepPreviousData,
  });
}

function useRemoveDeletedAccounts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api<{ removed: number }>("/api/admin/activity/deleted", { method: "DELETE", json: { ids } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin", "activity", "deleted"] }),
  });
}

/** Name and email of a deleted account (no link: the account is gone). */
function GoneUserCell({ row, size = "md" }: { row: AdminDeletedRow; size?: "sm" | "md" }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={row.name} email={row.email} size={size} />
      <div className="min-w-0">
        <p className="truncate font-medium" title={row.name}>
          {row.name}
        </p>
        <p className="truncate text-xs text-muted-foreground" title={row.email}>
          {row.email}
        </p>
      </div>
    </div>
  );
}

function DeletedByBadge({ by }: { by: AdminDeletedRow["deletedBy"] }) {
  return by === "admin" ? (
    <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-500/25 dark:text-amber-300">By admin</span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-500/25 dark:text-rose-300">By the user</span>
  );
}

/** How long the account existed, e.g. "3 days" or "less than a day". */
function lifetime(r: AdminDeletedRow) {
  const days = Math.floor((new Date(r.deletedAt).getTime() - new Date(r.signedUpAt).getTime()) / 86_400_000);
  return days < 1 ? "less than a day" : pluralize(days, "day");
}

function UsageLine({ r }: { r: AdminDeletedRow }) {
  return (
    <span>
      {pluralize(r.expensesAdded, "entry", "entries")}
      {r.everPaid && <span className="font-semibold text-success"> · paid</span>}
    </span>
  );
}

export function DeletedAccountsCard() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const { data, isLoading, isFetching, error, refetch } = useDeletedAccounts(page, pageSize);
  const remove = useRemoveDeletedAccounts();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const rows = data?.rows ?? [];
  const pageSelected = rows.filter((r) => selected.has(r.id)).length;
  const allOnPage: boolean | "indeterminate" = rows.length > 0 && pageSelected === rows.length ? true : pageSelected > 0 ? "indeterminate" : false;
  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const togglePage = (on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of rows) {
        if (on) next.add(r.id);
        else next.delete(r.id);
      }
      return next;
    });
  const n = selected.size;
  const onConfirm = async () => {
    try {
      const { removed } = await remove.mutateAsync([...selected]);
      toast.success(`Removed ${removed} record${removed === 1 ? "" : "s"}`);
      setSelected(new Set());
      setConfirmOpen(false);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Card className="overflow-hidden">
      <SectionHeader
        icon={UserX}
        title="Deleted accounts"
        description={data ? `People who deleted their account (or were deleted by the admin), newest first. ${data.last30.toLocaleString()} in the last 30 days.` : "People who deleted their account (or were deleted by the admin), newest first."}
        count={data?.total}
      />
      {n > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-y bg-primary/5 px-3 py-2 sm:px-4">
          <div className="flex items-center gap-3 text-sm">
            <span className="font-medium">{n.toLocaleString()} selected</span>
            <button type="button" onClick={() => setSelected(new Set())} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
              Clear
            </button>
          </div>
          <Button variant="destructive" size="sm" onClick={() => setConfirmOpen(true)} disabled={n > 100} title={n > 100 ? "Remove at most 100 at a time" : undefined}>
            <Trash2 /> Delete selected
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Remove ${n} record${n === 1 ? "" : "s"} from this list?`}
        description="The accounts are already deleted; this only clears them from the Deleted accounts history. It can't be undone."
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={onConfirm}
      />
      {isLoading ? (
        <ListSkeleton />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} className="m-4" />
      ) : !data || data.rows.length === 0 ? (
        <EmptyState icon={UserX} title="No deleted accounts" description="When someone deletes their account, it's listed here." compact />
      ) : (
        <div className={cn("transition-opacity", isFetching && "opacity-60")} aria-busy={isFetching}>
          {/* md+: table */}
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 pr-0">
                    <Checkbox checked={allOnPage} onCheckedChange={(c) => togglePage(c === true)} aria-label="Select all on this page" />
                  </TableHead>
                  <TableHead className="min-w-[14rem]">Name</TableHead>
                  <TableHead>Deleted</TableHead>
                  <TableHead>Signed up</TableHead>
                  <TableHead>Last sign-in</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Used</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((r) => (
                  <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
                    <TableCell className="w-10 pr-0">
                      <Checkbox checked={selected.has(r.id)} onCheckedChange={(c) => toggle(r.id, c === true)} aria-label={`Select ${r.name}`} />
                    </TableCell>
                    <TableCell>
                      <GoneUserCell row={r} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">
                          <Time at={r.deletedAt} />
                        </span>
                        <DeletedByBadge by={r.deletedBy} />
                      </div>
                      <p className="whitespace-nowrap text-xs text-muted-foreground">{fullDate(r.deletedAt, true)}</p>
                    </TableCell>
                    <TableCell>
                      <span className="whitespace-nowrap">{fullDate(r.signedUpAt)}</span>
                      <p className="text-xs text-muted-foreground">kept it {lifetime(r)}</p>
                    </TableCell>
                    <TableCell>
                      <Time at={r.lastLoginAt} />
                      {placeLabel(r.place) && <p className="truncate text-xs text-muted-foreground">{placeLabel(r.place)}</p>}
                    </TableCell>
                    <TableCell>
                      <MethodBadge method={r.method} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <UsageLine r={r} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Phones: cards */}
          <label className="flex items-center gap-3 border-b px-4 py-2.5 text-sm text-muted-foreground md:hidden">
            <Checkbox checked={allOnPage} onCheckedChange={(c) => togglePage(c === true)} />
            Select all on this page
          </label>
          <ul className="divide-y md:hidden">
            {data.rows.map((r) => (
              <li key={r.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Checkbox checked={selected.has(r.id)} onCheckedChange={(c) => toggle(r.id, c === true)} aria-label={`Select ${r.name}`} />
                    <GoneUserCell row={r} size="sm" />
                  </div>
                  <DeletedByBadge by={r.deletedBy} />
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Deleted</dt>
                    <dd className="font-medium">
                      <Time at={r.deletedAt} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Signed up</dt>
                    <dd className="font-medium">
                      {fullDate(r.signedUpAt)} <span className="font-normal text-muted-foreground">({lifetime(r)})</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Last sign-in</dt>
                    <dd className="font-medium">
                      <Time at={r.lastLoginAt} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Used</dt>
                    <dd className="font-medium">
                      <UsageLine r={r} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>

          <Pagination
            page={data.page}
            pageCount={Math.max(1, Math.ceil(data.total / data.pageSize))}
            pageSize={data.pageSize}
            total={data.total}
            onPage={setPage}
            onPageSize={(s) => {
              setPageSize(s);
              setPage(1);
            }}
            sizes={[10, 20, 50]}
          />
        </div>
      )}
    </Card>
  );
}
