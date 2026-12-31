"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, ScrollText, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Input, Label, Skeleton } from "@/components/ui/primitives";
import { Segmented, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { ErrorState, PageHeader } from "@/components/shared/common";
import { api } from "@/lib/api-client";
import type { AdminSiteLogEntry, AdminSiteLogPage } from "@/lib/admin-types";
import { ACTORS, AREAS, AuditRow, useDebounced } from "./admin-audit-log";

/*
 * Admin → Site → Complete logs: every account's activity in the latest 3 months, newest first,
 * for looking into a problem. Read in pages of 100; the download streams the chosen time frame.
 */

const MAX_DAYS = 92;
const DAY_MS = 86_400_000;

const VIEW_RANGES = [
  { value: "1", label: "24 hours" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "92", label: "3 months" },
] as const;
type ViewRange = (typeof VIEW_RANGES)[number]["value"];

const DOWNLOAD_RANGES = [
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "92", label: "Last 3 months" },
  { value: "custom", label: "Custom dates" },
] as const;
type DownloadRange = (typeof DOWNLOAD_RANGES)[number]["value"];

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Local midnight at the start of a "yyyy-MM-dd" day. */
const midnight = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function AdminLogsView() {
  const [range, setRange] = useState<ViewRange>("7");
  const [area, setArea] = useState<string>("all");
  const [actor, setActor] = useState<string>("all");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [downloading, setDownloading] = useState(false);

  const filters = useMemo(() => ({ area, actor, ...(q ? { q } : {}) }), [area, actor, q]);
  const query = useInfiniteQuery({
    queryKey: ["admin", "logs", range, area, actor, q],
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ ...filters, since: new Date(Date.now() - Number(range) * DAY_MS).toISOString(), limit: "100" });
      if (pageParam) p.set("cursor", pageParam);
      return api<AdminSiteLogPage>(`/api/admin/logs?${p}`);
    },
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? 0;
  const filtered = area !== "all" || actor !== "all" || !!q;

  const days = useMemo(() => {
    const out: { key: string; label: string; items: AdminSiteLogEntry[] }[] = [];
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

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
        <Link href="/admin/site">
          <ArrowLeft /> Site
        </Link>
      </Button>
      <PageHeader
        title="Complete logs"
        description="Everything that happened in every account in the latest 3 months: what changed, who did it, when (your local time) and from which device. Times are newest first."
        actions={
          <Button type="button" variant="outline" onClick={() => setDownloading(true)}>
            <Download /> Download
          </Button>
        }
      />

      <Card className="min-w-0">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[12rem] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search what happened, a name or an email"
                className="pl-9"
                aria-label="Search the logs"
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
            <Segmented value={range} onChange={setRange} options={[...VIEW_RANGES]} ariaLabel="Show the last" />
          </div>

          {query.error ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : query.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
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
              {filtered ? "Nothing matches these filters in this time range." : "Nothing was logged in this time range."}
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
                        <AuditRow
                          key={e.id}
                          entry={e}
                          currency={e.currency}
                          account={
                            <Link href={`/admin/users/${e.userId}`} className="mb-0.5 block truncate text-xs font-medium text-primary hover:underline" title={e.userEmail}>
                              {e.userName || e.userEmail} <span className="font-normal text-muted-foreground">· {e.userEmail}</span>
                            </Link>
                          }
                        />
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
              {query.hasNextPage && (
                <div className="flex justify-center">
                  <Button variant="outline" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>
                    Load older logs
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <DownloadDialog open={downloading} onOpenChange={setDownloading} filters={filtered ? filters : null} />
    </div>
  );
}

/** Pick the time frame (up to the latest 3 months), then download it as a CSV file. */
function DownloadDialog({
  open,
  onOpenChange,
  filters,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  filters: { area: string; actor: string; q?: string } | null;
}) {
  const today = keyOf(new Date());
  const oldest = keyOf(new Date(Date.now() - (MAX_DAYS - 1) * DAY_MS));
  const [range, setRange] = useState<DownloadRange>("7");
  const [from, setFrom] = useState(keyOf(new Date(Date.now() - 6 * DAY_MS)));
  const [to, setTo] = useState(today);
  const [useFilters, setUseFilters] = useState(true);

  const customError =
    range !== "custom"
      ? null
      : !from || !to
        ? "Pick both dates."
        : from > to
          ? "The start date is after the end date."
          : from < oldest
            ? "Logs reach back 3 months at most."
            : null;

  const start = () => {
    const p = new URLSearchParams({ format: "csv" });
    if (range === "custom") {
      p.set("since", midnight(from).toISOString());
      p.set("until", new Date(midnight(to).getTime() + DAY_MS).toISOString());
    } else {
      p.set("since", new Date(Date.now() - Number(range) * DAY_MS).toISOString());
    }
    if (filters && useFilters) {
      p.set("area", filters.area);
      p.set("actor", filters.actor);
      if (filters.q) p.set("q", filters.q);
    }
    const a = document.createElement("a");
    a.href = `/api/admin/logs?${p}`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" popup>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-muted-foreground" /> Download logs
          </DialogTitle>
          <DialogDescription>A CSV file (opens in Excel or Google Sheets), with times in India time (IST). Choose how much to include: up to the latest 3 months.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-4">
          <div className="space-y-2">
            <Label>Time frame</Label>
            <div className="grid gap-1.5" role="radiogroup" aria-label="Time frame">
              {DOWNLOAD_RANGES.map((r) => (
                <label key={r.value} className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input type="radio" name="log-range" value={r.value} checked={range === r.value} onChange={() => setRange(r.value)} className="accent-[hsl(var(--primary))]" />
                  {r.label}
                </label>
              ))}
            </div>
          </div>
          {range === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="log-from">From</Label>
                <Input id="log-from" type="date" value={from} min={oldest} max={today} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="log-to">To</Label>
                <Input id="log-to" type="date" value={to} min={oldest} max={today} onChange={(e) => setTo(e.target.value)} />
              </div>
              {customError && <p className="col-span-2 text-sm text-destructive">{customError}</p>}
            </div>
          )}
          {filters && (
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input type="checkbox" checked={useFilters} onChange={(e) => setUseFilters(e.target.checked)} className="mt-0.5 accent-[hsl(var(--primary))]" />
              <span>Only what matches the filters on the page{filters.q ? ` (search "${filters.q}")` : ""}</span>
            </label>
          )}
        </DialogBody>
        <DialogFooter className="pb-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={start} disabled={!!customError}>
            <Download /> Download CSV
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
