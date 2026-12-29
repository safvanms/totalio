"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Activity,
  BadgeCheck,
  Ban,
  CalendarX,
  Crown,
  Eye,
  Hourglass,
  Moon,
  Sparkles,
  TimerOff,
  LogIn,
  LogOut,
  MoreHorizontal,
  Search,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/overlays";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/common";
import { Pagination } from "@/components/shared/pagination";
import { LinkPendingOverlay } from "@/components/shared/link-pending";
import { errorMessage } from "@/lib/api-client";
import { cn, pluralize } from "@/lib/utils";
import type { AdminFilter, AdminSort, AdminUserRow } from "@/lib/admin-types";
import {
  Avatar,
  DeleteUserDialog,
  relativeTime,
  fullDate,
  SuspendDialog,
  useAdminAction,
  useAdminUsers,
  UserBadges,
  type AdminListQuery,
} from "./admin-shared";
import { openAccount } from "./open-account";
import { DeletedAccountsCard, RecentEntriesCard, RecentSignInsCard } from "./admin-activity";
import { BusinessBadge } from "@/components/billing/business-badge";

const FILTERS: { value: AdminFilter; label: string; hint?: string }[] = [
  { value: "all", label: "All users" },
  { value: "subscribed", label: "Subscribed", hint: "Paid plan active right now" },
  { value: "general", label: "General plan", hint: "Subscribed on the General plan" },
  { value: "business", label: "Business plan", hint: "Subscribed on the Business plan" },
  { value: "limit", label: "Limit reached, not subscribed", hint: "Free plan used up and never paid" },
  { value: "expired", label: "Plan expired", hint: "Paid before; the year has run out" },
  { value: "free", label: "On free plan", hint: "Still within the free days or entries" },
  { value: "frequent", label: "Frequent users", hint: "Used the app on 4+ different days in the last 14" },
  { value: "sleeping", label: "Sleeping users", hint: "Signed up but never added anything" },
  { value: "dormant", label: "Dormant (30 days)", hint: "Used the app before, nothing in the last 30 days" },
  { value: "new", label: "New (7 days)", hint: "Signed up in the last 7 days" },
  { value: "active", label: "Signed in (30 days)" },
  { value: "inactive", label: "Not signed in (30 days)" },
  { value: "suspended", label: "Suspended" },
  { value: "locked", label: "Locked" },
];

const PLAN_BADGE: Record<AdminUserRow["planState"], { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
  subscribed: { label: "Subscribed", variant: "success" },
  limit: { label: "Limit reached", variant: "warning" },
  expired: { label: "Expired", variant: "destructive" },
  free: { label: "Free", variant: "secondary" },
};

/** Crown beside the name of anyone on an active paid plan: gold for Business, grey for General. */
function PlanCrown({ user }: { user: AdminUserRow }) {
  if (user.planState !== "subscribed") return null;
  const label = user.business ? "Business plan" : "General plan";
  return (
    <span title={label} className="inline-flex shrink-0">
      <Crown className={cn("h-4 w-4", user.business ? "fill-amber-400 text-amber-500" : "fill-slate-300 text-slate-400 dark:fill-slate-400 dark:text-slate-300")} aria-label={label} />
    </span>
  );
}

/** A summary card that, when clicked, shows the matching users in the list below. */

/** A compact, clickable count: icon chip, number, label. The longer explanation is the tooltip. */
function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  active,
  loading,
  onClick,
}: {
  label: string;
  value: number | undefined;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  active?: boolean;
  loading?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={hint}
      className={cn(
        "flex min-w-0 items-center gap-2.5 rounded-lg border bg-background/40 px-2.5 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-primary bg-primary/5 ring-1 ring-primary",
      )}
    >
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md", tone)}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        {loading ? <Skeleton className="h-5 w-8" /> : <span className="tabular block text-lg font-semibold leading-tight">{value?.toLocaleString() ?? "—"}</span>}
        <span className="block truncate text-[11px] leading-tight text-muted-foreground sm:text-xs">{label}</span>
      </span>
    </button>
  );
}

/** One figure in the summary strip. */
function Kpi({ label, value, sub, loading }: { label: string; value: string | undefined; sub?: string; loading?: boolean }) {
  return (
    <div className="min-w-0 px-4 py-3 sm:px-5">
      <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
      {loading ? <Skeleton className="mt-1 h-7 w-14" /> : <p className="tabular mt-0.5 text-2xl font-semibold tracking-tight">{value ?? "—"}</p>}
      {sub && !loading && <p className="truncate text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

/** Where every account sits, plan-wise: one bar, segments in the plan tiles' colours. */
function PlanMix({ parts, total }: { parts: { key: string; label: string; value: number; color: string }[]; total: number }) {
  const shown = parts.filter((p) => p.value > 0);
  if (!total || !shown.length) return <div className="h-2.5 rounded-full bg-muted" />;
  return (
    <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={shown.map((p) => `${p.label} ${p.value}`).join(", ")}>
      {shown.map((p) => (
        <div
          key={p.key}
          className={cn("h-full first:rounded-l-full last:rounded-r-full", p.color)}
          style={{ flexGrow: p.value, flexBasis: 0, minWidth: 6 }}
          title={`${p.label}: ${p.value.toLocaleString()} (${Math.round((p.value / total) * 100)}%)`}
        />
      ))}
    </div>
  );
}

const SORTS: { value: AdminSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name", label: "Name" },
  { value: "lastLogin", label: "Last sign-in" },
  { value: "expenses", label: "Most expenses" },
];

export function AdminUsersView() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<AdminListQuery>({ q: "", filter: "all", sort: "newest", page: 1, pageSize: 20 });
  const { data, isLoading, isFetching, error, refetch } = useAdminUsers(query);

  // Debounce typing into the query.
  useEffect(() => {
    const t = setTimeout(() => setQuery((q) => (q.q === search.trim() ? q : { ...q, q: search.trim(), page: 1 })), 250);
    return () => clearTimeout(t);
  }, [search]);

  const set = (patch: Partial<AdminListQuery>) => setQuery((q) => ({ ...q, page: 1, ...patch }));
  const t = data?.totals;
  const listRef = useRef<HTMLDivElement>(null);
  /** Card click: show that group in the list (click again for everyone). */
  const show = (filter: AdminFilter) => {
    set({ filter: query.filter === filter ? "all" : filter });
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const pct = (n: number) => (t?.users ? `${Math.round((n / t.users) * 100)}% of users` : undefined);
  const activeFilter = FILTERS.find((f) => f.value === query.filter);

  return (
    <>
      <PageHeader title="Users" />

      {/* Summary */}
      <Card className="mb-3 grid grid-cols-2 divide-border overflow-hidden sm:mb-4 sm:grid-cols-4 sm:divide-x [&>*:nth-child(n+3)]:border-t sm:[&>*:nth-child(n+3)]:border-t-0">
        <button type="button" onClick={() => set({ filter: "all" })} aria-pressed={query.filter === "all"} className={cn("text-left transition-colors hover:bg-muted/50", query.filter === "all" && "bg-primary/5")}>
          <Kpi label="Total users" value={t?.users.toLocaleString()} sub={t ? `+${t.newLast30.toLocaleString()} in the last 30 days` : undefined} loading={isLoading} />
        </button>
        <Kpi label="Paying" value={t?.subscribed.toLocaleString()} sub={t ? pct(t.subscribed) : undefined} loading={isLoading} />
        <Kpi label="Signed in (30 days)" value={t?.activeLast30.toLocaleString()} sub={t ? pct(t.activeLast30) : undefined} loading={isLoading} />
        <Kpi label="Expenses" value={t?.expenses.toLocaleString()} sub="Across all users" loading={isLoading} />
      </Card>

      <div className="mb-5 grid gap-3 sm:gap-4 xl:grid-cols-2">
        {/* Plans */}
        <Card className="p-3 sm:p-4">
          <div className="mb-2.5 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">Plans</h2>
            <p className="text-[11px] text-muted-foreground">Click a group to list its users</p>
          </div>
          <PlanMix
            total={t?.users ?? 0}
            parts={[
              { key: "business", label: "Business plan", value: t?.business ?? 0, color: "bg-amber-400" },
              { key: "general", label: "General plan", value: t?.general ?? 0, color: "bg-slate-400" },
              { key: "limit", label: "Limit reached", value: t?.limit ?? 0, color: "bg-orange-500" },
              { key: "expired", label: "Plan expired", value: t?.expired ?? 0, color: "bg-rose-500" },
              { key: "free", label: "Free plan", value: t?.free ?? 0, color: "bg-sky-500" },
            ]}
          />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <StatTile label="Business plan" value={t?.business} hint="Subscribed on Business" icon={Crown} tone="bg-amber-400/15 text-amber-500 dark:text-amber-400" active={query.filter === "business"} loading={isLoading} onClick={() => show("business")} />
            <StatTile label="General plan" value={t?.general} hint="Subscribed on General" icon={Crown} tone="bg-slate-400/15 text-slate-500 dark:text-slate-300" active={query.filter === "general"} loading={isLoading} onClick={() => show("general")} />
            <StatTile label="All subscribed" value={t?.subscribed} hint="General and Business together" icon={BadgeCheck} tone="bg-success/10 text-success" active={query.filter === "subscribed"} loading={isLoading} onClick={() => show("subscribed")} />
            <StatTile label="Limit reached" value={t?.limit} hint="Free plan used up, never paid" icon={Hourglass} tone="bg-orange-500/10 text-orange-600 dark:text-orange-400" active={query.filter === "limit"} loading={isLoading} onClick={() => show("limit")} />
            <StatTile label="Plan expired" value={t?.expired} hint="Paid before, not renewed" icon={CalendarX} tone="bg-rose-500/10 text-rose-600 dark:text-rose-400" active={query.filter === "expired"} loading={isLoading} onClick={() => show("expired")} />
            <StatTile label="Free plan" value={t?.free} hint="Still within free limits" icon={Sparkles} tone="bg-sky-500/10 text-sky-600 dark:text-sky-400" active={query.filter === "free"} loading={isLoading} onClick={() => show("free")} />
          </div>
        </Card>

        {/* Activity */}
        <Card className="p-3 sm:p-4">
          <div className="mb-2.5 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">Activity</h2>
            <p className="text-[11px] text-muted-foreground">Hover a group for what it means</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <StatTile label="Frequent" value={t?.frequent} hint="Used the app on 4+ different days in the last 14" icon={Activity} tone="bg-success/10 text-success" active={query.filter === "frequent"} loading={isLoading} onClick={() => show("frequent")} />
            <StatTile label="Signed in (30d)" value={t?.activeLast30} hint="Signed in during the last 30 days" icon={UserCheck} tone="bg-primary/10 text-primary" active={query.filter === "active"} loading={isLoading} onClick={() => show("active")} />
            <StatTile label="New (7d)" value={t?.newLast7} hint="Signed up in the last 7 days" icon={UserPlus} tone="bg-violet-500/10 text-violet-600 dark:text-violet-400" active={query.filter === "new"} loading={isLoading} onClick={() => show("new")} />
            <StatTile label="Sleeping" value={t?.sleeping} hint="Signed up, never added anything" icon={Moon} tone="bg-slate-500/10 text-slate-600 dark:text-slate-300" active={query.filter === "sleeping"} loading={isLoading} onClick={() => show("sleeping")} />
            <StatTile label="Dormant (30d)" value={t?.dormant} hint="Used before, quiet for 30 days" icon={TimerOff} tone="bg-amber-500/10 text-amber-600 dark:text-amber-400" active={query.filter === "dormant"} loading={isLoading} onClick={() => show("dormant")} />
            <StatTile label="Suspended" value={t?.suspended} hint={t ? `Suspended accounts · ${t.locked} locked right now` : "Suspended accounts"} icon={Ban} tone="bg-rose-500/10 text-rose-600 dark:text-rose-400" active={query.filter === "suspended"} loading={isLoading} onClick={() => show("suspended")} />
          </div>
        </Card>
      </div>

      <Card ref={listRef} className="scroll-mt-20 overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b px-3 pt-3 sm:px-4 sm:pt-4">
          <p className="font-semibold">
            {activeFilter?.label ?? "All users"}
            {data && <span className="ml-2 text-sm font-normal text-muted-foreground">{data.total.toLocaleString()}</span>}
          </p>
          {activeFilter?.hint && <p className="pb-3 text-xs text-muted-foreground sm:pb-4">{activeFilter.hint}</p>}
        </div>
        <div className="flex flex-col gap-2.5 border-b p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email" className="pl-9 pr-9" aria-label="Search users" />
            {search && (
              <button type="button" onClick={() => setSearch("")} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted" aria-label="Clear search">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center">
            <Select value={query.filter} onValueChange={(v) => set({ filter: v as AdminFilter })}>
              <SelectTrigger className="sm:w-60" aria-label="Show users">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FILTERS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={query.sort} onValueChange={(v) => set({ sort: v as AdminSort })}>
              <SelectTrigger className="sm:w-44" aria-label="Sort users">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} className="m-4" />
        ) : !data || data.users.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title={query.q || query.filter !== "all" ? "No users match" : "No users yet"}
            description={query.q || query.filter !== "all" ? "Try a different search or filter." : "Accounts appear here as people sign up."}
            compact
          />
        ) : (
          <div className={cn("transition-opacity", isFetching && "opacity-60")} aria-busy={isFetching}>
            {/* md+: table */}
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[16rem]">User</TableHead>
                    <TableHead className="text-right">Expenses</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Last active</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead className="w-12">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.users.map((u) => (
                    <TableRow key={u.id} className={cn(u.suspended && "opacity-70")}>
                      <TableCell>
                        <div className="relative flex min-w-0 items-center gap-3">
                          <Avatar name={u.name} email={u.email} />
                          <div className="min-w-0">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <Link href={`/admin/users/${u.id}`} className="truncate font-medium hover:underline" title={u.name}>
                                {u.name}
                                <LinkPendingOverlay label="Opening…" />
                              </Link>
                              <PlanCrown user={u} />
                              <UserBadges user={u} />
                            </div>
                            <p className="truncate text-xs text-muted-foreground" title={u.email}>
                              {u.email}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular">
                        <div className="font-medium">{u.expenseCount.toLocaleString()}</div>
                      </TableCell>
                      <TableCell>
                        {u.planState === "subscribed" && u.business ? <BusinessBadge /> : <Badge variant={PLAN_BADGE[u.planState].variant}>{PLAN_BADGE[u.planState].label}</Badge>}
                        {u.planState === "subscribed" && u.paidUntil && <div className="mt-1 text-xs text-muted-foreground">until {fullDate(u.paidUntil)}</div>}
                      </TableCell>
                      <TableCell>
                        <span title={fullDate(u.lastActiveAt, true)}>{relativeTime(u.lastActiveAt)}</span>
                        <div className="text-xs text-muted-foreground">
                          {u.activeDays14 ? `${pluralize(u.activeDays14, "active day")} in 14` : `signed in ${relativeTime(u.lastLoginAt)}`}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{fullDate(u.createdAt)}</TableCell>
                      <TableCell>
                        <UserRowActions user={u} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Phones: cards */}
            <ul className="divide-y md:hidden">
              {data.users.map((u) => (
                <li key={u.id} className={cn("relative p-4", u.suspended && "opacity-70")}>
                  <div className="flex items-start gap-3">
                    <Avatar name={u.name} email={u.email} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Link href={`/admin/users/${u.id}`} className="block truncate font-medium after:absolute after:inset-0" title={u.name}>
                          {u.name}
                          <LinkPendingOverlay label="Opening…" />
                        </Link>
                        <PlanCrown user={u} />
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1">
                        {u.planState === "subscribed" && u.business ? <BusinessBadge /> : <Badge variant={PLAN_BADGE[u.planState].variant}>{PLAN_BADGE[u.planState].label}</Badge>}
                        <UserBadges user={u} className="contents" />
                      </span>
                    </div>
                    <div className="relative z-10 -mr-2 -mt-1">
                      <UserRowActions user={u} />
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">Expenses</dt>
                      <dd className="truncate font-medium tabular">{u.expenseCount.toLocaleString()}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">Last active</dt>
                      <dd className="truncate font-medium">{relativeTime(u.lastActiveAt)}</dd>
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
              onPage={(page) => setQuery((q) => ({ ...q, page }))}
              onPageSize={(pageSize) => set({ pageSize })}
              sizes={[10, 20, 50, 100]}
            />
          </div>
        )}
      </Card>

      {/* Who signed in and who added something lately */}
      <h2 className="mb-2 mt-6 text-sm font-semibold text-muted-foreground">Recent activity</h2>
      <div className="mb-6 space-y-5">
        <RecentSignInsCard />
        <RecentEntriesCard />
      </div>

      {/* Who left */}
      <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Deleted accounts</h2>
      <div>
        <DeletedAccountsCard />
      </div>
    </>
  );
}

/** ⋯ menu on a user row. */
function UserRowActions({ user }: { user: AdminUserRow }) {
  const act = useAdminAction();
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const run = async (body: Parameters<typeof act.mutateAsync>[0], done: string) => {
    try {
      await act.mutateAsync(body);
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem asChild>
            <Link href={`/admin/users/${user.id}`}>
              <Eye /> View &amp; edit
            </Link>
          </DropdownMenuItem>
          {!user.suspended && (
            <DropdownMenuItem onSelect={() => openAccount(user.id)}>
              <LogIn /> Open their account
            </DropdownMenuItem>
          )}
          {user.locked && (
            <DropdownMenuItem onSelect={() => run({ id: user.id, action: "unlock" }, `${user.name} can sign in again`)}>
              <Unlock /> Unlock sign-in
            </DropdownMenuItem>
          )}
          {user.activeSessions > 0 && (
            <DropdownMenuItem onSelect={() => run({ id: user.id, action: "signout" }, `${user.name} was signed out everywhere`)}>
              <LogOut /> Sign out everywhere
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSuspendOpen(true)}>
            {user.suspended ? <UserCheck /> : <Ban />} {user.suspended ? "Reactivate" : "Suspend"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-destructive focus:text-destructive">
            <Trash2 /> Delete account
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SuspendDialog user={user} open={suspendOpen} onOpenChange={setSuspendOpen} />
      <DeleteUserDialog user={user} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </>
  );
}
