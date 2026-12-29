"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, Send, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { BrandLogo } from "@/components/shared/brand-logo";
import { api, errorMessage } from "@/lib/api-client";
import { pluralize } from "@/lib/utils";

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

/**
 * An announcement as a phone notification (iPhone and Android apps). Reaches
 * people of the group who have the app with "Announcements" on; they can turn
 * it off in the app's notification settings. Keep it rare and useful.
 */
export function AdminPushCard() {
  const [audience, setAudience] = useState<Audience>("active");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState<(typeof LINKS)[number]["value"]>("/dashboard");
  const [confirm, setConfirm] = useState(false);

  const reach = useQuery({
    queryKey: ["admin", "push", audience],
    queryFn: () => api<{ count: number }>(`/api/admin/push?audience=${audience}`),
  });
  const send = useMutation({
    mutationFn: () => api<{ people: number; sent: number }>("/api/admin/push", { method: "POST", json: { audience, title, message, url } }),
    onSuccess: (r) => {
      toast.success(`Sent to ${pluralize(r.people, "person", "people")} (${pluralize(r.sent, "phone", "phones")})`);
      setTitle("");
      setMessage("");
      setConfirm(false);
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      setConfirm(false);
    },
  });

  const count = reach.data?.count ?? 0;
  const ready = title.trim().length >= 3 && message.trim().length >= 5;
  const groupLabel = AUDIENCES.find((a) => a.value === audience)?.label ?? audience;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="h-5 w-5 text-primary" /> App notification
        </CardTitle>
        <CardDescription>
          Send a short announcement to phones with the Totalio app (iPhone and Android). People can turn announcements off in the app, so keep them rare: new features, offers, maintenance.
        </CardDescription>
      </CardHeader>
      <CardContent>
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
            <Button onClick={() => setConfirm(true)} disabled={!ready || !count || send.isPending}>
              <Send /> Send notification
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
      </CardContent>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Send this notification?"
        description={`"${title.trim()}" goes to ${pluralize(count, "person", "people")} in "${groupLabel}" who have the app. This can't be undone.`}
        confirmLabel="Send"
        loading={send.isPending}
        onConfirm={() => send.mutate()}
      />
    </Card>
  );
}
