"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Activity,
  ArrowUpRight,
  RefreshCw,
  BadgeCheck,
  CalendarX,
  Hourglass,
  Moon,
  Receipt,
  Sparkles,
  TimerOff,
  Users,
  Ban,
  Crown,
  Eye,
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
  useRefreshUserCount,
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

/** Inside a `cards` row, each Metric draws itself as a card. */
const MetricCards = createContext(false);

type PillTone = "good" | "bad" | "neutral";
const PILL: Record<PillTone, string> = {
  good: "bg-success/15 text-success",
  bad: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  neutral: "bg-muted text-muted-foreground",
};

/**
 * One figure in a row: label, the number with a small pill beside it, and a caption.
 * Clicking it lists that group's users (when it has a list). The full meaning is the tooltip.
 */
function Metric({
  label,
  icon: Icon,
  iconTone,
  value,
  pill,
  tone = "neutral",
  up,
  caption,
  hint,
  big,
  active,
  loading,
  onClick,
  action,
  className,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Chip colours, e.g. "bg-amber-400/15 text-amber-500"; may add fill-* for a filled icon */
  iconTone: string;
  value: number | undefined;
  pill?: string;
  tone?: PillTone;
  /** Show a rising arrow in the pill (real growth, e.g. new sign-ups) */
  up?: boolean;
  caption: string;
  hint?: string;
  big?: boolean;
  active?: boolean;
  loading?: boolean;
  onClick?: () => void;
  /** A small control in the card's bottom-right corner (outside the card's own button). */
  action?: React.ReactNode;
  /** Grid placement, e.g. col-span-2 */
  className?: string;
}) {
  const card = useContext(MetricCards);
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate pt-0.5 text-xs font-medium text-muted-foreground sm:text-[13px]">{label}</span>
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 sm:rounded-xl", iconTone)}>
          <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
        </span>
      </span>
      {loading ? (
        <Skeleton className={cn("-mt-1", big ? "h-10 w-20" : "h-7 w-14")} />
      ) : (
        <span className="-mt-1 flex min-w-0 items-center gap-2">
          <span className={cn("tabular truncate font-bold leading-none tracking-tight", big ? "text-4xl text-primary sm:text-[2.75rem]" : "text-2xl sm:text-[1.75rem]")}>
            {value?.toLocaleString() ?? "—"}
          </span>
          {pill && (
            <span className={cn("inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold", PILL[value ? tone : "neutral"])}>
              {pill}
              {up && !!value && <ArrowUpRight className="h-3 w-3" />}
            </span>
          )}
        </span>
      )}
      <span className={cn("mt-1.5 block truncate text-[11px] text-muted-foreground sm:text-xs", action && "pr-9")}>{caption}</span>
      {/* Selected card: just a bar in the theme colour along the bottom; the card itself doesn't change. */}
      {card && active && <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-primary" />}
    </>
  );
  const cls = card
    ? cn(
        "relative block min-w-0 overflow-hidden rounded-xl border bg-card px-4 py-3.5 text-left shadow-elevated sm:px-5 sm:py-4",
        onClick && "transition-shadow hover:shadow-elevated-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )
    : cn(
        "relative block min-w-0 bg-card px-4 py-3.5 text-left sm:px-5 sm:py-4",
        onClick && "transition-colors hover:bg-muted/40 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        active && "bg-primary/[0.06] after:absolute after:inset-x-4 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary sm:after:inset-x-5",
      );
  const el = onClick ? (
    <button type="button" onClick={onClick} aria-pressed={active} title={hint} className={cn(cls, !action && className, action && "w-full")}>
      {body}
    </button>
  ) : (
    <div title={hint} className={cn(cls, !action && className)}>
      {body}
    </div>
  );
  if (!action) return el;
  return (
    <div className={cn("relative min-w-0", className)}>
      {el}
      <div className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3">{action}</div>
    </div>
  );
}

/**
 * A row of figures: one card with hairline dividers (that stay right however the grid wraps),
 * or with `cards`, each figure its own card with a shadow.
 */
function MetricRow({ title, cards, className, children }: { title?: string; cards?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <section className="mb-4 sm:mb-5">
      {title && <h2 className="mb-2 px-0.5 text-sm font-semibold">{title}</h2>}
      {cards ? (
        <MetricCards.Provider value={true}>
          <div className={cn("grid gap-3 sm:gap-4", className)}>{children}</div>
        </MetricCards.Provider>
      ) : (
        <Card className={cn("grid gap-px overflow-hidden bg-border", className)}>{children}</Card>
      )}
    </section>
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
  const recount = useRefreshUserCount();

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
  const pct = (n: number) => (t?.users ? `${Math.round((n / t.users) * 100)}%` : undefined);
  const activeFilter = FILTERS.find((f) => f.value === query.filter);

  return (
    <>
      <PageHeader title="Users" />

      {/* Overview */}
      {/* Phones: Total users (and Expenses, so no card sits alone) take the full width. */}
      <MetricRow cards className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        <Metric
          big
          className="col-span-2 sm:col-span-3 lg:col-span-1"
          action={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-8 w-8 text-muted-foreground sm:h-8 sm:w-8"
              onClick={() => recount.mutate()}
              disabled={recount.isPending || isLoading}
              title="Refresh the total (counts users only)"
              aria-label="Refresh total users"
            >
              <RefreshCw className={cn("h-4 w-4", recount.isPending && "animate-spin")} />
            </Button>
          }
          label="Total users" icon={Users} iconTone="bg-primary/10 text-primary" value={t?.users} pill={t ? `+${t.newLast30.toLocaleString()}` : undefined} tone="good" up caption="New in the last 30 days" hint="Every account. Click to list everyone." active={query.filter === "all"} loading={isLoading} onClick={() => set({ filter: "all" })} />
        <Metric label="Paying" icon={BadgeCheck} iconTone="bg-success/10 text-success" value={t?.subscribed} pill={t ? pct(t.subscribed) : undefined} tone="good" caption="On General or Business" active={query.filter === "subscribed"} loading={isLoading} onClick={() => show("subscribed")} />
        <Metric label="Signed in" icon={UserCheck} iconTone="bg-primary/10 text-primary" value={t?.activeLast30} pill={t ? pct(t.activeLast30) : undefined} tone="good" caption="In the last 30 days" active={query.filter === "active"} loading={isLoading} onClick={() => show("active")} />
        <Metric label="Expenses" icon={Receipt} iconTone="bg-violet-500/10 text-violet-600 dark:text-violet-400" value={t?.expenses} pill={t && t.users ? `${(t.expenses / t.users).toFixed(1)} / user` : undefined} caption="Recorded across all users" loading={isLoading} className="col-span-2 sm:col-span-1" />
      </MetricRow>

      <MetricRow title="Plans" cards className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
        <Metric label="Business plan" icon={Crown} iconTone="bg-amber-400/15 text-amber-500 [&_svg]:fill-amber-400 dark:text-amber-400" value={t?.business} pill={t ? pct(t.business) : undefined} tone="good" caption="Subscribed on Business" active={query.filter === "business"} loading={isLoading} onClick={() => show("business")} />
        <Metric label="General plan" icon={Crown} iconTone="bg-slate-400/15 text-slate-400 [&_svg]:fill-slate-300 dark:text-slate-300 dark:[&_svg]:fill-slate-400" value={t?.general} pill={t ? pct(t.general) : undefined} tone="good" caption="Subscribed on General" active={query.filter === "general"} loading={isLoading} onClick={() => show("general")} />
        <Metric label="Free plan" icon={Sparkles} iconTone="bg-sky-500/10 text-sky-600 dark:text-sky-400" value={t?.free} pill={t ? pct(t.free) : undefined} caption="Within free limits" hint="Still within the free plan's limits" active={query.filter === "free"} loading={isLoading} onClick={() => show("free")} />
        <Metric label="Limit reached" icon={Hourglass} iconTone="bg-orange-500/10 text-orange-600 dark:text-orange-400" value={t?.limit} pill={t ? pct(t.limit) : undefined} tone="bad" caption="Used up free, never paid" hint="Free plan used up and never paid" active={query.filter === "limit"} loading={isLoading} onClick={() => show("limit")} />
        <Metric label="Plan expired" icon={CalendarX} iconTone="bg-rose-500/10 text-rose-600 dark:text-rose-400" value={t?.expired} pill={t ? pct(t.expired) : undefined} tone="bad" caption="Paid before, not renewed" active={query.filter === "expired"} loading={isLoading} onClick={() => show("expired")} />
        <Metric label="All subscribed" icon={BadgeCheck} iconTone="bg-success/10 text-success" value={t?.subscribed} pill={t ? pct(t.subscribed) : undefined} tone="good" caption="General + Business" active={query.filter === "subscribed"} loading={isLoading} onClick={() => show("subscribed")} />
      </MetricRow>

      <MetricRow title="Activity" cards className="mb-6 grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
        <Metric label="New" icon={UserPlus} iconTone="bg-violet-500/10 text-violet-600 dark:text-violet-400" value={t?.newLast7} pill={t ? pct(t.newLast7) : undefined} tone="good" up caption="Signed up (7 days)" hint="Signed up in the last 7 days" active={query.filter === "new"} loading={isLoading} onClick={() => show("new")} />
        <Metric label="Frequent" icon={Activity} iconTone="bg-success/10 text-success" value={t?.frequent} pill={t ? pct(t.frequent) : undefined} tone="good" caption="4+ active days in 14" hint="Used the app on 4+ different days in the last 14" active={query.filter === "frequent"} loading={isLoading} onClick={() => show("frequent")} />
        <Metric label="Signed in" icon={UserCheck} iconTone="bg-primary/10 text-primary" value={t?.activeLast30} pill={t ? pct(t.activeLast30) : undefined} tone="good" caption="Last 30 days" active={query.filter === "active"} loading={isLoading} onClick={() => show("active")} />
        <Metric label="Sleeping" icon={Moon} iconTone="bg-indigo-500/10 text-indigo-500 dark:text-indigo-300" value={t?.sleeping} pill={t ? pct(t.sleeping) : undefined} tone="bad" caption="Never added anything" hint="Signed up, never added anything" active={query.filter === "sleeping"} loading={isLoading} onClick={() => show("sleeping")} />
        <Metric label="Dormant" icon={TimerOff} iconTone="bg-amber-500/10 text-amber-600 dark:text-amber-400" value={t?.dormant} pill={t ? pct(t.dormant) : undefined} tone="bad" caption="Quiet for 30 days" hint="Used the app before, quiet for the last 30 days" active={query.filter === "dormant"} loading={isLoading} onClick={() => show("dormant")} />
        <Metric label="Suspended" icon={Ban} iconTone="bg-rose-500/10 text-rose-600 dark:text-rose-400" value={t?.suspended} pill={t ? `${t.locked} locked` : undefined} tone={t?.locked ? "bad" : "neutral"} caption="Blocked by an admin" hint="Suspended accounts; locked = too many failed sign-ins right now" active={query.filter === "suspended"} loading={isLoading} onClick={() => show("suspended")} />
      </MetricRow>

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
