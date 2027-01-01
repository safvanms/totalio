"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DateRange as DayRange } from "react-day-picker";
import { Activity, AlertTriangle, CalendarClock, CalendarRange, IndianRupee, LogIn, LogOut, MonitorSmartphone, RefreshCw, Users, UserPlus, Crown } from "lucide-react";
import { Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlays";
import { ErrorState, PageHeader, StatCard } from "@/components/shared/common";
import { AXIS_LINE, AXIS_TICK, ChartBox, ChartEmpty, ChartTooltip, GRID_STROKE, LegendRow } from "@/components/charts/chart-kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { api, errorMessage } from "@/lib/api-client";
import { cn, pluralize } from "@/lib/utils";
import type { ClientApp, DeviceUse, InsightUser, Insights } from "@/lib/server/admin-stats";
import { CLIENT_LABELS } from "@/lib/client-device";
import { countryName, regionName } from "@/lib/geo-names";
import { ClientBadge, DeviceIcon, relativeTime, useAdminAction } from "./admin-shared";
import { PlacesCard } from "./admin-places";

/*
 * Admin → Insights. Colours: the validated categorical order (blue, orange, aqua,
 * yellow, magenta, green), each with its own dark-mode step; "Other" is neutral grey;
 * failed sign-ins use the reserved "critical" status red and are always labelled.
 * Light mode has four slots under 3:1 contrast, so every chart has a legend or printed values.
 */
const VIZ_CSS = `
.admin-viz{--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--other:#9ca3af;--crit:#dc3c3d;
--h0:hsl(var(--muted));--h1:#cce3fd;--h2:#9dc8f7;--h3:#6aabf1;--h4:#338ced;--h5:#2370cd;--h6:#1757ac;--h7:#0e3d7e}
.dark .admin-viz{--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--other:#6b7280;--crit:#dc3c3d;
--h1:#0e3d7e;--h2:#0f4a96;--h3:#1757ac;--h4:#1b64be;--h5:#257de0;--h6:#519ced;--h7:#9dc8f7}`;
const SLOTS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)"];
const RANGES = [
  { value: "1", label: "Today" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "6 months" },
  { value: "365", label: "1 year" },
  { value: "custom", label: "Custom" },
];
/** Oldest day a custom range can start: activity history is kept for 13 months. */
const OLDEST_DAYS = 399;
const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dateOf = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const nf = new Intl.NumberFormat("en-IN");
const rupees = (n: number) => `₹${nf.format(Math.round(n))}`;
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

export function AdminInsightsView() {
  const [days, setDaysRaw] = useState("30");
  /** The applied custom range ("yyyy-MM-dd", India time); null until one is picked. */
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const setDays = (v: string) => {
    if (v === "custom") {
      setPicking(true);
      if (custom) setDaysRaw(v);
      return;
    }
    setDaysRaw(v);
  };
  const query = days === "custom" && custom ? `from=${custom.from}&to=${custom.to}` : `days=${days === "custom" ? "30" : days}`;
  const q = useQuery({
    queryKey: ["admin", "insights", query],
    queryFn: () => api<Insights>(`/api/admin/insights?${query}`),
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  const qc = useQueryClient();
  // Refresh only the two user counts for the range on screen (2 small queries), not the whole page.
  const recount = useMutation({
    mutationFn: () => api<{ totalUsers: number; newUsers: number }>(`/api/admin/insights/users?${query}`),
    onSuccess: ({ totalUsers, newUsers }) => {
      qc.setQueryData<Insights>(["admin", "insights", query], (old) => (old ? { ...old, kpis: { ...old.kpis, totalUsers, newUsers } } : old));
      toast.success("User counts updated", { description: `${totalUsers.toLocaleString("en-IN")} users · ${newUsers.toLocaleString("en-IN")} new in this time range` });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="admin-viz">
      <style>{VIZ_CSS}</style>
      <PageHeader
        title="Insights"
        inlineActions
        actions={
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => recount.mutate()}
            disabled={recount.isPending || !d}
            title="Refresh total users and new users for this time range (counts users only)"
            aria-label="Refresh user counts"
          >
            <RefreshCw className={cn("h-4 w-4", recount.isPending && "animate-spin")} />
          </Button>
        }
        description={d ? `How people use Totalio · ${d.from === d.to ? longDate(d.from) : `${longDate(d.from)} – ${longDate(d.to)}`} (India time)` : "How people use Totalio"}
      >
        <div className="flex min-w-0 flex-col items-stretch gap-2 sm:items-end">
          <Segmented value={days} onChange={setDays} options={RANGES} ariaLabel="Time range" />
          <CustomRange
            open={picking}
            onOpenChange={setPicking}
            value={custom}
            onApply={(r) => {
              setCustom(r);
              setDaysRaw("custom");
              setPicking(false);
            }}
          />
        </div>
      </PageHeader>

      {q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className={cn("space-y-4 transition-opacity sm:space-y-5", q.isFetching && d && "opacity-70")}>
          {d?.sampled && (
            <p className="rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-warning">
              This range has a lot of activity, so only the most recent 250,000 actions are counted. Pick a shorter range for exact numbers.
            </p>
          )}

          {/* Headline numbers */}
          <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
            <StatCard label="Total users" icon={Users} loading={!d} value={d && nf.format(d.kpis.totalUsers)} sub="all time, demo accounts excluded" />
            <StatCard label="New users" icon={UserPlus} tone="success" loading={!d} value={d && nf.format(d.kpis.newUsers)} sub="signed up in this range" />
            <StatCard label="Active users" icon={Activity} tone="sky" loading={!d} value={d && nf.format(d.kpis.activeUsers)} sub={d ? (d.to === istToday() ? `${d.kpis.activeToday} active today` : `${d.kpis.activeToday} active on ${shortDate(d.to)}`) : ""} />
            <StatCard label="Sign-ins" icon={LogIn} tone="violet" loading={!d} value={d && nf.format(d.kpis.logins)} sub={d ? `${nf.format(d.kpis.failedLogins)} failed attempts` : ""} />
            <StatCard label="Actions" icon={CalendarClock} tone="amber" loading={!d} value={d && nf.format(d.kpis.actions)} sub="entries added, edited, imported…" />
            <StatCard label="Multiple devices" icon={MonitorSmartphone} tone="rose" loading={!d} value={d && nf.format(d.kpis.multiDeviceUsers)} sub="people on 2+ devices" />
            <StatCard label="Paying users" icon={Crown} tone="amber" loading={!d} value={d && nf.format(d.kpis.paidUsers)} sub="General or Business, right now" />
            <StatCard label="Revenue" icon={IndianRupee} tone="success" loading={!d} value={d && rupees(d.kpis.revenue)} sub="Razorpay payments in this range" />
            <StatCard
              label="Failed sign-ins"
              icon={AlertTriangle}
              tone="rose"
              loading={!d}
              value={d && nf.format(d.kpis.failedLogins)}
              sub="wrong passwords and blocked tries"
              className="col-span-2 lg:col-span-2"
            />
          </section>

          {d && (
            <>
              <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
                <ChartCard title="New users by date" sub="Sign-ups per day">
                  <DailyBars data={d.daily} dataKey="signups" name="New users" />
                </ChartCard>
                <ChartCard
                  title="Sign-ins by date"
                  sub="Successful sign-ins and failed attempts per day"
                  legend={[
                    { label: "Sign-ins", color: "var(--s1)" },
                    { label: "Failed attempts", color: "var(--crit)" },
                  ]}
                >
                  <DailyLines
                    data={d.daily}
                    series={[
                      { key: "logins", name: "Sign-ins", color: "var(--s1)" },
                      { key: "failed", name: "Failed attempts", color: "var(--crit)", dashed: true },
                    ]}
                  />
                </ChartCard>
                <ChartCard title="Active users by date" sub="People who added, changed or imported something that day">
                  <DailyLines data={d.daily} series={[{ key: "activeUsers", name: "Active users", color: "var(--s1)" }]} />
                </ChartCard>
                <ChartCard title="Activity by section" sub="Actions per day, by part of the app" legend={d.areas.map((a, i) => ({ label: a, color: areaColor(a, i) }))}>
                  <StackedDaily data={d.dailyAreas} keys={d.areas} />
                </ChartCard>
              </div>

              <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <ChartCard title="When people use Totalio" sub="Actions by weekday and hour (India time). Darker = busier.">
                  <Heatmap grid={d.heatmap} />
                </ChartCard>
                <ChartCard title="What people do" sub="All actions in this range, by section">
                  <BarList items={d.areaTotals.map((a) => ({ label: a.area, value: a.count }))} empty="No activity in this range" />
                </ChartCard>
              </div>

              <PlacesCard
                peoplePlaces={d.peoplePlaces}
                signInPlaces={d.signInPlaces}
                unknown={d.placesUnknown}
                rangeLabel={d.from === d.to ? `on ${shortDate(d.from)}` : `from ${shortDate(d.from)} to ${shortDate(d.to)}`}
              />

              <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
                <ChartCard title="Devices" sub="People who signed in, by device type">
                  <Donut items={colored(d.devices.map((x) => ({ label: x.kind, value: x.users })), DEVICE_COLORS)} unit="people" empty="No sign-ins in this range" />
                </ChartCard>
                <ChartCard title="App or website" sub="People, by where they used Totalio (someone on both counts in each)">
                  <Waffle items={d.clients.map((x) => ({ label: CLIENT_LABELS[x.client], value: x.users, color: CLIENT_COLORS[x.client] }))} unit="people" empty="No sign-ins in this range" />
                </ChartCard>
                <ChartCard title="Devices per person" sub="How many different devices each person used">
                  <Columns items={d.deviceCounts.map((x) => ({
                    label: x.devices === "1" ? "1 device" : `${x.devices} devices`,
                    value: x.users,
                    // 3 devices: worth a look (yellow); 4 or more: unusual (red).
                    color: x.devices === "3" ? "var(--s4)" : x.devices === "4+" ? "var(--crit)" : "var(--s1)",
                  }))} unit="people" empty="No sign-ins in this range" />
                </ChartCard>
              </div>

              <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
                <ChartCard title="Browsers" sub="People on the website, by browser">
                  <SplitBar items={colored(d.browsers.map((x) => ({ label: x.name, value: x.users })), BROWSER_COLORS)} unit="people" empty="No sign-ins in this range" />
                </ChartCard>
                <ChartCard title="Operating systems" sub="People, by system (apps and website)">
                  <Tiles items={colored(d.systems.map((x) => ({ label: x.name, value: x.users })), SYSTEM_COLORS)} unit="people" empty="No sign-ins in this range" />
                </ChartCard>
                <ChartCard title="Sign-in methods" sub="New sessions in this range">
                  <BarList items={d.methods.map((x) => ({ label: x.method, value: x.count }))} unit="sessions" empty="No sign-ins in this range" />
                </ChartCard>
              </div>

              <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <ChartCard title="Plans right now" sub="Every account (demo excluded)">
                  <Donut items={colored(d.plans.map((x) => ({ label: x.plan, value: x.users })), PLAN_COLORS)} unit="people" empty="No users yet" />
                </ChartCard>
                <ChartCard title="Revenue by month" sub="Razorpay payments, last 12 months (admin-granted access not counted)">
                  <RevenueBars data={d.revenueByMonth} />
                </ChartCard>
              </div>

              <div className="grid gap-4 sm:gap-5 xl:grid-cols-2">
                <PeopleCard title="Most active" sub="Most actions in this range (frequent usage)" users={d.topActive} metric="actions" />
                <PeopleCard title="Most frequent sign-ins" sub="Most sign-ins in this range" users={d.topLogins} metric="logins" />
              </div>
              <PeopleCard title="Signed in on several devices" sub="People who used 2 or more devices in this range: each device, app or website, when it was last used and from where" users={d.multiDevice} metric="devices" />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- building blocks ---------- */

/** Fixed colour per area name (colour follows the entity), "Other" is grey. */
function areaColor(area: string, index: number) {
  return area === "Other" ? "var(--other)" : SLOTS[index % SLOTS.length];
}

function ChartCard({ title, sub, legend, children }: { title: string; sub?: string; legend?: { label: string; color: string }[]; children: React.ReactNode }) {
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      {legend && legend.length > 1 && <LegendRow items={legend} />}
      <div className="mt-3">{children}</div>
    </Card>
  );
}

const xTicks = (n: number) => Math.max(0, Math.ceil(n / 8) - 1);

function DailyBars({ data, dataKey, name }: { data: Insights["daily"]; dataKey: "signups"; name: string }) {
  if (!data.some((r) => r[dataKey] > 0)) return <ChartEmpty message="No sign-ups in this range" />;
  return (
    <ChartBox>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} interval={xTicks(data.length)} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }} content={<ChartTooltip labelFormatter={(l) => longDate(String(l))} />} />
          <Bar dataKey={dataKey} name={name} fill="var(--s1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </ChartBox>
  );
}

function DailyLines({ data, series }: { data: Insights["daily"]; series: { key: keyof Insights["daily"][number]; name: string; color: string; dashed?: boolean }[] }) {
  if (!data.some((r) => series.some((s) => Number(r[s.key]) > 0))) return <ChartEmpty message="Nothing in this range" />;
  return (
    <ChartBox>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} interval={xTicks(data.length)} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }} content={<ChartTooltip labelFormatter={(l) => longDate(String(l))} />} />
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "5 4" : undefined}
              dot={data.length <= 31 ? { r: 2.5, strokeWidth: 0, fill: s.color } : false}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "hsl(var(--chart-surface))" }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartBox>
  );
}

function StackedDaily({ data, keys }: { data: Insights["dailyAreas"]; keys: string[] }) {
  if (!keys.length) return <ChartEmpty message="No activity in this range" />;
  return (
    <ChartBox>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="date" tickFormatter={(v) => shortDate(String(v))} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} interval={xTicks(data.length)} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
            content={
              <ChartTooltip
                labelFormatter={(l) => longDate(String(l))}
                footer={(p) => <span className="text-muted-foreground">Total: {nf.format(p.reduce((s, x) => s + Number(x.value ?? 0), 0))}</span>}
              />
            }
          />
          {keys.map((k, i) => (
            <Bar key={k} dataKey={k} name={k} stackId="a" fill={areaColor(k, i)} stroke="hsl(var(--chart-surface))" strokeWidth={1} maxBarSize={28} radius={i === keys.length - 1 ? [4, 4, 0, 0] : 0} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartBox>
  );
}

function RevenueBars({ data }: { data: Insights["revenueByMonth"] }) {
  if (!data.some((r) => r.amount > 0)) return <ChartEmpty message="No payments in the last 12 months" />;
  return (
    <ChartBox>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="month" tickFormatter={monthLabel} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
          <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v) => rupees(Number(v))} width={64} />
          <Tooltip
            cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
            content={
              <ChartTooltip
                valueFormatter={rupees}
                labelFormatter={(l, p) => `${monthLabel(String(l))} · ${pluralize(Number(p[0]?.payload?.payments ?? 0), "payment")}`}
              />
            }
          />
          <Bar dataKey="amount" name="Revenue" fill="var(--s3)" radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </ChartBox>
  );
}

/** Labelled horizontal bars with the number printed (no colour needed to read it). */
function BarList({ items, unit, empty }: { items: { label: string; value: number; color?: string }[]; unit?: string; empty: string }) {
  const max = Math.max(0, ...items.map((i) => i.value));
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!max) return <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.label} title={`${i.label}: ${nf.format(i.value)}${unit ? ` ${unit}` : ""} (${Math.round((i.value / total) * 100)}%)`}>
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="min-w-0 truncate font-medium">{i.label}</span>
            <span className="tabular shrink-0 text-muted-foreground">
              <span className="font-semibold text-foreground">{nf.format(i.value)}</span> · {Math.round((i.value / total) * 100)}%
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (i.value / max) * 100)}%`, backgroundColor: i.color ?? "var(--s1)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* Part-of-a-whole charts -------------------------------------------------------
 * Each entity keeps its own colour (never by rank), in the validated slot order; anything
 * not named takes the next free slot, and "Other" is always neutral grey. Every chart prints
 * its labels and numbers, so colour is never the only way to read it.
 */
type Part = { label: string; value: number; color: string };

const DEVICE_COLORS: Record<string, string> = { Phone: "var(--s1)", Computer: "var(--s2)", Tablet: "var(--s3)" };
const BROWSER_COLORS: Record<string, string> = { Chrome: "var(--s1)", Safari: "var(--s2)", "Samsung Internet": "var(--s3)", Firefox: "var(--s4)", Edge: "var(--s5)" };
const SYSTEM_COLORS: Record<string, string> = { Android: "var(--s3)", iOS: "var(--s1)", Windows: "var(--s2)", macOS: "var(--s5)", Linux: "var(--s4)", ChromeOS: "var(--s6)" };
const PLAN_COLORS: Record<string, string> = { Free: "var(--s1)", General: "var(--s4)", Business: "var(--s6)", Ended: "var(--s2)" };
const CLIENT_COLORS: Record<ClientApp, string> = { web: "var(--s1)", android: "var(--s6)", ios: "var(--s2)", other: "var(--other)" };

function colored(items: { label: string; value: number }[], fixed: Record<string, string>): Part[] {
  const used = new Set(Object.values(fixed));
  const spare = SLOTS.filter((c) => !used.has(c));
  let next = 0;
  return items.map((i) => ({
    ...i,
    color: i.label === "Other" ? "var(--other)" : (fixed[i.label] ?? spare[next++] ?? "var(--other)"),
  }));
}

const share = (v: number, total: number) => (total ? Math.round((v / total) * 100) : 0);
const Empty = ({ text }: { text: string }) => <p className="py-8 text-center text-sm text-muted-foreground">{text}</p>;

/** A list of the parts: colour dot, name, number and share (the chart's legend and labels). */
function PartList({ items, total, active, onHover }: { items: Part[]; total: number; active?: number | null; onHover?: (i: number | null) => void }) {
  return (
    <ul className="min-w-0 flex-1 space-y-1.5">
      {items.map((p, i) => (
        <li
          key={p.label}
          onMouseEnter={() => onHover?.(i)}
          onMouseLeave={() => onHover?.(null)}
          className={cn("flex items-center gap-2 rounded-md px-1.5 py-0.5 text-xs transition-colors", active === i && "bg-muted")}
        >
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
          <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>
          <span className="tabular shrink-0 text-muted-foreground">
            <span className="font-semibold text-foreground">{nf.format(p.value)}</span> · {share(p.value, total)}%
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Ring chart: the total in the middle, or the part under the pointer. */
function Donut({ items, unit, empty }: { items: Part[]; unit: string; empty: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const parts = items.filter((p) => p.value > 0);
  const total = parts.reduce((n, p) => n + p.value, 0);
  if (!total) return <Empty text={empty} />;
  const size = 128, stroke = 16, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const gap = parts.length > 1 ? 2.5 : 0; // the surface shows between parts
  let offset = 0;
  const shown = hover !== null ? parts[hover] : null;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative mx-auto shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="hsl(var(--muted))" strokeWidth={stroke} />
          {parts.map((p, i) => {
            const len = (p.value / total) * c;
            const dash = Math.max(0.5, len - gap);
            const el = (
              <circle
                key={p.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={p.color}
                strokeWidth={hover === i ? stroke + 4 : stroke}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                className="cursor-default transition-[stroke-width] duration-150"
              >
                <title>{`${p.label}: ${nf.format(p.value)} ${unit} (${share(p.value, total)}%)`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="tabular text-xl font-semibold leading-none">{nf.format(shown ? shown.value : total)}</span>
          <span className="mt-1 max-w-[5.5rem] truncate text-[11px] text-muted-foreground">{shown ? `${shown.label} · ${share(shown.value, total)}%` : unit}</span>
        </div>
      </div>
      <PartList items={parts} total={total} active={hover} onHover={setHover} />
    </div>
  );
}

/** One bar split into the parts, with the list under it. */
function SplitBar({ items, unit, empty }: { items: Part[]; unit: string; empty: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const parts = items.filter((p) => p.value > 0);
  const total = parts.reduce((n, p) => n + p.value, 0);
  if (!total) return <Empty text={empty} />;
  return (
    <div>
      <div className="flex h-3.5 gap-[2px] overflow-hidden rounded-full">
        {parts.map((p, i) => (
          <div
            key={p.label}
            title={`${p.label}: ${nf.format(p.value)} ${unit} (${share(p.value, total)}%)`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            className={cn("h-full min-w-[4px] transition-opacity", hover !== null && hover !== i && "opacity-40")}
            style={{ width: `${(p.value / total) * 100}%`, backgroundColor: p.color }}
          />
        ))}
      </div>
      <div className="mt-3.5 flex">
        <PartList items={parts} total={total} active={hover} onHover={setHover} />
      </div>
    </div>
  );
}

/** Small number tiles, one per part. */
function Tiles({ items, unit, empty }: { items: Part[]; unit: string; empty: string }) {
  const total = items.reduce((n, p) => n + p.value, 0);
  if (!total) return <Empty text={empty} />;
  return (
    <ul className="grid grid-cols-2 gap-2">
      {items.map((p) => (
        <li key={p.label} title={`${p.label}: ${nf.format(p.value)} ${unit} (${share(p.value, total)}%)`} className="min-w-0 rounded-lg bg-muted/60 px-2.5 py-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
            <span className="truncate">{p.label}</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="tabular text-lg font-semibold leading-none">{nf.format(p.value)}</span>
            <span className="tabular text-[11px] text-muted-foreground">{share(p.value, total)}%</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-background/80">
            <div className="h-full rounded-full" style={{ width: `${Math.max(3, share(p.value, total))}%`, backgroundColor: p.color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 10 × 10 squares, one per 1% (largest remainders get the rounding), with the list beside it. */
function Waffle({ items, unit, empty }: { items: Part[]; unit: string; empty: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const parts = items.filter((p) => p.value > 0);
  const total = parts.reduce((n, p) => n + p.value, 0);
  const cells = useMemo(() => {
    if (!total) return [];
    const raw = parts.map((p) => (p.value / total) * 100);
    const n = raw.map(Math.floor);
    let left = 100 - n.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => left-- > 0 && n[i]++);
    return n.flatMap((k, i) => Array<number>(k).fill(i));
  }, [parts, total]);
  if (!total) return <Empty text={empty} />;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div
        className="mx-auto grid shrink-0 grid-cols-10 gap-[2px]"
        style={{ width: 128 }}
        role="img"
        aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}
      >
        {cells.map((i, k) => (
          <span
            key={k}
            title={`${parts[i].label}: ${nf.format(parts[i].value)} ${unit} (${share(parts[i].value, total)}%)`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            className={cn("aspect-square rounded-[2px] transition-opacity", hover !== null && hover !== i && "opacity-30")}
            style={{ backgroundColor: parts[i].color }}
          />
        ))}
      </div>
      <PartList items={parts} total={total} active={hover} onHover={setHover} />
    </div>
  );
}

/** Upright bars for a few ordered groups (1, 2, 3, 4+), the number printed on each. */
function Columns({ items, unit, empty }: { items: Part[]; unit: string; empty: string }) {
  const total = items.reduce((n, p) => n + p.value, 0);
  if (!total) return <Empty text={empty} />;
  return (
    <div className="h-44">
      <ResponsiveContainer>
        <BarChart data={items} margin={{ top: 18, right: 4, left: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="label" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} interval={0} />
          <YAxis hide allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
            content={<ChartTooltip valueFormatter={(v) => `${nf.format(v)} ${unit} (${share(v, total)}%)`} />}
          />
          <Bar
            dataKey="value"
            name="People"
            radius={[4, 4, 0, 0]}
            maxBarSize={40}
            minPointSize={2}
            label={{ position: "top", fontSize: 11, fill: "hsl(var(--foreground))", formatter: (v: unknown) => nf.format(Number(v)) }}
          >
            {items.map((p) => (
              <Cell key={p.label} fill={p.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Weekday × hour grid, one blue ramp (sequential): light = quiet, dark = busy. */
function Heatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(0, ...grid.flat());
  const [hover, setHover] = useState<{ day: number; hour: number } | null>(null);
  const busiest = useMemo(() => {
    let best = { day: 0, hour: 0, v: -1 };
    grid.forEach((row, day) => row.forEach((v, hour) => v > best.v && (best = { day, hour, v })));
    return best;
  }, [grid]);
  if (!max) return <ChartEmpty message="No activity in this range" />;
  const step = (v: number) => (v === 0 ? 0 : Math.min(7, 1 + Math.floor((v / max) * 6.999)));
  const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
  const shown = hover ?? null;
  return (
    <div>
      {/* relative: keeps the cells' screen-reader labels inside this scroll box (otherwise they widen the page on phones) */}
      <div className="relative overflow-x-auto pb-1 scrollbar-thin">
        <table className="w-full min-w-[560px] border-separate" style={{ borderSpacing: 2 }} aria-label="Actions by weekday and hour">
          <thead>
            <tr>
              <th />
              {Array.from({ length: 24 }, (_, h) => (
                <th key={h} scope="col" className="pb-1 text-[10px] font-normal text-muted-foreground">
                  {h % 3 === 0 ? hourLabel(h) : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, day) => (
              <tr key={day}>
                <th scope="row" className="pr-2 text-left text-[11px] font-normal text-muted-foreground">
                  {WEEKDAYS[day]}
                </th>
                {row.map((v, hour) => (
                  <td
                    key={hour}
                    onMouseEnter={() => setHover({ day, hour })}
                    onMouseLeave={() => setHover(null)}
                    title={`${WEEKDAYS[day]} ${hourLabel(hour)}–${hourLabel((hour + 1) % 24)}: ${nf.format(v)} actions`}
                    className={cn("h-6 rounded-[4px] transition-shadow", hover?.day === day && hover?.hour === hour && "ring-2 ring-foreground/60")}
                    style={{ backgroundColor: `var(--h${step(v)})` }}
                  >
                    <span className="sr-only">{v}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p className="min-h-4">
          {shown ? (
            <>
              <span className="font-medium text-foreground">
                {WEEKDAYS[shown.day]} {hourLabel(shown.hour)}–{hourLabel((shown.hour + 1) % 24)}
              </span>
              : {nf.format(grid[shown.day][shown.hour])} actions
            </>
          ) : (
            <>
              Busiest: <span className="font-medium text-foreground">{WEEKDAYS[busiest.day]} {hourLabel(busiest.hour)}</span> ({nf.format(busiest.v)} actions)
            </>
          )}
        </p>
        <span className="flex items-center gap-1">
          Quiet
          {[0, 1, 2, 3, 4, 5, 6, 7].map((s) => (
            <span key={s} className="h-3 w-3 rounded-[3px]" style={{ backgroundColor: `var(--h${s})` }} />
          ))}
          Busy
        </span>
      </div>
    </div>
  );
}

function PeopleCard({ title, sub, users, metric }: { title: string; sub: string; users: InsightUser[]; metric: "actions" | "logins" | "devices" }) {
  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="border-b px-4 py-3 sm:px-5">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
      </div>
      {!users.length ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">No one yet in this range</p>
      ) : (
        <div className="relative">
          {/* Wide screens: fixed column widths so the table always fits its card (no sideways scroll). */}
          <Table className="xl:table-fixed [&_th]:xl:whitespace-normal [&_th]:xl:leading-tight">
            <colgroup>
              <col className={metric === "devices" ? "xl:w-[25%]" : "xl:w-[31%]"} />
              <col className={metric === "devices" ? "xl:w-[9%]" : "xl:w-[12%]"} />
              <col className={metric === "devices" ? "xl:w-[9%]" : "xl:w-[13%]"} />
              <col className={metric === "devices" ? "xl:w-[9%]" : "xl:w-[12%]"} />
              <col className={metric === "devices" ? "xl:w-[30%]" : "xl:w-[12%]"} />
              <col className={metric === "devices" ? "xl:w-[13%]" : "xl:w-[20%]"} />
              {metric === "devices" && <col className="w-14 xl:w-[5%]" />}
            </colgroup>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead className="text-right">Actions</TableHead>
                <TableHead className="text-right">Sign‑ins</TableHead>
                <TableHead className="text-right">Active days</TableHead>
                <TableHead>{metric === "devices" ? "Devices" : "Devices used"}</TableHead>
                <TableHead>Last active</TableHead>
                {metric === "devices" && (
                  <TableHead>
                    <span className="sr-only">Sign out</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="max-w-[220px] xl:max-w-none">
                    <Link href={`/admin/users/${u.id}`} className="block truncate font-medium hover:underline">
                      {u.name || u.email}
                    </Link>
                    <span className="block truncate text-xs text-muted-foreground" title={u.email}>{u.email}</span>
                  </TableCell>
                  <TableCell className={cn("tabular text-right", metric === "actions" && "font-semibold")}>{nf.format(u.actions)}</TableCell>
                  <TableCell className={cn("tabular text-right", metric === "logins" && "font-semibold")}>{nf.format(u.logins)}</TableCell>
                  <TableCell className="tabular text-right">{u.activeDays}</TableCell>
                  <TableCell className="max-w-[260px] text-xs xl:max-w-none">
                    {metric === "devices" ? (
                      <DeviceHistory devices={u.deviceList} />
                    ) : (
                      <span className="text-muted-foreground">{u.devices || "—"}</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{u.lastSeen ? relativeTime(u.lastSeen) : "—"}</TableCell>
                  {metric === "devices" && (
                    <TableCell className="text-right">
                      {u.liveSessions >= 2 && <SignOutEverywhere user={u} />}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

/** Each device someone used, newest first: app or website, version / browser, when, from where. */
function DeviceHistory({ devices }: { devices: DeviceUse[] }) {
  return (
    <ul className="space-y-1.5">
      {devices.map((dv) => {
        const detail = dv.client === "web" ? dv.short : dv.label.replace(/^Totalio (iOS|Android) app ?/, "").replace(/^(\d)/, "v$1");
        const place = dv.place ? (dv.place.city ?? (dv.place.region ? regionName(dv.place.country, dv.place.region) : countryName(dv.place.country))) : null;
        return (
          <li key={`${dv.client}|${dv.kind}|${dv.short}`} className="flex min-w-0 items-start gap-1.5" title={dv.label}>
            <DeviceIcon device={dv} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <ClientBadge client={dv.client} />
                {detail && <span className="font-medium text-foreground">{detail}</span>}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {relativeTime(dv.lastAt)}
                {dv.signIns > 0 && <> · {pluralize(dv.signIns, "sign-in")}</>}
                {place && <> · {place}</>}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Icon button: end every session of someone who is signed in on 2+ devices right now (asks first). */
function SignOutEverywhere({ user }: { user: InsightUser }) {
  const act = useAdminAction();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const who = user.name || user.email;
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:text-destructive"
        title={`Sign ${who} out everywhere (${user.liveSessions} devices signed in now)`}
        aria-label={`Sign ${who} out everywhere`}
        onClick={() => setOpen(true)}
      >
        <LogOut />
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Sign out everywhere?"
        description={`${who} is signed in on ${user.liveSessions} devices right now. They'll be signed out on all of them and will need to sign in again.`}
        confirmLabel="Sign out everywhere"
        loading={act.isPending}
        onConfirm={async () => {
          try {
            await act.mutateAsync({ id: user.id, action: "signout" });
            await qc.invalidateQueries({ queryKey: ["admin", "insights"] });
            toast.success(`${who} was signed out everywhere`);
            setOpen(false);
          } catch (err) {
            toast.error(errorMessage(err));
          }
        }}
      />
    </>
  );
}

/** "Custom" range: a two-month range calendar (India-time dates), applied with a button. */
function CustomRange({
  open,
  onOpenChange,
  value,
  onApply,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  value: { from: string; to: string } | null;
  onApply: (r: { from: string; to: string }) => void;
}) {
  const today = dateOf(istToday());
  const oldest = new Date(today.getFullYear(), today.getMonth(), today.getDate() - OLDEST_DAYS);
  const [draft, setDraft] = useState<DayRange | undefined>();
  const openChange = (o: boolean) => {
    onOpenChange(o);
    if (o) setDraft(value ? { from: dateOf(value.from), to: dateOf(value.to) } : undefined);
  };
  const wide = typeof window !== "undefined" && window.innerWidth >= 768;
  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-8 items-center gap-1.5 self-end rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground",
            !value && !open && "hidden",
          )}
        >
          <CalendarRange className="h-3.5 w-3.5" />
          {value ? `${longDate(value.from)} – ${longDate(value.to)}` : "Pick a custom range"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-3">
        <Calendar
          mode="range"
          selected={draft}
          onSelect={setDraft}
          numberOfMonths={wide ? 2 : 1}
          defaultMonth={draft?.from ?? (wide ? new Date(today.getFullYear(), today.getMonth() - 1, 1) : today)}
          startMonth={oldest}
          endMonth={today}
          disabled={[{ before: oldest }, { after: today }]}
          weekStartsOn={1}
        />
        <div className="mt-3 flex flex-col gap-2 border-t pt-3 xs:flex-row xs:items-center xs:justify-between">
          <p className="text-xs text-muted-foreground">
            {draft?.from ? `${longDate(keyOf(draft.from))} – ${longDate(keyOf(draft.to ?? draft.from))}` : "Pick a start and end date"}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={!draft?.from} onClick={() => draft?.from && onApply({ from: keyOf(draft.from), to: keyOf(draft.to ?? draft.from) })}>
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
