"use client";

/* eslint-disable @next/next/no-img-element -- previews of an uploaded image */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, CalendarClock, Database, Download, ImagePlus, LogOut, PauseCircle, PlayCircle, ScrollText, ShieldCheck, Siren, Smartphone, Trash2, Upload, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Switch, Textarea } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/common";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { DateTimeField } from "@/components/shared/date-time-field";
import { api, errorMessage } from "@/lib/api-client";
import { DEFAULT_EMERGENCY_MESSAGE, DEFAULT_EMERGENCY_TITLE, DEFAULT_PAUSE_MESSAGE, LOGO_MAX_BYTES, type Emergency, type FestivalLogoInfo, type SignInPause } from "@/lib/notices";
import { formatWhen, fromLocalInput, toLocalInput } from "@/lib/local-datetime";
import { cn, pluralize } from "@/lib/utils";
import { GUIDE_MAX_BYTES, type UserGuideInfo } from "@/lib/user-guide";
import type { WaitlistSummary } from "@/lib/server/waitlist";
import type { UsageDay } from "@/lib/server/db-usage";

interface SiteData {
  emergency: Emergency;
  signins: SignInPause;
  signedIn: { sessions: number; people: number };
  logo: FestivalLogoInfo | null;
  guide: UserGuideInfo | null;
}

const KEY = ["admin", "site"];

export function AdminSiteView() {
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: () => api<SiteData>("/api/admin/site") });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Site"
        description="Emergency mode for maintenance, pause sign-ins when you need to, show a festival logo in place of the Totalio logo, and share the user guide."
        actions={<CompleteLogsButton />}
      />
      {isLoading || !data ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-80 rounded-2xl" />
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <EmergencyCard emergency={data.emergency} />
          <SignInsCard data={data} />
          <FestivalLogoCard logo={data.logo} />
          <UserGuideCard guide={data.guide} />
          <WaitlistCard />
          <DbUsageCard />
        </div>
      )}
    </div>
  );
}

/** "Complete logs": asks first, then opens every account's activity log (for inspecting a problem). */
function CompleteLogsButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <ScrollText /> Complete logs
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        destructive={false}
        title="Open the complete logs?"
        description="This shows every account's activity from the latest 3 months, with names, emails, IP addresses and devices. Use it to look into a problem. You can download up to 3 months from there."
        confirmLabel="Open logs"
        onConfirm={() => {
          setOpen(false);
          router.push("/admin/logs");
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Emergency mode                                                       */
/* ------------------------------------------------------------------ */

function EmergencyCard({ emergency }: { emergency: Emergency }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(emergency.title === DEFAULT_EMERGENCY_TITLE ? "" : emergency.title);
  const [message, setMessage] = useState(emergency.message === DEFAULT_EMERGENCY_MESSAGE ? "" : emergency.message);
  const [confirmOn, setConfirmOn] = useState(false);
  // Phone notifications to app users: optional when it starts, on by default when it ends.
  const [notifyStart, setNotifyStart] = useState(false);
  const [notifyBack, setNotifyBack] = useState(true);
  const shownTitle = title.trim() || DEFAULT_EMERGENCY_TITLE;
  const shownMessage = message.trim() || DEFAULT_EMERGENCY_MESSAGE;

  const save = useMutation({
    mutationFn: (on: boolean) => api<Emergency>("/api/admin/emergency", { method: "PUT", json: { on, title: title.trim() || undefined, message: message.trim() || undefined, notify: on ? notifyStart : notifyBack } }),
    onSuccess: (v, on) => {
      qc.invalidateQueries({ queryKey: KEY });
      toast.success(on === emergency.on ? "Emergency message updated" : v.on ? "Emergency mode is on" : "Emergency mode is off. Everyone can use Totalio again");
      setConfirmOn(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const changed = emergency.on && (shownTitle !== emergency.title || shownMessage !== emergency.message);

  return (
    <Card className={cn("lg:col-span-2", emergency.on && "border-destructive/50 ring-1 ring-destructive/30")}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            {emergency.on ? <Siren className="h-5 w-5 text-destructive" /> : <ShieldCheck className="h-5 w-5 text-success" />}
            Emergency message
          </CardTitle>
          {emergency.on ? <Badge variant="destructive">On since {formatWhen(emergency.since)}</Badge> : <Badge variant="success">Off</Badge>}
        </div>
        <CardDescription>
          For rare updates and maintenance. While it&apos;s on, every page except the landing page shows only this message with the Totalio logo, on the website and in the iPhone and Android apps.
          Nobody can open another page or do anything: every save, edit and sign-in is refused. The admin area keeps working so you can turn it off. Entries the apps saved offline wait and are sent afterwards.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 rounded-xl border p-3.5">
              <div className="min-w-0">
                <p className="text-sm font-medium">Turn on emergency mode</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Open pages switch to the message within a couple of minutes, or as soon as someone tries to do anything.</p>
              </div>
              <Switch checked={emergency.on} disabled={save.isPending} aria-label="Emergency mode" onCheckedChange={(on) => (on ? setConfirmOn(true) : save.mutate(false))} />
            </div>
            {emergency.on && (
              <div className="flex items-start justify-between gap-4 rounded-xl border p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Tell app users when it&apos;s back</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">When you turn it off, phones with the app get “Totalio is back”.</p>
                </div>
                <Switch checked={notifyBack} aria-label="Tell app users when it's back" onCheckedChange={setNotifyBack} />
              </div>
            )}
            <Field label="Title" htmlFor="emergency-title-input" hint={`Leave empty for: “${DEFAULT_EMERGENCY_TITLE}”`}>
              <Input id="emergency-title-input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={DEFAULT_EMERGENCY_TITLE} />
            </Field>
            <Field label="Description" htmlFor="emergency-message-input" hint="What's happening and when you expect to be back. Leave empty for the default text.">
              <Textarea id="emergency-message-input" rows={4} maxLength={600} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={DEFAULT_EMERGENCY_MESSAGE} />
            </Field>
            {changed && (
              <Button size="sm" variant="outline" loading={save.isPending} onClick={() => save.mutate(true)}>
                Update the message
              </Button>
            )}
          </div>

          {/* What people will see */}
          <div className="flex flex-col">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Preview</p>
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border bg-muted/30 px-6 py-8 text-center">
              <BrandLogo className="h-11 w-11" />
              <BrandWordmark className="mt-2 text-lg" />
              <p className="mt-6 text-balance text-lg font-semibold tracking-tight">{shownTitle}</p>
              <p className="mt-2 whitespace-pre-line text-pretty text-sm leading-relaxed text-muted-foreground">{shownMessage}</p>
            </div>
          </div>
        </div>
      </CardContent>

      <ConfirmDialog
        open={confirmOn}
        onOpenChange={setConfirmOn}
        title="Turn on emergency mode?"
        description={
          <>
            Everyone, on the website and in the apps, will see only this message until you turn it off. Nobody will be able to open a page, save, edit or sign in. The landing page stays open.
            <span className="mt-2 block rounded-lg bg-muted px-3 py-2 text-foreground">
              <span className="block font-medium">{shownTitle}</span>
              <span className="mt-1 block whitespace-pre-line">{shownMessage}</span>
            </span>
            <span className="mt-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-foreground">
              <span className="text-sm">Also send it as a phone notification to app users</span>
              <Switch checked={notifyStart} aria-label="Send a phone notification" onCheckedChange={setNotifyStart} />
            </span>
          </>
        }
        confirmLabel="Turn on emergency mode"
        loading={save.isPending}
        onConfirm={() => save.mutate(true)}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile-app waitlist                                                  */
/* ------------------------------------------------------------------ */

const PLATFORM_LABEL: Record<string, string> = { android: "Android", ios: "iPhone", any: "Either" };

function WaitlistCard() {
  const { data } = useQuery({ queryKey: ["admin", "waitlist"], queryFn: () => api<WaitlistSummary>("/api/admin/waitlist") });
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-primary" /> Mobile app waitlist
          </CardTitle>
          <Badge variant="secondary">{data ? pluralize(data.total, "person", "people") : "…"}</Badge>
        </div>
        <CardDescription>People who asked on the homepage to hear when the mobile app launches. Email them only about the launch.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!data ? (
          <Skeleton className="h-24 rounded-xl" />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              {(["android", "ios", "any"] as const).map((p) => (
                <div key={p} className="rounded-xl border bg-muted/40 p-3">
                  <p className="text-xl font-semibold tabular-nums">{data[p]}</p>
                  <p className="text-xs text-muted-foreground">{PLATFORM_LABEL[p]}</p>
                </div>
              ))}
            </div>
            {data.latest.length > 0 && (
              <ul className="divide-y rounded-xl border text-sm">
                {data.latest.map((r) => (
                  <li key={r.email} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="truncate">{r.email}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {PLATFORM_LABEL[r.platform] ?? r.platform} · {formatWhen(r.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Button asChild variant="outline" disabled={!data.total}>
              <a href="/api/admin/waitlist?format=csv" download>
                <Download /> Download all (CSV)
              </a>
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Database use                                                         */
/* ------------------------------------------------------------------ */

const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Database calls per day and the features using the most today (lib/server/db-usage.ts). */
function DbUsageCard() {
  const { data, refetch, isFetching } = useQuery({ queryKey: ["admin", "db-usage"], queryFn: () => api<{ days: UsageDay[] }>("/api/admin/db-usage") });
  const days = data?.days ?? [];
  const today = days[0];
  const max = Math.max(1, ...days.map((d) => d.total));
  const top = today ? Object.entries(today.byRoute).sort((a, b) => b[1] - a[1]).slice(0, 8) : [];
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-primary" /> Database use
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={async () => {
              const r = await refetch();
              if (r.error) toast.error(errorMessage(r.error));
              else toast.success("Database use updated", { description: `${(r.data?.days[0]?.total ?? 0).toLocaleString("en-IN")} calls counted today` });
            }}
          >
            Refresh
          </Button>
        </div>
        <CardDescription>
          Database calls counted by Totalio, by day (India time) and by feature. Saved every 30 minutes, so the latest may not show yet; Prisma&apos;s own count, which is billed, runs a little higher.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!data ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : (
          <>
            <ul className="space-y-1.5 text-sm">
              {days.map((d) => (
                <li key={d.day} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 text-muted-foreground">{dayLabel(d.day)}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${(d.total / max) * 100}%` }} />
                  </span>
                  <span className="w-16 shrink-0 text-right tabular-nums">{d.total.toLocaleString("en-IN")}</span>
                </li>
              ))}
            </ul>
            {top.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Most used today</p>
                <ul className="divide-y rounded-xl border text-sm">
                  {top.map(([name, n]) => (
                    <li key={name} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="truncate font-mono text-xs">{name}</span>
                      <span className="shrink-0 tabular-nums">{n.toLocaleString("en-IN")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Sign-ins                                                             */
/* ------------------------------------------------------------------ */

function SignInsCard({ data }: { data: SiteData }) {
  const qc = useQueryClient();
  const { signins, signedIn } = data;
  const [message, setMessage] = useState(signins.message === DEFAULT_PAUSE_MESSAGE ? "" : signins.message);
  const [confirmPause, setConfirmPause] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  const save = useMutation({
    mutationFn: (paused: boolean) => api<SignInPause>("/api/admin/site", { method: "PUT", json: { paused, message: message.trim() || undefined } }),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: KEY });
      toast.success(v.paused ? "Sign-ins are paused" : "Sign-ins are open again");
      setConfirmPause(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const signOut = useMutation({
    mutationFn: () => api<{ ended: number }>("/api/admin/site", { method: "POST", json: { action: "sign-out-everyone" } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: KEY });
      toast.success(`Signed everyone out (${pluralize(r.ended, "session")} ended)`);
      setConfirmOut(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const changedMessage = signins.paused && (message.trim() || DEFAULT_PAUSE_MESSAGE) !== signins.message;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            {signins.paused ? <PauseCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" /> : <PlayCircle className="h-5 w-5 text-success" />}
            Sign-ins
          </CardTitle>
          {signins.paused ? <Badge variant="warning">Paused since {formatWhen(signins.since)}</Badge> : <Badge variant="success">Open</Badge>}
        </div>
        <CardDescription>
          Pausing stops all new sign-ins and sign-ups: email and password, Google, Apple, password reset links and new accounts. People who are already signed in carry on as usual.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-start justify-between gap-4 rounded-xl border p-3.5">
          <div className="min-w-0">
            <p className="text-sm font-medium">Pause sign-ins and sign-ups</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Use it during maintenance, an incident, or whenever you need to stop people getting in.</p>
          </div>
          <Switch
            checked={signins.paused}
            disabled={save.isPending}
            aria-label="Pause sign-ins and sign-ups"
            onCheckedChange={(on) => (on ? setConfirmPause(true) : save.mutate(false))}
          />
        </div>

        <Field
          label="Message on the sign-in page"
          htmlFor="pause-message"
          hint={`Shown on the sign-in and sign-up pages while paused, and to anyone who tries. Leave empty for: “${DEFAULT_PAUSE_MESSAGE}”`}
        >
          <Textarea id="pause-message" rows={3} maxLength={200} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={DEFAULT_PAUSE_MESSAGE} />
        </Field>
        {changedMessage && (
          <Button size="sm" variant="outline" loading={save.isPending} onClick={() => save.mutate(true)}>
            Update the message
          </Button>
        )}

        <div className="rounded-xl border border-destructive/25 bg-destructive/[0.03] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Users className="h-4 w-4 text-muted-foreground" />
                {pluralize(signedIn.people, "person", "people")} signed in now
                <span className="font-normal text-muted-foreground">({pluralize(signedIn.sessions, "device")})</span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Signing everyone out ends every session on every device. Pause sign-ins first so people can&apos;t sign straight back in. Your admin sign-in isn&apos;t affected.
              </p>
            </div>
            <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmOut(true)}>
              <LogOut /> Sign everyone out
            </Button>
          </div>
        </div>
      </CardContent>

      <ConfirmDialog
        open={confirmPause}
        onOpenChange={setConfirmPause}
        title="Pause sign-ins?"
        description={
          <>
            Nobody will be able to sign in or create an account until you turn this off. People already signed in stay signed in.
            <span className="mt-2 block rounded-lg bg-muted px-3 py-2 text-foreground">“{message.trim() || DEFAULT_PAUSE_MESSAGE}”</span>
          </>
        }
        confirmLabel="Pause sign-ins"
        loading={save.isPending}
        onConfirm={() => save.mutate(true)}
      />
      <ConfirmDialog
        open={confirmOut}
        onOpenChange={setConfirmOut}
        title="Sign everyone out?"
        description={
          <>
            This ends all {pluralize(signedIn.sessions, "session")} right away, on every device. Unsaved changes in open pages are lost.
            {!signins.paused && <span className="mt-2 block font-medium text-foreground">Sign-ins are open, so people can sign back in straight away.</span>}
          </>
        }
        confirmLabel="Sign everyone out"
        loading={signOut.isPending}
        onConfirm={() => signOut.mutate()}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Festival logo                                                        */
/* ------------------------------------------------------------------ */

/** Loads the chosen file and redraws it at most 512×512 (keeps its shape and transparency). */
async function prepareImage(file: File): Promise<string> {
  if (!/^image\/(png|webp|jpeg|gif)$/.test(file.type)) throw new Error("Choose a PNG, WebP or JPEG image.");
  if (file.size > 10_000_000) throw new Error("That file is over 10 MB. Choose a smaller image.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Couldn't open that image."));
      i.src = url;
    });
    for (const max of [512, 384, 256]) {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("This browser can't prepare the image.");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      // WebP is smallest; browsers that can't make WebP give PNG instead.
      const out = canvas.toDataURL("image/webp", 0.92);
      if ((out.length * 3) / 4 <= LOGO_MAX_BYTES) return out;
    }
    throw new Error("That image is too detailed to use as a logo. Try a simpler one.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function logoStatus(logo: FestivalLogoInfo) {
  const now = Date.now();
  if (logo.live) return { label: "Showing now", variant: "success" as const };
  if (logo.startsAt && new Date(logo.startsAt).getTime() > now) return { label: `Starts ${formatWhen(logo.startsAt)}`, variant: "default" as const };
  return { label: "Ended", variant: "secondary" as const };
}

/** How the logo looks in the header, in light and dark. */
function HeaderPreview({ src }: { src: string }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {[false, true].map((dark) => (
        <div key={String(dark)} className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2.5", dark ? "dark border-white/10 bg-[hsl(228_20%_10%)] text-white" : "bg-white text-slate-900")}>
          <img src={src} alt="" className="h-9 w-9 shrink-0 rounded-[22%] object-contain drop-shadow-[0_4px_12px_rgba(124,50,249,0.3)]" />
          <BrandWordmark className="text-[17px]" />
          <span className="ml-auto text-[11px] text-muted-foreground">{dark ? "Dark" : "Light"}</span>
        </div>
      ))}
    </div>
  );
}

function FestivalLogoCard({ logo }: { logo: FestivalLogoInfo | null }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [name, setName] = useState(logo?.name ?? "");
  const [startsAt, setStartsAt] = useState(toLocalInput(logo?.startsAt));
  const [endsAt, setEndsAt] = useState(toLocalInput(logo?.endsAt));
  const [preparing, setPreparing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const save = useMutation({
    mutationFn: () =>
      api<FestivalLogoInfo>("/api/admin/festival-logo", {
        method: "PUT",
        json: { image: image ?? undefined, name: name.trim() || null, startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt) },
      }),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: KEY });
      setImage(null);
      toast.success(v.live ? "Festival logo is live. Everyone sees it within a minute or two." : "Festival logo saved. It shows from the start date.");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api("/api/admin/festival-logo", { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      setImage(null);
      setName("");
      setStartsAt("");
      setEndsAt("");
      setConfirmRemove(false);
      toast.success("Removed. The usual Totalio logo is back within a minute or two.");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setPreparing(true);
    try {
      setImage(await prepareImage(file));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPreparing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const shown = image ?? logo?.previewUrl ?? null;
  const status = logo ? logoStatus(logo) : null;
  const datesChanged = !!logo && (name.trim() !== (logo.name ?? "") || startsAt !== toLocalInput(logo.startsAt) || endsAt !== toLocalInput(logo.endsAt));
  const canSave = !!image || datesChanged;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <ImagePlus className="h-5 w-5 text-primary" /> Festival logo
          </CardTitle>
          {status ? <Badge variant={status.variant}>{status.label}</Badge> : <Badge variant="secondary">Usual logo</Badge>}
        </div>
        <CardDescription>
          Replaces the Totalio logo everywhere (home page, sign-in, the app and here) for Diwali, Eid, Onam, Christmas and other occasions. Remove it, or let it end, and the usual logo comes back.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center gap-4">
          <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border bg-muted/40 p-2">
            {shown ? <img src={shown} alt="Festival logo" className="max-h-full max-w-full rounded-[22%] object-contain" /> : <img src="/brand/logo-256.png" alt="Usual Totalio logo" className="h-16 w-16 object-contain" />}
          </div>
          <div className="min-w-0 space-y-2">
            <input ref={fileRef} type="file" accept="image/png,image/webp,image/jpeg,image/gif" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-label="Choose a festival logo image" />
            <Button variant="outline" size="sm" loading={preparing} onClick={() => fileRef.current?.click()}>
              {!preparing && <Upload />} {logo || image ? "Choose another image" : "Upload a logo"}
            </Button>
            <p className="text-xs text-muted-foreground">A square PNG or WebP with a transparent background works best, at least 256 × 256. It&apos;s resized to 512 × 512 at most.</p>
          </div>
        </div>

        {shown && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">{image ? "Preview (not saved yet)" : "How it looks"}</p>
            <HeaderPreview src={shown} />
          </div>
        )}

        {(logo || image) && (
          <>
            <Field label="Occasion" htmlFor="logo-name" hint="For your reference, e.g. Diwali 2026.">
              <Input id="logo-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Diwali" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Show from" htmlFor="logo-from" hint="Empty = straight away">
                <DateTimeField
                  id="logo-from"
                  value={startsAt}
                  onChange={(v) => {
                    setStartsAt(v);
                    // An end that's no longer after the new start is cleared, to be picked again.
                    if (v && endsAt && new Date(endsAt) <= new Date(v)) setEndsAt("");
                  }}
                  placeholder="Straight away"
                  min={new Date()}
                />
              </Field>
              <Field label="Show until" htmlFor="logo-until" hint="Empty = until you remove it">
                <DateTimeField
                  id="logo-until"
                  value={endsAt}
                  onChange={setEndsAt}
                  placeholder="Until you remove it"
                  min={new Date(Math.max(Date.now(), startsAt ? new Date(startsAt).getTime() + 300_000 : 0))}
                />
              </Field>
            </div>
            {logo && (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <CalendarClock className="mt-px h-3.5 w-3.5 shrink-0" />
                {logo.startsAt || logo.endsAt
                  ? `Shows ${logo.startsAt ? `from ${formatWhen(logo.startsAt)}` : "now"}${logo.endsAt ? ` until ${formatWhen(logo.endsAt)}` : " until you remove it"}.`
                  : "Shows until you remove it."}{" "}
                Changes reach people&apos;s screens within a minute or two.
              </p>
            )}
            {/* Actions last, as on every admin form */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-5">
              {logo && !image && (
                <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmRemove(true)}>
                  <Trash2 /> Remove festival logo
                </Button>
              )}
              {image && (
                <Button variant="ghost" onClick={() => setImage(null)}>
                  Cancel
                </Button>
              )}
              <Button disabled={!canSave} loading={save.isPending} onClick={() => save.mutate()}>
                {image ? (logo ? "Replace the logo" : "Use this logo") : "Save changes"}
              </Button>
            </div>
          </>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove the festival logo?"
        description="The usual Totalio logo comes back everywhere within a minute or two."
        confirmLabel="Remove"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* User guide                                                           */
/* ------------------------------------------------------------------ */

const sizeLabel = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

function UserGuideCard({ guide }: { guide: UserGuideInfo | null }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const upload = useMutation({
    mutationFn: (file: File) =>
      api<UserGuideInfo>("/api/admin/user-guide", {
        method: "PUT",
        body: file,
        headers: { "Content-Type": "application/pdf", "X-File-Name": encodeURIComponent(file.name) },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      toast.success(guide ? "User guide replaced. Everyone gets the new one." : "User guide uploaded. Everyone can download it now.");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api("/api/admin/user-guide", { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      setConfirmRemove(false);
      toast.success("User guide removed. The download option is hidden.");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const pick = (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      toast.error("Choose a PDF file.");
      return;
    }
    if (file.size > GUIDE_MAX_BYTES) {
      toast.error("The PDF is too large. Use one under 4 MB.");
      return;
    }
    upload.mutate(file);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" /> User guide
          </CardTitle>
          {guide ? <Badge variant="success">Available</Badge> : <Badge variant="secondary">Not uploaded</Badge>}
        </div>
        <CardDescription>
          A PDF that explains Totalio. People download it from their account menu and from the welcome prompt new accounts see. While no guide is uploaded, the option stays hidden.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {guide && (
          <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BookOpen className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={guide.name}>
                {guide.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {sizeLabel(guide.size)} · uploaded {formatWhen(guide.updatedAt)}
              </p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <a href={guide.url} download>
                <Download /> Download
              </a>
            </Button>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-label="Choose the user guide PDF" />
          A PDF under 4 MB. People always get the latest one you upload.</p>
        {/* Actions last, as on every admin form */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-5">
          {guide && (
            <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmRemove(true)}>
              <Trash2 /> Remove user guide
            </Button>
          )}
          <Button loading={upload.isPending} onClick={() => fileRef.current?.click()}>
            {!upload.isPending && <Upload />} {guide ? "Upload a new version" : "Upload the user guide"}
          </Button>
        </div>
      </CardContent>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove the user guide?"
        description="The download option disappears from everyone's account menu and the welcome prompt."
        confirmLabel="Remove"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Card>
  );
}
