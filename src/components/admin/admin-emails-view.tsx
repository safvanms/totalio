"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Check, Copy, Download, Eye, Mail, Plus, RotateCcw, Search, Send, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/common";
import { api, errorMessage } from "@/lib/api-client";
import { SITE } from "@/lib/site";
import { cleanAnnouncement, firstName } from "@/lib/announcement";
import { pluralize } from "@/lib/utils";
import { useDebounced } from "@/components/admin/admin-audit-log";
import { SAMPLE_DETAILS, SUBSCRIPTION_MESSAGE, SUBSCRIPTION_SUBJECT, subscriptionEmail } from "@/lib/subscription-email";

const AUDIENCES = [
  { value: "chosen", label: "Only people I choose", hint: "Nobody is added for you: search below and pick the people who should get it" },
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
 * and ends with "— Totalio", an "Open Totalio" button and the website.
 */
type Kind = "announcement" | "subscription";
const TEMPLATES: { label: string; subject: string; message: string; audience?: Audience; kind?: Kind }[] = [
  {
    label: "Subscription welcome",
    audience: "subscribed",
    kind: "subscription",
    subject: SUBSCRIPTION_SUBJECT,
    message: SUBSCRIPTION_MESSAGE,
  },
  {
    label: "Subscribe to continue",
    audience: "limit",
    subject: "Continue your Totalio journey with a plan that suits you",
    message:
      "Thank you for choosing Totalio to keep track of your money. We truly hope it has made managing your expenses a little easier every day.\n\nYour current Totalio plan has come to an end. To keep adding expenses and enjoy everything Totalio offers, please choose a plan that suits you. It only takes a minute:\n\nhttps://www.totalio.in/settings?s=plan\n\nWith a subscription, you can continue to enjoy:\n\n• Unlimited expenses and categories\n• Your dashboard, charts and reports, always up to date\n• Cash in hand, bank balances and your borrowing & lending tracker\n• Access on your phone, tablet and computer\n\nPlease don't worry about your data. Everything you've added is safe in your account and will be right there waiting for you when you continue. You can also export it at any time.\n\nIf you have any questions about the plans, or if there's anything we can do better, simply reply to this email. We read every message and would be glad to help.\n\nThank you for being part of Totalio. We'd love to have you with us for the journey ahead.",
  },
  {
    label: "Get started today",
    audience: "sleeping",
    subject: "Your Totalio account is ready. Let's get you started",
    message:
      "Thank you for signing up for Totalio. We noticed you haven't added anything yet, so we wanted to share how easy it is to begin.\n\nGetting started takes less than two minutes:\n\n1. Create your first category, such as Groceries, Rent or Travel\n2. Add an expense: just a name, an amount and a date\n3. Open the dashboard to see where your money goes, by day, month or category\n\nThat's all it takes. Every entry you add makes your reports and charts clearer, and a few minutes a week is enough to stay on top of your spending.\n\nWould you like to look around first? Try the demo, a separate sample account with realistic data, so you can see Totalio in action before adding anything of your own. Open Settings and choose \"Try the demo\":\n\nhttps://www.totalio.in/settings?highlight=demo#demo\n\nIf anything is unclear or you need a hand, simply reply to this email. We read every message and are happy to help.\n\nWe're glad to have you with us, and we look forward to helping you take control of your money, starting today.",
  },
  {
    label: "Expense reminder",
    subject: "Quick reminder: note down today's expenses",
    message:
      "Just a friendly reminder: don't forget to note down your expenses in Totalio.\n\nSmall payments are the easiest to forget: a cup of tea, an auto ride, a quick snack or an online order. Missing a few each day adds up to a big gap by the end of the month.\n\nIt only takes a minute:\n\n• Snap a photo of a bill and Totalio fills in the amount, date and shop for you\n• Upload your bank statement to add many expenses at once (General and Business plans)\n• Or simply type the name and amount\n\nTip: pick a fixed time each day, like after dinner, to add the day's expenses. A one-minute habit keeps your balances right and your reports accurate.\n\nYour dashboard will then show exactly where your money is going, by day, month and category.\n\nHappy tracking!",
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AdminEmailsView() {
  const [audience, setAudienceRaw] = useState<Audience>("active");
  /** Addresses taken out of the chosen group (reset when the group changes). */
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  /** People added by hand, typed or picked from the search (kept when the group changes). */
  const [added, setAdded] = useState<{ email: string; name: string }[]>([]);
  const [addInput, setAddInput] = useState("");
  const [listQuery, setListQuery] = useState("");
  const setAudience = (a: Audience) => {
    setAudienceRaw(a);
    setRemoved(new Set());
  };
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [preview, setPreview] = useState(false);
  /** "subscription": the Welcome aboard layout with each person's own payment details */
  const [kind, setKind] = useState<Kind>("announcement");

  const data = useQuery({
    queryKey: ["admin", "broadcast", audience],
    queryFn: () => api<AudienceData>(`/api/admin/broadcast?audience=${audience}`),
  });
  const send = useMutation({
    mutationFn: (test: boolean) =>
      api<{ sent: number; failed: string[]; test: boolean; dev: boolean }>("/api/admin/broadcast", {
        method: "POST",
        json: { audience, subject, message, test, exclude: [...removed], extra: added.map((a) => a.email), kind },
      }),
  });

  // The final list: the group, minus removed addresses, plus the ones added by hand.
  const groupList = data.data?.recipients;
  const finalList = useMemo(() => {
    const base = (groupList ?? []).filter((r) => !removed.has(r.email.toLowerCase())).map((r) => ({ ...r, manual: false }));
    const have = new Set(base.map((r) => r.email.toLowerCase()));
    return [...base, ...added.filter((a) => !have.has(a.email) && !removed.has(a.email)).map((a) => ({ ...a, manual: true }))];
  }, [groupList, removed, added]);
  const removedList = (groupList ?? []).filter((r) => removed.has(r.email.toLowerCase()));
  const addedCount = finalList.filter((r) => r.manual).length;
  const edited = removedList.length > 0 || addedCount > 0;
  const count = finalList.length;
  const emails = finalList.map((r) => r.email);
  const needle = listQuery.trim().toLowerCase();
  const shown = needle ? finalList.filter((r) => r.email.toLowerCase().includes(needle) || r.name.toLowerCase().includes(needle)) : finalList;

  const removeEmail = (email: string, manual: boolean) => {
    const e = email.toLowerCase();
    if (manual) setAdded((a) => a.filter((x) => x.email !== e));
    else setRemoved((r) => new Set(r).add(e));
  };
  const restore = (email?: string) =>
    setRemoved((r) => {
      if (!email) return new Set();
      const n = new Set(r);
      n.delete(email.toLowerCase());
      return n;
    });
  const addEmails = () => {
    const parts = addInput
      .split(/[\s,;]+/)
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return;
    const bad = parts.filter((p) => !EMAIL_RE.test(p));
    const good = parts.filter((p) => EMAIL_RE.test(p));
    if (good.length) {
      addPeople(good.map((email) => ({ email, name: "" })));
      toast.success(`${pluralize(good.length, "address", "addresses")} added to the list`);
    }
    if (bad.length) toast.error(`Not a valid email: ${bad.slice(0, 3).join(", ")}${bad.length > 3 ? "…" : ""}`);
    setAddInput(bad.join(", "));
  };
  /** Adds people to the list. Someone removed from the group simply comes back. */
  const addPeople = (people: { email: string; name: string }[]) => {
    const inGroup = new Set((groupList ?? []).map((r) => r.email.toLowerCase()));
    setRemoved((r) => {
      const n = new Set(r);
      people.forEach((p) => n.delete(p.email));
      return n;
    });
    setAdded((a) => {
      const have = new Set(a.map((x) => x.email));
      const fresh = people.filter((p) => !inGroup.has(p.email) && !have.has(p.email));
      return fresh.length ? [...a, ...fresh] : a;
    });
  };
  const onList = new Set(finalList.map((r) => r.email.toLowerCase()));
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
    const rows = [["name", "email"], ...finalList.map((r) => [r.name, r.email])];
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
        setKind("announcement");
        setRemoved(new Set());
        setAdded([]);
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

            <UserPicker
              onList={onList}
              autoFocus={audience === "chosen"}
              onPick={(u) => {
                addPeople([{ email: u.email, name: u.name }]);
                toast.success(`${u.name || u.email} added to the list`);
              }}
              onRemove={(email) => removeEmail(email, added.some((a) => a.email === email))}
            />

            <div className="rounded-xl bg-muted/50 p-4">
              {data.isLoading ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                <p className="text-3xl font-semibold tracking-tight">{count.toLocaleString()}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {count === 1 ? "person" : "people"} will get the email
                {edited && audience !== "chosen" && (
                  <>
                    {" "}
                    · {(groupList?.length ?? 0).toLocaleString()} in the group
                    {removedList.length > 0 && `, ${removedList.length} removed`}
                    {addedCount > 0 && `, ${addedCount} added`}
                  </>
                )}
              </p>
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

            <details className="rounded-lg border text-xs" open={edited || undefined}>
              <summary className="cursor-pointer px-3 py-2 font-medium">
                Show and edit addresses <span className="text-muted-foreground">({count.toLocaleString()})</span>
              </summary>
              <div className="space-y-2 border-t p-3">
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addEmails();
                  }}
                >
                  <Input
                    value={addInput}
                    onChange={(e) => setAddInput(e.target.value)}
                    placeholder="Add email(s), separated by commas"
                    aria-label="Add email addresses"
                    className="h-9 text-xs"
                  />
                  <Button type="submit" size="sm" variant="outline" className="h-9 shrink-0" disabled={!addInput.trim()}>
                    <Plus /> Add
                  </Button>
                </form>
                {finalList.length > 8 && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input value={listQuery} onChange={(e) => setListQuery(e.target.value)} placeholder="Search the list" aria-label="Search the list" className="h-8 pl-8 text-xs" />
                  </div>
                )}
                {finalList.length ? (
                  <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
                    {shown.map((r) => (
                      <li key={r.email} className="flex items-center gap-2 py-1.5 pl-2.5 pr-1">
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-medium">{r.name || r.email}</span>
                            {r.manual && <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary">Added</span>}
                          </span>
                          {r.name && <span className="block truncate text-muted-foreground">{r.email}</span>}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeEmail(r.email, r.manual)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Remove ${r.email}`}
                          title="Remove from this email"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                    {!shown.length && <li className="px-2.5 py-3 text-center text-muted-foreground">No match</li>}
                  </ul>
                ) : (
                  <p className="rounded-md border border-dashed px-3 py-4 text-center text-muted-foreground">
                    {data.isLoading ? "Loading…" : "Nobody on the list yet. Search for people above, or type an email."}
                  </p>
                )}
                {removedList.length > 0 && (
                  <div className="rounded-md bg-muted/50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium">Removed ({removedList.length})</p>
                      <button type="button" onClick={() => restore()} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                        <RotateCcw className="h-3 w-3" /> Restore all
                      </button>
                    </div>
                    <ul className="mt-1.5 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                      {removedList.map((r) => (
                        <li key={r.email}>
                          <button
                            type="button"
                            onClick={() => restore(r.email)}
                            className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-muted-foreground hover:text-foreground"
                            title="Put back on the list"
                          >
                            <span className="line-through">{r.email}</span> <RotateCcw className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          </CardContent>
        </Card>

        {/* Compose */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" /> Message
            </CardTitle>
            <CardDescription>
              Each person gets their own email. &ldquo;Hi &lt;first name&gt;,&rdquo; and &ldquo;— {SITE.name}&rdquo; are added for you, so write only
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
                    setKind(t.kind ?? "announcement");
                    if (t.audience) setAudience(t.audience);
                  }}
                  className="rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
                >
                  {t.label}
                </button>
              ))}
            </div>
            {kind === "subscription" && (
              <div className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p className="min-w-0 flex-1 leading-relaxed">
                  <span className="font-semibold">Subscription welcome email.</span> Each person gets the &quot;Welcome aboard&quot; design with their own plan, amount paid,
                  subscription date, valid-until date and transaction ID. In the message you can use{" "}
                  <code className="rounded bg-muted px-1">{"{{customer_name}}"}</code>, <code className="rounded bg-muted px-1">{"{{plan_name}}"}</code>,{" "}
                  <code className="rounded bg-muted px-1">{"{{amount}}"}</code>, <code className="rounded bg-muted px-1">{"{{expiry_date}}"}</code>,{" "}
                  <code className="rounded bg-muted px-1">{"{{transaction_id}}"}</code>; <code className="rounded bg-muted px-1">{"{{subscription_details}}"}</code> and{" "}
                  <code className="rounded bg-muted px-1">{"{{get_started_button}}"}</code> place the details card and the button.
                </p>
                <button type="button" onClick={() => setKind("announcement")} className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Use the plain announcement layout">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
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

            {preview && ready && kind === "subscription" && (
              <div className="overflow-hidden rounded-xl border">
                <p className="border-b bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
                  Subject: <span className="font-medium text-foreground">{subject}</span> · sample details shown; each person gets their own
                </p>
                <iframe
                  title="Email preview"
                  className="block h-[720px] w-full bg-white"
                  sandbox=""
                  srcDoc={subscriptionEmail({ name: data.data?.recipients[0]?.name ?? "Customer", subject, message, details: SAMPLE_DETAILS }).html}
                />
              </div>
            )}
            {preview && ready && kind === "announcement" && (
              <div className="rounded-xl border bg-muted/30 p-4 text-sm">
                <p className="text-xs text-muted-foreground">
                  From {SITE.name} &lt;{SITE.email}&gt; · Subject: <span className="font-medium text-foreground">{subject}</span>
                </p>
                <div className="mt-3 space-y-3 whitespace-pre-wrap leading-relaxed">
                  <p>Hi {firstName(data.data?.recipients[0]?.name ?? "")},</p>
                  {body.split(/\n{2,}/).map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                  <p>— {SITE.name}</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
              <Button variant="ghost" onClick={() => setPreview((p) => !p)} disabled={!ready}>
                <Eye /> {preview ? "Hide preview" : "Preview"}
              </Button>
              <Button variant="outline" onClick={() => run(true)} disabled={!ready || send.isPending} loading={send.isPending && send.variables === true}>
                Send test to {SITE.email}
              </Button>
              <Button onClick={() => setConfirm(true)} disabled={!ready || !count || send.isPending}>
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
        description={`"${subject}" will be emailed from ${SITE.email} to ${audience === "chosen" ? `the ${pluralize(count, "person", "people")} you chose` : edited ?`your edited list of ${pluralize(count, "person", "people")} (based on "${hint?.label ?? audience}")` : `everyone in "${hint?.label ?? audience}"`}. This can't be undone.`}
        destructive={false}
        confirmLabel="Send now"
        loading={send.isPending}
        onConfirm={() => run(false)}
      />
    </>
  );
}

interface FoundUser {
  name: string;
  email: string;
  blocked: "suspended" | "unverified" | null;
}

/**
 * Search any user by name or email and add them to the list, whatever group is chosen.
 * One small request per search (after a short pause in typing, 2+ letters).
 */
function UserPicker({
  onList,
  onPick,
  onRemove,
  autoFocus,
}: {
  onList: Set<string>;
  onPick: (u: FoundUser) => void;
  onRemove: (email: string) => void;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const term = useDebounced(q.trim(), 300);
  const search = useQuery({
    queryKey: ["admin", "broadcast-search", term.toLowerCase()],
    queryFn: () => api<{ users: FoundUser[] }>(`/api/admin/broadcast/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
  });
  const open = q.trim().length >= 2;
  const users = search.data?.users ?? [];
  const waiting = term !== q.trim() || search.isFetching;

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQ("")}
          placeholder="Search users by name or email to add them"
          aria-label="Search users to add"
          autoFocus={autoFocus}
          className="pl-9 pr-9"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {open && (
        <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border text-xs">
          {users.map((u) => {
            const picked = onList.has(u.email);
            return (
              <li key={u.email} className="flex items-center gap-2 py-1.5 pl-2.5 pr-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{u.name || u.email}</span>
                  {u.name && <span className="block truncate text-muted-foreground">{u.email}</span>}
                </span>
                {u.blocked ? (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground" title="These accounts never get announcements">
                    {u.blocked === "suspended" ? "Suspended" : "Email not confirmed"}
                  </span>
                ) : picked ? (
                  <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-success hover:text-destructive" onClick={() => onRemove(u.email)} title="Take off the list">
                    <Check /> On the list
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" className="h-7 shrink-0 px-2" onClick={() => onPick(u)}>
                    <Plus /> Add
                  </Button>
                )}
              </li>
            );
          })}
          {!users.length && (
            <li className="px-2.5 py-3 text-center text-muted-foreground">
              {waiting ? "Searching…" : search.isError ? "Couldn't search. Try again." : "No users match"}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
