"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, CalendarClock, Clock, Send, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Segmented, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { BrandLogo } from "@/components/shared/brand-logo";
import { DateTimeField } from "@/components/shared/date-time-field";
import { api, errorMessage } from "@/lib/api-client";
import { formatWhen, fromLocalInput, toLocalInput } from "@/lib/local-datetime";
import { cn, pluralize } from "@/lib/utils";
import type { ScheduledPushView } from "@/lib/server/push-broadcast";

const AUDIENCES = [
  { value: "active", label: "Active users" },
  { value: "all", label: "All users" },
  { value: "subscribed", label: "Subscribed" },
  { value: "free", label: "On free plan" },
  { value: "expired", label: "Plan expired" },
  { value: "limit", label: "Limit reached, not subscribed" },
  { value: "frequent", label: "Frequent users" },
  { value: "sleeping", label: "Not started yet (sleeping)" },
  { value: "dormant", label: "Dormant (30 days)" },
  { value: "new", label: "New (7 days)" },
] as const;
type Audience = (typeof AUDIENCES)[number]["value"];

/** Screens the notification can open (the server accepts only these). */
const LINKS = [
  { value: "/dashboard", label: "Dashboard" },
  { value: "/expenses?add=1", label: "Add expense" },
  { value: "/reports", label: "Reports" },
  { value: "/budgets", label: "Budgets" },
  { value: "/cash", label: "Accounts & savings" },
  { value: "/plans", label: "Plans" },
  { value: "/settings", label: "Settings" },
] as const;

const TITLE_MAX = 65;
const MESSAGE_MAX = 240;
const SCHEDULED_KEY = ["admin", "push", "scheduled"];

const audienceLabel = (a: string) => AUDIENCES.find((x) => x.value === a)?.label ?? a;
const linkLabel = (u: string) => LINKS.find((x) => x.value === u)?.label ?? u;

/** An hour from now, on the next 5 minutes. */
function inAnHour() {
  const d = new Date(Date.now() + 3_600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return toLocalInput(d);
}

const STATUS: Record<ScheduledPushView["status"], { label: string; variant: "default" | "secondary" | "success" | "warning" | "destructive" }> = {
  pending: { label: "Scheduled", variant: "default" },
  sending: { label: "Sending", variant: "warning" },
  sent: { label: "Sent", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "secondary" },
};

/**
 * An announcement as a phone notification (iPhone and Android apps), now or at
 * a set time. Reaches people of the group who have the app with "Announcements"
 * on; they can turn it off in the app's notification settings. Keep it rare and useful.
 */
export function AdminPushCard() {
  const qc = useQueryClient();
  const [audience, setAudience] = useState<Audience>("active");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState<(typeof LINKS)[number]["value"]>("/dashboard");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [sendAt, setSendAt] = useState(inAnHour);
  const [confirm, setConfirm] = useState(false);
  const [toCancel, setToCancel] = useState<ScheduledPushView | null>(null);

  const reach = useQuery({
    queryKey: ["admin", "push", audience],
    queryFn: () => api<{ count: number }>(`/api/admin/push?audience=${audience}`),
  });
  const scheduled = useQuery({
    queryKey: SCHEDULED_KEY,
    queryFn: () => api<{ items: ScheduledPushView[] }>("/api/admin/push/scheduled"),
    // While some are waiting, check every minute (listing also sends the due ones).
    refetchInterval: (q) => (q.state.data?.items.some((i) => i.status === "pending" || i.status === "sending") ? 60_000 : false),
  });

  const at = when === "later" ? fromLocalInput(sendAt) : null;
  const atValid = when === "now" || (!!at && new Date(at).getTime() > Date.now() + 60_000);

  const send = useMutation({
    mutationFn: () =>
      api<{ people: number; sent: number } | { scheduled: ScheduledPushView }>("/api/admin/push", {
        method: "POST",
        json: { audience, title, message, url, ...(at ? { sendAt: at } : {}) },
      }),
    onSuccess: (r) => {
      if ("scheduled" in r) toast.success(`Scheduled for ${formatWhen(r.scheduled.sendAt)}`);
      else toast.success(`Sent to ${pluralize(r.people, "person", "people")} (${pluralize(r.sent, "phone", "phones")})`);
      setTitle("");
      setMessage("");
      setConfirm(false);
      setWhen("now");
      setSendAt(inAnHour());
      void qc.invalidateQueries({ queryKey: SCHEDULED_KEY });
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      setConfirm(false);
    },
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api(`/api/admin/push/scheduled/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Scheduled notification cancelled");
      setToCancel(null);
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      setToCancel(null);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: SCHEDULED_KEY }),
  });

  const count = reach.data?.count ?? 0;
  const ready = title.trim().length >= 3 && message.trim().length >= 5 && atValid;
  // Sending now needs someone to reach; a scheduled one counts the group when it goes out.
  const canSend = ready && (when === "later" || count > 0) && !send.isPending;
  const groupLabel = audienceLabel(audience);
  const items = scheduled.data?.items ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="h-5 w-5 text-primary" /> App notification
        </CardTitle>
        <CardDescription>
          Send a short announcement to phones with the Totalio app (iPhone and Android), now or at a time you pick. People can turn announcements off in the app, so keep them rare: new features, offers, maintenance.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Who gets it" htmlFor="push-audience">
                <Select value={audience} onValueChange={(v) => setAudience(v as Audience)}>
                  <SelectTrigger id="push-audience">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AUDIENCES.map((a) => (
                      <SelectItem key={a.value} value={a.value}>
                        {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Tapping it opens" htmlFor="push-link">
                <Select value={url} onValueChange={(v) => setUrl(v as typeof url)}>
                  <SelectTrigger id="push-link">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LINKS.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <p className="-mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Smartphone className="h-3.5 w-3.5" />
              {reach.isLoading ? <Skeleton className="h-3 w-40" /> : `${pluralize(count, "person", "people")} in this group ${count === 1 ? "has" : "have"} the app with notifications on`}
            </p>
            <Field label="Title" htmlFor="push-title" hint={`${title.length}/${TITLE_MAX}`}>
              <Input id="push-title" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. New: Savings goals are here" />
            </Field>
            <Field label="Message" htmlFor="push-message" hint={`${message.length}/${MESSAGE_MAX}`}>
              <Textarea id="push-message" rows={3} maxLength={MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="One or two short sentences. Phones show about 2 lines." />
            </Field>
            <div className="space-y-2">
              <Segmented
                ariaLabel="When to send"
                value={when}
                onChange={setWhen}
                options={[
                  { value: "now", label: "Send now" },
                  { value: "later", label: "Schedule" },
                ]}
              />
              {when === "later" && (
                <div className="space-y-1.5">
                  <DateTimeField id="push-send-at" value={sendAt} onChange={setSendAt} clearable={false} min={new Date(Date.now() + 60_000)} invalid={!atValid} />
                  <p className="text-xs text-muted-foreground">Your time zone. It goes to whoever is in the group at that time.</p>
                </div>
              )}
            </div>
            <Button onClick={() => setConfirm(true)} disabled={!canSend}>
              {when === "later" ? (
                <>
                  <CalendarClock /> Schedule notification
                </>
              ) : (
                <>
                  <Send /> Send notification
                </>
              )}
            </Button>
          </div>

          {/* What it looks like on a phone's lock screen */}
          <div className="flex flex-col">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Preview</p>
            <div className="flex flex-1 items-start justify-center rounded-2xl bg-gradient-to-br from-indigo-500/80 via-violet-500/80 to-purple-600/80 p-5">
              <div className="w-full max-w-sm rounded-2xl bg-background/85 p-3 shadow-lg backdrop-blur">
                <div className="flex items-start gap-2.5">
                  <BrandLogo className="h-8 w-8 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold">{title.trim() || "Title"}</p>
                      <span className="shrink-0 text-[11px] text-muted-foreground">now</span>
                    </div>
                    <p className="line-clamp-3 text-[13px] leading-snug text-muted-foreground">{message.trim() || "Your message shows here."}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Scheduled ones, then the latest that went out */}
        {(scheduled.isLoading || items.length > 0) && (
          <div className="space-y-2 border-t pt-5">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Clock className="h-4 w-4 text-muted-foreground" /> Scheduled notifications
            </p>
            {scheduled.isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <ul className="grid gap-2 lg:grid-cols-2">
                {items.map((s) => (
                  <li key={s.id} className={cn("rounded-xl border p-3", (s.status === "cancelled" || s.status === "sent") && "opacity-75")}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <Badge variant={STATUS[s.status].variant}>{STATUS[s.status].label}</Badge>
                          <Badge variant="outline">{audienceLabel(s.audience)}</Badge>
                          <Badge variant="outline">Opens {linkLabel(s.url)}</Badge>
                        </div>
                        <p className="truncate text-sm font-medium">{s.title}</p>
                        <p className="line-clamp-2 text-xs text-muted-foreground">{s.message}</p>
                      </div>
                      {s.status === "pending" && (
                        <Button size="sm" variant="ghost" className="h-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setToCancel(s)}>
                          <X /> Cancel
                        </Button>
                      )}
                    </div>
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <CalendarClock className="mt-px h-3.5 w-3.5 shrink-0" />
                      <span>
                        {s.status === "sent"
                          ? `Sent ${formatWhen(s.sentAt ?? s.sendAt)} · ${pluralize(s.people ?? 0, "person", "people")} (${pluralize(s.sent ?? 0, "phone", "phones")})`
                          : formatWhen(s.sendAt)}
                        {s.error && <span className="block text-destructive">{s.error}</span>}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={when === "later" ? "Schedule this notification?" : "Send this notification?"}
        description={
          when === "later" && at
            ? `"${title.trim()}" goes on ${formatWhen(at)} to the people in "${groupLabel}" who have the app then. You can cancel it until it goes out.`
            : `"${title.trim()}" goes to ${pluralize(count, "person", "people")} in "${groupLabel}" who have the app. This can't be undone.`
        }
        confirmLabel={when === "later" ? "Schedule" : "Send"}
        loading={send.isPending}
        onConfirm={() => send.mutate()}
      />
      <ConfirmDialog
        open={!!toCancel}
        onOpenChange={(o) => !o && setToCancel(null)}
        title="Cancel this notification?"
        description={toCancel ? `"${toCancel.title}" won't be sent on ${formatWhen(toCancel.sendAt)}.` : ""}
        confirmLabel="Cancel notification"
        loading={cancel.isPending}
        onConfirm={() => {
          if (toCancel) cancel.mutate(toCancel.id);
        }}
      />
    </Card>
  );
}
