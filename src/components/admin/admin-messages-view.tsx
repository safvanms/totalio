"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, Globe, Megaphone, Pencil, Square, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/common";
import { AdminPushCard } from "./admin-push-card";
import { NoticeItem } from "@/components/shared/notice-banners";
import { DateTimeField } from "@/components/shared/date-time-field";
import { api, errorMessage } from "@/lib/api-client";
import { NOTICE_COLORS, NOTICE_GRADIENTS, noticeBackground, noticeStops, type AdminNotice, type NoticeAudience, type NoticeTone } from "@/lib/notices";
import { formatWhen, fromLocalInput, toLocalInput } from "@/lib/local-datetime";
import { cn } from "@/lib/utils";

const KEY = ["admin", "notices"];

/** "Show until" can't be before now or before "Show from" (five minutes after it at the least). */
function untilMin(startsAt: string) {
  const from = startsAt ? new Date(startsAt).getTime() + 300_000 : 0;
  return new Date(Math.max(Date.now(), Number.isNaN(from) ? 0 : from));
}

const TONES: { value: NoticeTone; label: string }[] = [
  { value: "festival", label: "Festival wish" },
  { value: "info", label: "Information" },
  { value: "important", label: "Important" },
];

const AUDIENCES: { value: NoticeAudience; label: string; hint: string }[] = [
  {
    value: "users",
    label: "Signed-in users",
    hint: "Shown at the top of the app to people who are signed in.",
  },
  {
    value: "everyone",
    label: "Everyone",
    hint: "Also shown to visitors who aren't signed in: on the home page and the sign-in and sign-up pages.",
  },
];

const TEMPLATES: {
  label: string;
  tone: NoticeTone;
  title: string;
  message: string;
  audience?: NoticeAudience;
}[] = [
  {
    label: "Diwali",
    tone: "festival",
    title: "Happy Diwali!",
    message: "Wishing you and your family a bright, joyful and prosperous Diwali. From all of us at Totalio.",
    audience: "everyone",
  },
  {
    label: "Eid",
    tone: "festival",
    title: "Eid Mubarak!",
    message: "Wishing you peace, happiness and prosperity this Eid. From all of us at Totalio.",
    audience: "everyone",
  },
  {
    label: "Onam",
    tone: "festival",
    title: "Happy Onam!",
    message: "Wishing you a joyful Onam full of happiness and prosperity. From all of us at Totalio.",
    audience: "everyone",
  },
  {
    label: "Christmas",
    tone: "festival",
    title: "Merry Christmas!",
    message: "Wishing you joy, peace and warmth this Christmas. From all of us at Totalio.",
    audience: "everyone",
  },
  {
    label: "New Year",
    tone: "festival",
    title: "Happy New Year!",
    message: "Thank you for being with us. Wishing you a healthy, happy and prosperous new year. From all of us at Totalio.",
    audience: "everyone",
  },
  {
    label: "New feature",
    tone: "info",
    title: "New in Totalio",
    message: "[Describe what's new and where to find it.]",
  },
  {
    label: "Maintenance",
    tone: "important",
    title: "Planned maintenance",
    message: "Totalio will be briefly unavailable on [date] between [time] and [time] IST. Your data is safe and nothing needs to be done.",
  },
];

interface Draft {
  id: string | null;
  tone: NoticeTone;
  /** null = the type's own colours */
  color: string | null;
  audience: NoticeAudience;
  title: string;
  message: string;
  startsAt: string;
  endsAt: string;
}

const inDays = (d: number) => toLocalInput(new Date(Date.now() + d * 86_400_000));
const blank = (): Draft => ({
  id: null,
  tone: "festival",
  color: null,
  audience: "users",
  title: "",
  message: "",
  startsAt: toLocalInput(new Date()),
  endsAt: inDays(3),
});

export function AdminMessagesView() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: () => api<AdminNotice[]>("/api/admin/notices"),
  });
  const [draft, setDraft] = useState<Draft>(blank);
  const [toDelete, setToDelete] = useState<AdminNotice | null>(null);
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const save = useMutation({
    mutationFn: () => {
      const body = {
        tone: draft.tone,
        color: draft.color,
        audience: draft.audience,
        title: draft.title.trim() || null,
        message: draft.message,
        startsAt: fromLocalInput(draft.startsAt) ?? new Date().toISOString(),
        endsAt: fromLocalInput(draft.endsAt),
      };
      return draft.id
        ? api<AdminNotice>(`/api/admin/notices/${draft.id}`, {
            method: "PUT",
            json: body,
          })
        : api<AdminNotice>("/api/admin/notices", {
            method: "POST",
            json: body,
          });
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: KEY });
      toast.success(
        draft.id ? "Message updated" : n.status === "live" ? "Message posted. It shows on people's next page load." : `Message scheduled for ${formatWhen(n.startsAt)}`,
      );
      setDraft(blank());
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const end = useMutation({
    mutationFn: (id: string) =>
      api<AdminNotice>(`/api/admin/notices/${id}`, {
        method: "PATCH",
        json: { action: "end" },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      toast.success("Message ended. It's no longer shown.");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`/api/admin/notices/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.invalidateQueries({ queryKey: KEY });
      if (draft.id === id) setDraft(blank());
      setToDelete(null);
      toast.success("Message deleted");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const edit = (n: AdminNotice) => {
    const ended = n.status === "ended";
    setDraft({
      id: n.id,
      tone: n.tone,
      color: n.color,
      audience: n.audience,
      title: n.title ?? "",
      message: n.message,
      // Posting an ended message again starts now, for three days.
      startsAt: ended ? toLocalInput(new Date()) : toLocalInput(n.startsAt),
      endsAt: ended ? inDays(3) : toLocalInput(n.endsAt),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const stops = noticeStops(draft.color);
  const customSolid = stops?.length === 1 && !NOTICE_COLORS.includes(stops[0]);
  const customGradient = stops?.length === 2 && !NOTICE_GRADIENTS.includes(draft.color!);
  // The custom gradient's two ends: the current gradient, or the chosen colour fading to pink.
  const gradEnds = stops?.length === 2 ? stops : [stops?.[0] ?? "#7c3aed", stops?.[0] === "#db2777" ? "#f59e0b" : "#db2777"];

  const audienceHint = AUDIENCES.find((a) => a.value === draft.audience)?.hint;
  const canSave = draft.message.trim().length > 0 && !!draft.endsAt;

  return (
    <div className="space-y-6">
      <PageHeader title="Messages" description="Post a festival wish, news or an alert as a banner between the times you choose, or send it to phones as an app notification." />

      <div className="grid items-start gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-primary" /> {draft.id ? "Edit message" : "New message"}
            </CardTitle>
            {!draft.id && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="mr-1 self-center text-xs text-muted-foreground">Start from:</span>
                {TEMPLATES.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() =>
                      set({
                        tone: t.tone,
                        title: t.title,
                        message: t.message,
                        audience: t.audience ?? draft.audience,
                      })
                    }
                    className="rounded-full border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </CardHeader>
          {/*
           * Phones: one column (look → wording → preview → post).
           * Wide screens: two columns, so the whole form fits without scrolling:
           * look + preview on the left, wording + dates + post on the right.
           * The column wrappers are display:contents on narrow screens; `order` keeps the phone order.
           */}
          <CardContent className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-10">
            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
              <div className="order-1 space-y-5">
                <Field label="Type">
                  <Segmented fill ariaLabel="Type" value={draft.tone} onChange={(tone) => set({ tone })} options={TONES} />
                </Field>
                <Field
                  label="Background colour"
                  hint={
                    draft.color
                      ? "Text turns black or white, whichever reads better on this colour."
                      : "Uses the colours of the type above. Pick a colour or a gradient to choose your own."
                  }
                >
                  <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Background colour">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!draft.color}
                      title="The type's colours"
                      onClick={() => set({ color: null })}
                      className={cn(
                        "h-8 rounded-full border px-3 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        !draft.color ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent",
                      )}
                    >
                      Automatic
                    </button>
                    {NOTICE_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={draft.color === c}
                        aria-label={`Colour ${c}`}
                        title={c}
                        onClick={() => set({ color: c })}
                        className={cn(
                          "h-8 w-8 rounded-full ring-offset-2 ring-offset-background transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          draft.color === c ? "ring-2 ring-foreground" : "hover:scale-110",
                        )}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <label
                      title="Any colour"
                      className={cn(
                        "relative flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium text-muted-foreground hover:bg-accent focus-within:ring-2 focus-within:ring-ring",
                        customSolid && "border-foreground text-foreground",
                      )}
                    >
                      <span
                        className="h-4 w-4 rounded-full border"
                        style={{
                          background: customSolid ? draft.color! : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)",
                        }}
                      />
                      {customSolid ? draft.color : "Custom"}
                      <input
                        type="color"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        value={stops?.[0] ?? "#7c3aed"}
                        onChange={(e) => set({ color: e.target.value.toLowerCase() })}
                        aria-label="Pick any colour"
                      />
                    </label>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Gradient">
                    <span className="mr-0.5 text-xs font-medium text-muted-foreground">Gradient</span>
                    {NOTICE_GRADIENTS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        role="radio"
                        aria-checked={draft.color === g}
                        aria-label={`Gradient ${g.replace(",", " to ")}`}
                        title={g.replace(",", " → ")}
                        onClick={() => set({ color: g })}
                        className={cn(
                          "h-8 w-12 rounded-full ring-offset-2 ring-offset-background transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          draft.color === g ? "ring-2 ring-foreground" : "hover:scale-105",
                        )}
                        style={{ background: noticeBackground(g.split(",")) }}
                      />
                    ))}
                    {/* Custom gradient: pick each end. Picking one end of a solid colour starts from it. */}
                    <div
                      className={cn(
                        "flex h-8 items-center gap-1 rounded-full border pl-1 pr-2.5 text-xs font-medium text-muted-foreground focus-within:ring-2 focus-within:ring-ring",
                        customGradient && "border-foreground text-foreground",
                      )}
                      title="Your own gradient: pick the left and right colours"
                    >
                      {([0, 1] as const).map((end) => (
                        <label key={end} className="relative h-6 w-6 cursor-pointer rounded-full border hover:scale-110" style={{ background: gradEnds[end] }}>
                          <input
                            type="color"
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                            value={gradEnds[end]}
                            onChange={(e) => {
                              const next = [...gradEnds];
                              next[end] = e.target.value.toLowerCase();
                              set({ color: next.join(",") });
                            }}
                            aria-label={end === 0 ? "Gradient left colour" : "Gradient right colour"}
                          />
                        </label>
                      ))}
                      <span className="ml-1">{customGradient ? "Custom gradient" : "Custom"}</span>
                    </div>
                  </div>
                </Field>
                <Field label="Who can see it" hint={audienceHint}>
                  <Segmented
                    fill
                    ariaLabel="Who can see it"
                    value={draft.audience}
                    onChange={(audience) => set({ audience })}
                    options={AUDIENCES.map((a) => ({
                      value: a.value,
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          {a.value === "users" ? <Users className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />} {a.label}
                        </span>
                      ),
                    }))}
                  />
                </Field>
              </div>

              <div className="order-3 space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Preview</p>
                <div className="overflow-hidden rounded-xl border">
                  <NoticeItem
                    notice={{
                      tone: draft.tone,
                      color: draft.color,
                      title: draft.title.trim() || null,
                      message: draft.message.trim() || "Your message appears here.",
                    }}
                    onClose={() => {}}
                  />
                  <div className="flex h-10 items-center gap-2 border-t bg-background px-4">
                    <span className="h-2.5 w-24 rounded-full bg-muted" />
                    <span className="ml-auto h-2.5 w-12 rounded-full bg-muted" />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">People can close it with ×. It shows again if you edit it.</p>
              </div>
            </div>

            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
              <div className="order-2 space-y-5">
                <Field label="Title" htmlFor="notice-title" hint="Optional, shown in bold before the message.">
                  <Input id="notice-title" maxLength={80} value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="Happy Diwali!" />
                </Field>
                <Field label="Message" htmlFor="notice-message" required hint={`${draft.message.length}/400 · Web addresses become links.`}>
                  <Textarea
                    id="notice-message"
                    rows={3}
                    maxLength={400}
                    value={draft.message}
                    onChange={(e) => set({ message: e.target.value })}
                    placeholder="Wishing you and your family a bright and joyful Diwali."
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Show from" htmlFor="notice-from" hint="Empty = straight away">
                    <DateTimeField
                      id="notice-from"
                      value={draft.startsAt}
                      onChange={(startsAt) => {
                        // An end that's no longer after the start moves to keep the same length (or a day by default).
                        const from = startsAt ? new Date(startsAt).getTime() : null;
                        const until = draft.endsAt ? new Date(draft.endsAt).getTime() : null;
                        if (from !== null && until !== null && until <= from) {
                          const before = draft.startsAt ? new Date(draft.startsAt).getTime() : Date.now();
                          const length = until > before ? until - before : 86_400_000;
                          return set({ startsAt, endsAt: toLocalInput(new Date(from + length)) });
                        }
                        set({ startsAt });
                      }}
                      placeholder="Straight away"
                      min={new Date()}
                    />
                  </Field>
                  <Field label="Show until" htmlFor="notice-until" required>
                    <DateTimeField id="notice-until" value={draft.endsAt} onChange={(endsAt) => set({ endsAt })} clearable={false} min={untilMin(draft.startsAt)} />
                  </Field>
                </div>
                <div className="-mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Show for:</span>
                  {[
                    { l: "1 day", d: 1 },
                    { l: "3 days", d: 3 },
                    { l: "1 week", d: 7 },
                    { l: "2 weeks", d: 14 },
                  ].map((o) => (
                    <button
                      key={o.l}
                      type="button"
                      onClick={() => {
                        const from = fromLocalInput(draft.startsAt);
                        const base = from ? Math.max(new Date(from).getTime(), Date.now()) : Date.now();
                        set({
                          endsAt: toLocalInput(new Date(base + o.d * 86_400_000)),
                        });
                      }}
                      className="rounded-md px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Actions last, across the whole card */}
            <div className="order-4 flex flex-wrap items-center justify-end gap-2 border-t pt-5 lg:col-span-2">
              {(draft.id || draft.message || draft.title) && (
                <Button variant="ghost" onClick={() => setDraft(blank())}>
                  {draft.id ? "Cancel editing" : "Clear"}
                </Button>
              )}
              <Button disabled={!canSave} loading={save.isPending} onClick={() => save.mutate()}>
                <Megaphone />{" "}
                {draft.id
                  ? "Save changes"
                  : fromLocalInput(draft.startsAt) && new Date(fromLocalInput(draft.startsAt)!).getTime() > Date.now() + 60_000
                    ? "Schedule message"
                    : "Post message"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Posted messages</CardTitle>
            <CardDescription>Showing now and scheduled first. Up to three show at a time, newest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
              </div>
            ) : !data?.length ? (
              <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">No messages yet. Post one and it appears here.</p>
            ) : (
              <ul className="grid items-start gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {data.map((n) => (
                  <li key={n.id} className={cn("rounded-xl border p-3", n.status === "ended" && "opacity-70", draft.id === n.id && "ring-2 ring-primary")}>
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      <Badge variant={n.status === "live" ? "success" : n.status === "scheduled" ? "default" : "secondary"}>
                        {n.status === "live" ? "Showing now" : n.status === "scheduled" ? "Scheduled" : "Ended"}
                      </Badge>
                      <Badge variant="outline">
                        {n.audience === "everyone" ? <Globe /> : <Users />} {n.audience === "everyone" ? "Everyone" : "Signed-in users"}
                      </Badge>
                      <Badge variant="outline">{TONES.find((t) => t.value === n.tone)?.label}</Badge>
                    </div>
                    <NoticeItem notice={n} variant="card" className="text-[13px]" />
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <CalendarClock className="mt-px h-3.5 w-3.5 shrink-0" />
                      {formatWhen(n.startsAt)} → {formatWhen(n.endsAt)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" className="h-8" onClick={() => edit(n)}>
                        <Pencil /> {n.status === "ended" ? "Edit and post again" : "Edit"}
                      </Button>
                      {n.status !== "ended" && (
                        <Button size="sm" variant="ghost" className="h-8" loading={end.isPending && end.variables === n.id} onClick={() => end.mutate(n.id)}>
                          <Square /> End now
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="h-8 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setToDelete(n)}>
                        <Trash2 /> Delete
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <AdminPushCard />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Delete this message?"
        description={toDelete?.status === "ended" ? "It's removed from this list." : "It stops showing and is removed from this list."}
        loading={del.isPending}
        onConfirm={() => {
          if (toDelete) del.mutate(toDelete.id);
        }}
      />
    </div>
  );
}
