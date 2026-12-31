"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  Banknote,
  ChevronDown,
  Database,
  Download,
  History,
  KeyRound,
  Receipt,
  Search,
  Settings2,
  Shapes,
  ShieldAlert,
  Timer,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Skeleton } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState } from "@/components/shared/common";
import { api } from "@/lib/api-client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { AdminAuditEntry, AdminAuditPage, AdminUserDetail } from "@/lib/admin-types";
import { describeDevice } from "./admin-shared";

export const AREAS = [
  { value: "all", label: "All activity" },
  { value: "expense", label: "Expenses" },
  { value: "cash", label: "Money added" },
  { value: "category", label: "Categories" },
  { value: "budget", label: "Budgets" },
  { value: "auth", label: "Sign-in & security" },
  { value: "settings", label: "Settings" },
  { value: "data", label: "Import / export" },
  { value: "admin", label: "Admin actions" },
  { value: "system", label: "Automatic clean-up" },
] as const;

export const ACTORS = [
  { value: "all", label: "Anyone" },
  { value: "user", label: "The user" },
  { value: "admin", label: "Admin" },
  { value: "system", label: "System" },
] as const;

const AREA_STYLE: Record<AdminAuditEntry["area"], { icon: typeof Receipt; tone: string }> = {
  expense: { icon: Receipt, tone: "bg-primary/10 text-primary" },
  cash: { icon: Banknote, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  category: { icon: Shapes, tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  settings: { icon: Settings2, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  data: { icon: Database, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  auth: { icon: KeyRound, tone: "bg-slate-500/10 text-slate-600 dark:text-slate-300" },
  account: { icon: UserRound, tone: "bg-slate-500/10 text-slate-600 dark:text-slate-300" },
  admin: { icon: ShieldAlert, tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400" },
  system: { icon: Timer, tone: "bg-muted text-muted-foreground" },
};

const FIELD_LABELS: Record<string, string> = {
  particular: "Particular",
  amount: "Amount",
  date: "Date",
  category: "Category",
  description: "Description",
  notes: "Notes",
  title: "Title",
  startDate: "Start date",
  endDate: "End date",
  note: "Note",
  name: "Name",
  email: "Email",
  color: "Colour",
  icon: "Icon",
  type: "Type",
  formula: "Formula",
};

const label = (f: string) => FIELD_LABELS[f] ?? f.replace(/^dashboard\./, "Dashboard · ").replace(/([a-z])([A-Z])/g, "$1 $2");

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function AuditLogCard({ user }: { user: AdminUserDetail }) {
  const [area, setArea] = useState<string>("all");
  const [actor, setActor] = useState<string>("all");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());

  const params = useMemo(() => new URLSearchParams({ area, actor, ...(q ? { q } : {}) }), [area, actor, q]);
  const query = useInfiniteQuery({
    queryKey: ["admin", "audit", user.id, area, actor, q],
    queryFn: ({ pageParam }) =>
      api<AdminAuditPage>(`/api/admin/users/${user.id}/audit?${params}&limit=50${pageParam ? `&cursor=${pageParam}` : ""}`),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;

  // Group by local calendar day.
  const days = useMemo(() => {
    const out: { key: string; label: string; items: AdminAuditEntry[] }[] = [];
    for (const e of items) {
      const d = new Date(e.createdAt);
      const key = d.toDateString();
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = { key, label: d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }), items: [] };
        out.push(g);
      }
      g.items.push(e);
    }
    return out;
  }, [items]);

  const filtered = area !== "all" || actor !== "all" || !!q;

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" /> Activity log
          </CardTitle>
          <CardDescription className="mt-1">
            Everything that happened in this account in the last 13 months: what changed, who did it, when (your local time), and from which
            device.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" asChild className="shrink-0 self-start">
          <a href={`/api/admin/users/${user.id}/audit?${params}&format=csv`} download>
            <Download /> Download CSV
          </a>
        </Button>
      </CardHeader>

      <CardContent className="space-y-4 pt-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search, e.g. Lunch, Salary, password"
              className="pl-9"
              aria-label="Search the activity log"
              autoComplete="off"
            />
          </div>
          <Select value={area} onValueChange={setArea}>
            <SelectTrigger className="w-auto min-w-[10.5rem]" aria-label="What">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AREAS.map((a) => (
                <SelectItem key={a.value} value={a.value}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={actor} onValueChange={setActor}>
            <SelectTrigger className="w-auto min-w-[8.5rem]" aria-label="Done by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTORS.map((a) => (
                <SelectItem key={a.value} value={a.value}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : query.isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="h-8 w-8 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : !items.length ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {filtered ? "Nothing matches these filters." : "No activity recorded yet. New actions appear here as they happen."}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              Showing {items.length.toLocaleString()} of {total.toLocaleString()} {filtered ? "matching " : ""}event{total === 1 ? "" : "s"}
            </p>
            <ol className="space-y-5">
              {days.map((d) => (
                <li key={d.key}>
                  <h3 className="sticky top-0 z-[1] mb-2 bg-card/95 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">
                    {d.label}
                  </h3>
                  <ol className="divide-y rounded-lg border">
                    {d.items.map((e) => (
                      <AuditRow key={e.id} entry={e} currency={user.currency} />
                    ))}
                  </ol>
                </li>
              ))}
            </ol>
            {query.hasNextPage && (
              <div className="flex justify-center">
                <Button variant="outline" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>
                  Load older activity
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function AuditRow({ entry: e, currency, account }: { entry: AdminAuditEntry; currency: string; account?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const style = AREA_STYLE[e.area] ?? AREA_STYLE.system;
  const Icon = style.icon;
  const when = new Date(e.createdAt);
  const hasDetails = !!e.details && Object.keys(e.details).length > 0;

  return (
    <li className="px-3 py-2.5 sm:px-4">
      <div className="flex gap-3">
        <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", style.tone)}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          {account}
          <p className="break-words text-sm leading-snug">{e.summary}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <time dateTime={e.createdAt} title={when.toString()} className="font-medium tabular-nums text-foreground/80">
              {when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </time>
            <ActorBadge actor={e.actor} />
            {e.userAgent && <span>{describeDevice(e.userAgent)}</span>}
            {e.ip && <span className="tabular-nums">IP {e.ip}</span>}
            {hasDetails && (
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
              >
                Details <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
              </button>
            )}
          </p>
          {open && e.details && <Details details={e.details} currency={currency} />}
        </div>
      </div>
    </li>
  );
}

function ActorBadge({ actor }: { actor: AdminAuditEntry["actor"] }) {
  if (actor === "admin") return <Badge variant="destructive">Admin</Badge>;
  if (actor === "system") return <Badge variant="secondary">System</Badge>;
  return <Badge variant="outline">User</Badge>;
}

function show(field: string, v: unknown, currency: string, minor = false): string {
  if (v === null || v === undefined || v === "") return "—";
  if (field === "amount" && typeof v === "number") return formatMoney(minor ? v / 100 : v, currency);
  if (Array.isArray(v)) return v.join(", ") || "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function KeyValues({ data, currency, minor = false }: { data: Record<string, unknown>; currency: string; minor?: boolean }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
      {Object.entries(data).map(([k, v]) => (
        <Fragment key={k}>
          <dt className="text-muted-foreground">{label(k)}</dt>
          <dd className="break-words">{show(k, v, currency, minor)}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function Details({ details, currency }: { details: Record<string, unknown>; currency: string }) {
  const changes = details.changes as { field: string; from: unknown; to: unknown }[] | undefined;
  const items = details.items as Record<string, unknown>[] | undefined;
  const before = details.before as Record<string, unknown> | null | undefined;
  const after = details.after as Record<string, unknown> | null | undefined;
  const rest = Object.fromEntries(Object.entries(details).filter(([k]) => !["changes", "items", "before", "after"].includes(k)));
  // Payment events (billing.paid) record the Razorpay amount in the smallest unit (paise), in the payment's own currency.
  const isPayment = typeof details.orderId === "string" || typeof details.paymentId === "string";
  const restCurrency = isPayment && typeof details.currency === "string" ? details.currency : currency;

  return (
    <div className="mt-2 space-y-3 rounded-lg bg-muted/50 p-3 text-xs">
      {changes?.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[18rem] text-left">
            <thead className="text-muted-foreground">
              <tr>
                <th className="pb-1 pr-3 font-medium">Field</th>
                <th className="pb-1 pr-3 font-medium">Before</th>
                <th className="pb-1 font-medium">After</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.field} className="align-top">
                  <td className="py-0.5 pr-3 text-muted-foreground">{label(c.field)}</td>
                  <td className="py-0.5 pr-3 text-destructive line-through decoration-destructive/40">{show(c.field, c.from, currency)}</td>
                  <td className="py-0.5 font-medium text-success">{show(c.field, c.to, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : after ? (
        <KeyValues data={after} currency={currency} />
      ) : before ? (
        <KeyValues data={before} currency={currency} />
      ) : null}
      {items?.length ? (
        <ul className="space-y-1">
          {items.map((it, i) => (
            <li key={String(it.id ?? i)} className="break-words">
              {String(it.particular ?? it.title ?? "")} · {show("amount", it.amount, currency)} · {String(it.category ?? "")} · {String(it.date ?? "")}
            </li>
          ))}
        </ul>
      ) : null}
      {Object.keys(rest).length > 0 && <KeyValues data={rest} currency={restCurrency} minor={isPayment} />}
    </div>
  );
}
