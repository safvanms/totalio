"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Check, Copy, Download, Eye, Mail, Send, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/common";
import { api, errorMessage } from "@/lib/api-client";
import { SITE } from "@/lib/site";
import { cleanAnnouncement, firstName } from "@/lib/announcement";
import { pluralize } from "@/lib/utils";

const AUDIENCES = [
  { value: "active", label: "Active users", hint: "Signed in or used the app in the last 30 days" },
  { value: "all", label: "All users" },
  { value: "subscribed", label: "Subscribed" },
  { value: "limit", label: "Limit reached, not subscribed" },
  { value: "expired", label: "Plan expired" },
  { value: "free", label: "On free plan" },
  { value: "frequent", label: "Frequent users" },
  { value: "sleeping", label: "Not started yet (sleeping)", hint: "Signed up but never added a category or expense" },
  { value: "dormant", label: "Dormant (30 days)" },
  { value: "new", label: "New (7 days)" },
] as const;
type Audience = (typeof AUDIENCES)[number]["value"];

/*
 * Templates hold only the body: every email already starts with "Hi <first name>,"
 * and ends with "— The Totalio team", an "Open Totalio" button and the website.
 */
const TEMPLATES: { label: string; subject: string; message: string; audience?: Audience }[] = [
  {
    label: "Get started today",
    audience: "sleeping",
    subject: "Your Totalio account is ready. Let's get you started",
    message:
      "Thank you for signing up for Totalio. We noticed you haven't added anything yet, so we wanted to share how easy it is to begin.\n\nGetting started takes less than two minutes:\n\n1. Create your first category, such as Groceries, Rent or Travel\n2. Add an expense: just a name, an amount and a date\n3. Open the dashboard to see where your money goes, by day, month or category\n\nThat's all it takes. Every entry you add makes your reports and charts clearer, and a few minutes a week is enough to stay on top of your spending.\n\nWould you like to look around first? Try the demo, a separate sample account with realistic data, so you can see Totalio in action before adding anything of your own. Open Settings and choose \"Try the demo\":\n\nhttps://www.totalio.in/settings?highlight=demo#demo\n\nIf anything is unclear or you need a hand, simply reply to this email. We read every message and are happy to help.\n\nWe're glad to have you with us, and we look forward to helping you take control of your money, starting today.",
  },
  {
    label: "New version live",
    subject: "A new version of Totalio is live",
    message:
      "We're excited to announce that a new version of Totalio is now live!\n\nWe've been working to make your experience better, smoother and more productive. Here's what's new:\n\n• An improved, easier-to-use interface\n• Faster performance for a smoother experience\n• Bug fixes and stability improvements\n• Many small refinements that make managing your finances easier\n\nLog in to explore the latest version. Have questions, feedback or suggestions? We'd love to hear from you: just reply to this email or write to support@totalio.in.\n\nThank you for choosing Totalio and being part of our growing community. Stay financially smarter!",
  },
  {
    label: "Try the demo",
    subject: "See Totalio in action with the new demo",
    message:
      "Not sure where to start? You can now try Totalio with a ready-made demo.\n\nThe demo opens a separate, temporary account filled with realistic sample expenses, cash entries and loans, so you can see the dashboard, reports and charts in action before adding anything of your own.\n\nYour own data is never touched, and the demo is deleted as soon as you exit.\n\nTo try it: open Totalio, go to Settings and click \"Try the demo\".\n\nhttps://www.totalio.in/settings?highlight=demo#demo\n\nWe hope it helps you get the most out of Totalio!",
  },
  {
    label: "Update coming · back up",
    subject: "A new Totalio update is coming. Please back up your data",
    message:
      "We're getting a new update of Totalio ready, with improvements we think you'll like.\n\nTo be extra safe, please take a backup of your data before then: open Totalio, go to Settings → Data → Export, and download the JSON file. You can import it again at any time.\n\nThank you for using Totalio!",
  },
  {
    label: "Scheduled maintenance",
    subject: "Short Totalio maintenance",
    message:
      "Totalio will be briefly unavailable for maintenance on [date] between [time] and [time] (IST).\n\nYour data is safe and nothing needs to be done. Thank you for your patience!",
  },
];

interface AudienceData {
  count: number;
  recipients: { name: string; email: string }[];
  canSend: boolean;
}

export function AdminEmailsView() {
  const [audience, setAudience] = useState<Audience>("active");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [preview, setPreview] = useState(false);

  const data = useQuery({
    queryKey: ["admin", "broadcast", audience],
    queryFn: () => api<AudienceData>(`/api/admin/broadcast?audience=${audience}`),
  });
  const send = useMutation({
    mutationFn: (test: boolean) => api<{ sent: number; failed: string[]; test: boolean; dev: boolean }>("/api/admin/broadcast", { method: "POST", json: { audience, subject, message, test } }),
  });

  const count = data.data?.count ?? 0;
  const emails = data.data?.recipients.map((r) => r.email) ?? [];
  const body = cleanAnnouncement(message);
  const trimmed = body !== message.trim();
  const ready = subject.trim().length >= 3 && body.length >= 10;
  const hint = AUDIENCES.find((a) => a.value === audience);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(emails.join(", "));
      setCopied(true);
      toast.success(`${pluralize(emails.length, "email address", "email addresses")} copied`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy. Use Download CSV instead.");
    }
  };
  const download = () => {
    const rows = [["name", "email"], ...(data.data?.recipients ?? []).map((r) => [r.name, r.email])];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `totalio-${audience}-users.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const run = async (test: boolean) => {
    try {
      const r = await send.mutateAsync(test);
      const where = r.dev ? " (development: printed in the server console)" : "";
      if (r.test) toast.success(`Test sent to ${SITE.email}${where}`);
      else {
        toast.success(`Sent to ${pluralize(r.sent, "person", "people")}${r.failed.length ? `; ${r.failed.length} failed` : ""}${where}`);
        // Start fresh so the same announcement can't be sent twice by accident.
        setSubject("");
        setMessage("");
        setPreview(false);
      }
      setConfirm(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <PageHeader title="Email users" description={`Send announcements from ${SITE.email}, or copy addresses to send from Zoho.`} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {/* Audience */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" /> Recipients
            </CardTitle>
            <CardDescription>Suspended accounts and unverified email addresses are always left out.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Select value={audience} onValueChange={(v) => setAudience(v as Audience)}>
              <SelectTrigger aria-label="Who gets it">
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
            {"hint" in (hint ?? {}) && <p className="-mt-2 text-xs text-muted-foreground">{(hint as { hint: string }).hint}</p>}

            <div className="rounded-xl bg-muted/50 p-4">
              {data.isLoading ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                <p className="text-3xl font-semibold tracking-tight">{count.toLocaleString()}</p>
              )}
              <p className="text-xs text-muted-foreground">{count === 1 ? "person" : "people"} in this group</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={copy} disabled={!emails.length}>
                {copied ? <Check className="text-success" /> : <Copy />} Copy emails
              </Button>
              <Button variant="outline" onClick={download} disabled={!emails.length}>
                <Download /> Download CSV
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Sending from Zoho? Paste the copied addresses into <strong>Bcc</strong> (never To or Cc), so people don&apos;t see each other&apos;s emails.
            </p>

            {!!emails.length && (
              <details className="rounded-lg border text-xs">
                <summary className="cursor-pointer px-3 py-2 font-medium">Show addresses</summary>
                <ul className="max-h-56 overflow-y-auto border-t px-3 py-2">
                  {data.data!.recipients.map((r) => (
                    <li key={r.email} className="flex justify-between gap-3 py-1">
                      <span className="truncate">{r.name}</span>
                      <span className="truncate text-muted-foreground">{r.email}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </CardContent>
        </Card>

        {/* Compose */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" /> Message
            </CardTitle>
            <CardDescription>
              Each person gets their own email. &ldquo;Hi &lt;first name&gt;,&rdquo; and &ldquo;— The {SITE.name} team&rdquo; are added for you, so write only
              the body. Replies go to {SITE.email}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.data && !data.data.canSend && (
              <p className="flex gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
                <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
                <span>
                  Sending isn&apos;t set up on this server (RESEND_API_KEY is missing). In development the emails are only printed in the server console. You
                  can still copy the addresses and send from Zoho.
                </span>
              </p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => {
                    setSubject(t.subject);
                    setMessage(t.message);
                    if (t.audience) setAudience(t.audience);
                  }}
                  className="rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Field label="Subject" htmlFor="bc-subject" required>
              <Input id="bc-subject" value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. A new update is coming" />
            </Field>
            <Field label="Message" htmlFor="bc-message" required>
              <Textarea
                id="bc-message"
                rows={9}
                value={message}
                maxLength={10000}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={"Write only the body (no \"Hi …\" or \"Team Totalio\"; those are added).\nLeave an empty line between paragraphs. Links (https://…) become clickable."}
              />
            </Field>
            {trimmed && body && (
              <p className="-mt-2 text-xs text-muted-foreground">Your greeting or sign-off lines will be left out, since the email adds its own.</p>
            )}

            {preview && ready && (
              <div className="rounded-xl border bg-muted/30 p-4 text-sm">
                <p className="text-xs text-muted-foreground">
                  From {SITE.name} &lt;{SITE.email}&gt; · Subject: <span className="font-medium text-foreground">{subject}</span>
                </p>
                <div className="mt-3 space-y-3 whitespace-pre-wrap leading-relaxed">
                  <p>Hi {firstName(data.data?.recipients[0]?.name ?? "")},</p>
                  {body.split(/\n{2,}/).map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                  <p>— The {SITE.name} team</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button variant="ghost" onClick={() => setPreview((p) => !p)} disabled={!ready}>
                <Eye /> {preview ? "Hide preview" : "Preview"}
              </Button>
              <Button variant="outline" onClick={() => run(true)} disabled={!ready || send.isPending} loading={send.isPending && send.variables === true}>
                Send test to {SITE.email}
              </Button>
              <Button className="sm:ml-auto" onClick={() => setConfirm(true)} disabled={!ready || !count || send.isPending}>
                <Send /> Send to {pluralize(count, "person", "people")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={(o) => !o && setConfirm(false)}
        title={`Send to ${pluralize(count, "person", "people")}?`}
        description={`"${subject}" will be emailed from ${SITE.email} to everyone in "${hint?.label ?? audience}". This can't be undone.`}
        destructive={false}
        confirmLabel="Send now"
        loading={send.isPending}
        onConfirm={() => run(false)}
      />
    </>
  );
}
