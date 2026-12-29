"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Building2, ChevronLeft, ChevronRight, Crown, Download, Eye, FileText, ImagePlus, Info, Loader2, Lock, Pencil, PenLine, Plus, ReceiptText, Save, Trash2, X } from "lucide-react";
import { InvoicePreviewDialog } from "./invoice-preview";
import { PageHeader } from "@/components/shared/common";
import { DateField } from "@/components/shared/date-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Hint } from "@/components/ui/overlays";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoneyInput } from "@/components/expenses/expense-form-dialog";
import { useUser } from "@/components/auth/user-context";
import { useBusinessProfile, useCreateInvoice, useDeleteInvoice, useInvoices, useSaveBusinessProfile, useUpdateInvoice } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { useIsBusiness } from "@/hooks/use-terms";
import { errorMessage } from "@/lib/api-client";
import { todayKey } from "@/lib/dates";
import { formatMoneyFixed } from "@/lib/money";
import { downloadBlob } from "@/lib/party-invoice-pdf";
import {
  GST_RATES,
  GST_STATES,
  GSTIN_RE,
  invoicePage,
  invoiceTotals,
  kindOf,
  MAX_EXTRA_FIELDS,
  stateLabel,
  stateOfGstin,
  taxInvoiceInputSchema,
  type DocKind,
  type ExtraField,
  type InvoicePage,
  type TaxInvoice,
} from "@/lib/tax-invoice";
import type { BusinessProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

/*
 * Tax invoices and bills (Totalio Business): your business details once, then one form per invoice or bill,
 * and the list of those made. Both pages share this file: a bill is the plain version (item, quantity, price,
 * total, less any advance).
 */

const WORDS: Record<DocKind, { one: string; many: string; title: string; lockedText: string }> = {
  invoice: { one: "invoice", many: "Invoices", title: "Tax invoices", lockedText: "Make GST tax invoices with your logo and GSTIN, keep a list of them, and download each one as a PDF." },
  bill: { one: "bill", many: "Bills", title: "Bills", lockedText: "Make simple bills with your logo: items, quantity and price, less any advance paid. Keep a list of them and download each one as a PDF." },
};

export function InvoicesView() {
  const business = useIsBusiness();
  return (
    <>
      <PageHeader title="Tax invoices" description="Make GST invoices and download them as PDF" />
      {business ? <InvoicesSection kind="invoice" /> : <InvoicesLocked kind="invoice" />}
    </>
  );
}

export function BillsView() {
  const business = useIsBusiness();
  return (
    <>
      <PageHeader title="Bills" description="Make bills for your customers, see them, and download them as PDF" />
      {business ? <InvoicesSection kind="bill" /> : <InvoicesLocked kind="bill" />}
    </>
  );
}

function InvoicesLocked({ kind }: { kind: DocKind }) {
  const user = useUser();
  return (
    <Card className="flex min-h-[18rem] flex-col items-center justify-center gap-2 px-6 text-center">
      <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
        <ReceiptText className="h-6 w-6" aria-hidden />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted text-muted-foreground">
          <Lock className="h-2.5 w-2.5" aria-hidden />
        </span>
      </span>
      <CardTitle className="text-base">{WORDS[kind].title}</CardTitle>
      <CardDescription className="max-w-md">{WORDS[kind].lockedText}</CardDescription>
      {user.isDemo ? (
        <p className="text-xs font-medium text-muted-foreground">Available on Totalio Business.</p>
      ) : (
        <Button asChild variant="outline" className="mt-1 border-violet-300 text-violet-700 hover:bg-violet-50 dark:border-violet-400/40 dark:text-violet-300 dark:hover:bg-violet-500/10">
          <Link href="/pricing">
            <Crown /> Upgrade to Business
          </Link>
        </Button>
      )}
    </Card>
  );
}

/** Invoices per page in the list */
const PAGE_SIZE = 10;

/** Makes the PDF for an invoice and saves it. */
function useDownload() {
  const { data: profile } = useBusinessProfile();
  const { date, currency } = useFormat();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (inv: TaxInvoice, p: BusinessProfile | null | undefined = profile) => {
    setBusy(inv.id);
    try {
      const { taxInvoicePdf } = await import("@/lib/tax-invoice-pdf");
      const page = invoicePage(inv, p);
      downloadBlob(await taxInvoicePdf(page, (n) => formatMoneyFixed(n, currency.code), date), `${page.fileName}.pdf`);
    } catch (e) {
      toast.error(`Couldn't make the PDF. ${errorMessage(e)}`);
    } finally {
      setBusy(null);
    }
  };
  return { run, busy };
}

function InvoicesSection({ kind }: { kind: DocKind }) {
  const { data: profile, isLoading: loadingProfile } = useBusinessProfile();
  const { data: all, isLoading, error } = useInvoices();
  const words = WORDS[kind];
  // Invoices and bills are saved in one list; each page shows its own.
  const invoices = useMemo(() => all?.filter((i) => kindOf(i) === kind), [all, kind]);
  const { money, date } = useFormat();
  const del = useDeleteInvoice();
  const download = useDownload();
  const [editingProfile, setEditingProfile] = useState(false);
  const [creating, setCreating] = useState(false);
  /** The saved invoice/bill being fixed (the form opens filled in). */
  const [editing, setEditing] = useState<TaxInvoice | null>(null);
  const [deleting, setDeleting] = useState<TaxInvoice | null>(null);
  const [previewing, setPreviewing] = useState<TaxInvoice | null>(null);
  const [pageNo, setPageNo] = useState(0);
  const ready = !!profile?.name && !!profile.address && !!profile.phone;
  const pages = Math.max(1, Math.ceil((invoices?.length ?? 0) / PAGE_SIZE));
  // After a delete the last page can empty out: stay on the last one there is.
  const current = Math.min(pageNo, pages - 1);
  const shown = (invoices ?? []).slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const previewPage = useMemo(() => (previewing ? invoicePage(previewing, profile) : null), [previewing, profile]);

  const startNew = () => {
    if (!ready) {
      toast.info(`Add your business details first. They go at the top of every ${words.one}.`);
      setEditingProfile(true);
      return;
    }
    setCreating(true);
  };

  return (
    <div className="space-y-4">
      {/* Business details */}
      {loadingProfile ? (
        <Skeleton className="h-[4.5rem] rounded-2xl" />
      ) : ready ? (
        <Card className="flex items-center gap-3 rounded-2xl p-3">
          <LogoThumb logo={profile!.logo} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">{profile!.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {[profile!.gstin ? `GSTIN ${profile!.gstin}` : "No GSTIN added", stateLabel(profile!.state || stateOfGstin(profile!.gstin))].filter(Boolean).join(" · ")}
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => setEditingProfile(true)} aria-label="Edit business details" title="Edit business details">
            <Pencil />
          </Button>
        </Card>
      ) : (
        <button
          type="button"
          onClick={() => setEditingProfile(true)}
          className="flex w-full items-center gap-3 rounded-2xl border border-dashed bg-card px-3 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold leading-tight">Add your business details</span>
            <span className="block text-xs text-muted-foreground">Logo, name, address, GSTIN, state, signature and any fields you add, for every invoice and bill</span>
          </span>
          <Plus className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        </button>
      )}

      {loadingProfile ? (
        <Skeleton className="h-11 w-full rounded-lg sm:w-40" />
      ) : (
        <Button size="lg" className="w-full sm:w-auto" onClick={startNew}>
          <Plus /> New {words.one}
        </Button>
      )}

      {/* History */}
      <section aria-labelledby="invoice-history" className="space-y-2">
        <h2 id="invoice-history" className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
          {words.many}
          <Hint label={`Always keep a backup: download each ${words.one} and save it on your device or drive. Copies you keep stay safe even if this list changes.`}>
            <button type="button" className="rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`About keeping a backup of your ${words.many.toLowerCase()}`}>
              <Info className="h-3.5 w-3.5" aria-hidden />
            </button>
          </Hint>
        </h2>
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[4.25rem] rounded-2xl" />
            ))}
          </div>
        ) : error ? (
          <Card className="p-4 text-sm text-destructive">{errorMessage(error)}</Card>
        ) : !invoices?.length ? (
          <Card className="flex flex-col items-center gap-2 rounded-2xl px-6 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <FileText className="h-6 w-6" aria-hidden />
            </span>
            <p className="font-semibold">No {words.many.toLowerCase()} yet</p>
            <p className="max-w-xs text-sm text-muted-foreground">{words.many} you make show here. See any of them, or download it again as a PDF.</p>
          </Card>
        ) : (
          <>
          <ul className="space-y-2">
            {shown.map((inv) => {
              const totals = invoiceTotals(kind === "bill" ? { ...inv, items: inv.items.map((it) => ({ ...it, gst: 0 })) } : inv, profile?.state || stateOfGstin(profile?.gstin));
              // A bill shows what's left to pay (its grand total, after any advance).
              const total = kind === "bill" ? totals.balance : totals.total;
              const downloading = download.busy === inv.id;
              return (
                <li key={inv.id} className="flex items-center gap-3 rounded-2xl border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-primary/[0.03] max-sm:gap-2">
                  {/* Tapping the row opens it for editing; the icons on the right keep their own actions. */}
                  <button
                    type="button"
                    onClick={() => setEditing(inv)}
                    aria-label={`Edit ${inv.number}`}
                    title={`Edit ${inv.number}`}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:gap-2"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary max-sm:hidden">
                      <ReceiptText className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold leading-tight">{inv.customer.name || (kind === "bill" ? "Bill" : "Customer")}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {inv.number} · {date(inv.date)}
                      </span>
                    </span>
                    <span className="tabular shrink-0 text-sm font-semibold">{money(total)}</span>
                  </button>
                  <div className="flex shrink-0 items-center">
                    <Button variant="ghost" size="icon-sm" onClick={() => setPreviewing(inv)} aria-label={`Preview ${inv.number}`} title="Preview">
                      <Eye />
                    </Button>
                    {/* While the PDF is made, the spinner takes the icon's place. */}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => void download.run(inv)}
                      disabled={downloading}
                      aria-busy={downloading}
                      aria-label={downloading ? `Making ${inv.number} PDF` : `Download ${inv.number} as PDF`}
                      title="Download PDF"
                    >
                      {downloading ? <Loader2 className="animate-spin" /> : <Download />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => setDeleting(inv)}
                      aria-label={`Delete ${inv.number}`}
                      title="Delete"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <nav aria-label={`${words.many} pages`} className="flex items-center justify-between gap-2 pt-1">
              <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPageNo(current - 1)}>
                <ChevronLeft /> Newer
              </Button>
              <span className="tabular text-xs text-muted-foreground">
                {current * PAGE_SIZE + 1}–{Math.min(invoices.length, (current + 1) * PAGE_SIZE)} of {invoices.length}
              </span>
              <Button variant="outline" size="sm" disabled={current >= pages - 1} onClick={() => setPageNo(current + 1)}>
                Older <ChevronRight />
              </Button>
            </nav>
          )}
          <p className="flex items-start gap-1.5 px-1 pt-1 text-[11px] leading-snug text-muted-foreground">
            <Info className="mt-px h-3 w-3 shrink-0" aria-hidden />
            Always keep a backup: download each {words.one} and save it on your device or drive for future reference.
          </p>
          </>
        )}
      </section>

      <BusinessDetailsDialog open={editingProfile} profile={profile ?? null} onClose={() => setEditingProfile(false)} />
      {kind === "bill" ? (
        <BillFormDialog
          open={creating || !!editing}
          editing={editing}
          profile={profile ?? null}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => setPageNo(0)}
          onDownload={(inv, p) => void download.run(inv, p)}
          downloadingId={download.busy}
        />
      ) : (
        <InvoiceFormDialog
          open={creating || !!editing}
          editing={editing}
          profile={profile ?? null}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => setPageNo(0)}
          onDownload={(inv, p) => void download.run(inv, p)}
          downloadingId={download.busy}
        />
      )}
      <InvoicePreviewDialog page={previewPage} onClose={() => setPreviewing(null)} download />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.number ?? words.one}?`}
        description="It goes from your list for good. A PDF you already downloaded or sent stays as it is."
        loading={del.isPending}
        onConfirm={async () => {
          if (!deleting) return;
          await del.mutateAsync(deleting.id);
          toast.success(`${deleting.number} deleted`);
          setDeleting(null);
        }}
      />
    </div>
  );
}

function LogoThumb({ logo, className }: { logo?: string | null; className?: string }) {
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- a data: URL
    <img src={logo} alt="" className={cn("h-11 w-11 shrink-0 rounded-xl border bg-white object-contain p-1", className)} />
  ) : (
    <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary", className)}>
      <Building2 className="h-5 w-5" aria-hidden />
    </span>
  );
}

/* Business details ----------------------------------------------------------------------- */

/** Shrinks a picked image to at most 400 px wide (PNG keeps transparency), as a data: URL. */
function readLogo(file: File): Promise<string> {
  return readImage(file, { maxW: 400, maxH: 240, what: "logo" });
}

/**
 * A photo or scan of a signature: shrunk, with the paper turned transparent and the ink darkened,
 * so it sits cleanly in the invoice's signature box. Always a PNG.
 */
function readSignature(file: File): Promise<string> {
  return readImage(file, { maxW: 480, maxH: 180, what: "signature", clean: true });
}

function readImage(file: File, o: { maxW: number; maxH: number; what: string; clean?: boolean }): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg)$/.test(file.type)) return reject(new Error("Use a PNG or JPEG image."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, o.maxW / img.width, o.maxH / img.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * k));
      canvas.height = Math.max(1, Math.round(img.height * k));
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      if (o.clean) {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const px = data.data;
        for (let i = 0; i < px.length; i += 4) {
          const light = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          // Paper (light) fades out; ink (dark) stays, a little darker.
          const a = light >= 200 ? 0 : light <= 120 ? 255 : Math.round(((200 - light) / 80) * 255);
          px[i + 3] = Math.min(px[i + 3], a);
          px[i] = Math.round(px[i] * 0.6);
          px[i + 1] = Math.round(px[i + 1] * 0.6);
          px[i + 2] = Math.round(px[i + 2] * 0.6);
        }
        ctx.putImageData(data, 0, 0);
      }
      const out = o.clean || file.type === "image/png" ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.85);
      if (out.length > 380_000) return reject(new Error(`That ${o.what} is too large. Try a smaller image.`));
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that image."));
    };
    img.src = url;
  });
}

function StateSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? "" : v)}>
      <SelectTrigger id={id} className="h-11">
        <SelectValue placeholder="Pick a state" />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        <SelectItem value="none">No state</SelectItem>
        {GST_STATES.map((s) => (
          <SelectItem key={s.code} value={s.code}>
            {s.code}-{s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function BusinessDetailsDialog({ open, profile, onClose }: { open: boolean; profile: BusinessProfile | null; onClose: () => void }) {
  const save = useSaveBusinessProfile();
  const [logo, setLogo] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [gstin, setGstin] = useState("");
  const [state, setState] = useState("");
  const [signature, setSignature] = useState("");
  const [fields, setFields] = useState<FieldDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const signFile = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setLogo(profile?.logo ?? "");
    setSignature(profile?.signature ?? "");
    setName(profile?.name ?? "");
    setAddress(profile?.address ?? "");
    setPhone(profile?.phone ?? "");
    setEmail(profile?.email ?? "");
    setGstin(profile?.gstin ?? "");
    setState(profile?.state ?? "");
    setFields(toDrafts(profile?.fields));
    setError(null);
  }, [open, profile]);

  const fail = (msg: string) => {
    setError(msg);
    toast.error(msg);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return fail("Enter your business name.");
    if (!address.trim()) return fail("Enter your address.");
    if (!phone.trim()) return fail("Enter a phone number.");
    const g = gstin.trim().toUpperCase();
    if (g && !GSTIN_RE.test(g)) return fail("That GSTIN doesn't look right (15 characters, e.g. 32ABCDE1234F1Z5).");
    const extra = readFields(fields);
    if (extra.error) return fail(extra.error);
    try {
      await save.mutateAsync({ name, biller: profile?.biller ?? null, address, phone, email, gstin: g, state: state || stateOfGstin(g) || "", logo, signature, fields: extra.fields });
      toast.success("Business details saved");
      onClose();
    } catch (err) {
      fail(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md" popup>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>Business details</DialogTitle>
            <DialogDescription>Printed at the top of every invoice and bill.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <div className="flex items-center gap-3">
              <LogoThumb logo={logo} className="h-16 w-16" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()}>
                  <ImagePlus /> {logo ? "Change logo" : "Add logo"}
                </Button>
                {logo && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setLogo("")}>
                    <X /> Remove
                  </Button>
                )}
              </div>
              <input
                ref={file}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    setLogo(await readLogo(f));
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              />
            </div>
            <Field label="Business name" htmlFor="biz-name" required>
              <Input id="biz-name" className="h-11" placeholder="e.g. Kumar Traders Pvt Ltd" maxLength={80} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Address" htmlFor="biz-address" required>
              <Textarea id="biz-address" rows={2} placeholder="e.g. 2nd Floor, MG Road, Kochi 682016" maxLength={200} autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone" htmlFor="biz-phone" required>
                <Input id="biz-phone" className="h-11" type="tel" inputMode="tel" placeholder="98470 12345" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              <Field label="Email" htmlFor="biz-email">
                <Input id="biz-email" className="h-11" type="email" inputMode="email" placeholder="Optional" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field label="GSTIN" htmlFor="biz-gstin" hint="Leave empty if you're not GST registered: the PDF then says “Invoice”.">
                <Input
                  id="biz-gstin"
                  className="h-11 uppercase"
                  placeholder="32ABCDE1234F1Z5"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase();
                    setGstin(v);
                    const s = stateOfGstin(v);
                    if (s) setState(s);
                  }}
                />
              </Field>
              <Field label="State" htmlFor="biz-state">
                <StateSelect id="biz-state" value={state} onChange={setState} />
              </Field>
            </div>
            <Field label="More details" hint="Anything else to print with your details, e.g. PAN, website, bank account or UPI ID.">
              <ExtraFieldsEditor idPrefix="biz-field" fields={fields} onChange={setFields} />
            </Field>
            <Field label="Signature" hint="Sign on white paper and take a photo. It's printed above “Authorized Signatory”. Without one, the invoice shows a “Digitally Signed” stamp there.">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex h-16 w-40 shrink-0 items-center justify-center rounded-xl border bg-white p-1.5">
                  {signature ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a data: URL
                    <img src={signature} alt="Your signature" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <PenLine className="h-5 w-5 text-neutral-400" aria-hidden />
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => signFile.current?.click()}>
                    <PenLine /> {signature ? "Change signature" : "Add signature"}
                  </Button>
                  {signature && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setSignature("")}>
                      <X /> Remove
                    </Button>
                  )}
                </div>
                <input
                  ref={signFile}
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    try {
                      setSignature(await readSignature(f));
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                />
              </div>
            </Field>
            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* New invoice -------------------------------------------------------------------------------- */

type ItemDraft = { key: number; name: string; hsn: string; qty: string; unit: string; price: string; gst: string };
let itemKey = 0;
const newItem = (): ItemDraft => ({ key: ++itemKey, name: "", hsn: "", qty: "1", unit: "", price: "", gst: "0" });
const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

/**
 * Save first, then Download: after a save the button turns into Download, and any
 * change after that asks to Save again. Later saves update the same invoice or bill.
 * Also knows whether there are unsaved changes, so closing can ask first.
 */
function useSaveThenDownload(open: boolean, editing: TaxInvoice | null | undefined, input: unknown) {
  const [saved, setSaved] = useState<TaxInvoice | null>(null);
  /** The form as it was when opened, or when last saved. */
  const [base, setBase] = useState<string | null>(null);
  const [needBase, setNeedBase] = useState(false);
  useEffect(() => {
    if (!open) return;
    setSaved(null);
    // The form fills itself in this same pass; take the baseline on the next render.
    setNeedBase(true);
  }, [open, editing]);
  const sig = JSON.stringify(input);
  if (needBase) {
    setNeedBase(false);
    setBase(sig);
  }
  return {
    sig,
    /** The record later saves go to: the one saved here, else the one being edited. */
    target: saved ?? editing ?? null,
    /** Saved and unchanged since: show Download. */
    clean: saved && base === sig ? saved : null,
    /** Changes that closing would lose. */
    dirty: !needBase && base !== null && base !== sig,
    wasSaved: !!saved,
    markSaved: (inv: TaxInvoice, at: string) => {
      setSaved(inv);
      setBase(at);
    },
  };
}

/** Closing with unsaved changes asks first, whichever way it's closed (X, Esc, outside, Cancel). */
function useGuardedClose(dirty: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false);
  return {
    request: () => (dirty ? setAsking(true) : onClose()),
    confirm: (
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Discard your changes?"
        description="You have changes that aren't saved. If you close now, they'll be lost."
        confirmLabel="Discard"
        onConfirm={() => {
          setAsking(false);
          onClose();
        }}
      />
    ),
  };
}

function InvoiceFormDialog({
  open,
  editing,
  profile,
  onClose,
  onSaved,
  onDownload,
  downloadingId,
}: {
  open: boolean;
  /** A saved one to fix; its number stays. */
  editing?: TaxInvoice | null;
  profile: BusinessProfile | null;
  onClose: () => void;
  /** After the first save of a new one. */
  onSaved: (inv: TaxInvoice) => void;
  onDownload: (inv: TaxInvoice, profile: BusinessProfile | null) => void;
  downloadingId: string | null;
}) {
  const create = useCreateInvoice();
  const update = useUpdateInvoice();
  const saving = create.isPending || update.isPending;
  const { money, currency } = useFormat();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [gstin, setGstin] = useState("");
  const [state, setState] = useState("");
  const [fields, setFields] = useState<FieldDraft[]>([]);
  const [date, setDate] = useState(todayKey());
  const [items, setItems] = useState<ItemDraft[]>([newItem()]);
  const [received, setReceived] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const e = editing;
    setFields(toDrafts(e?.customer.fields));
    setName(e?.customer.name ?? "");
    setPhone(e?.customer.phone ?? "");
    setAddress(e?.customer.address ?? "");
    setGstin(e?.customer.gstin ?? "");
    setState(e?.customer.state ?? "");
    setDate(e?.date ?? todayKey());
    setItems(e?.items.length ? e.items.map((i) => ({ key: ++itemKey, name: i.name, hsn: i.hsn ?? "", qty: String(i.qty), unit: i.unit ?? "", price: String(i.price), gst: String(i.gst ?? 0) })) : [newItem()]);
    setReceived(e?.received ? String(e.received) : "");
    setNotes(e?.notes ?? "");
    setError(null);
  }, [open, editing]);

  const setItem = (key: number, patch: Partial<ItemDraft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const extra = readFields(fields);
  const input = {
    date,
    kind: "invoice" as const,
    customer: { name, phone, address, gstin, state, fields: extra.fields },
    items: items.map((i) => ({ name: i.name, hsn: i.hsn, qty: num(i.qty), unit: i.unit, price: num(i.price), gst: Number(i.gst) || 0 })),
    received: received.trim() ? Number(received) : 0,
    notes,
  };
  const saveState = useSaveThenDownload(open, editing, input);
  const target = saveState.target;
  const closer = useGuardedClose(saveState.dirty, onClose);
  const totals = useMemo(
    () =>
      invoiceTotals(
        {
          customer: { gstin, state },
          items: input.items.map((i) => ({ ...i, qty: Number.isFinite(i.qty) ? i.qty : 0, price: Number.isFinite(i.price) ? i.price : 0 })),
          received: Number.isFinite(input.received) ? input.received : 0,
        },
        profile?.state || stateOfGstin(profile?.gstin),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, received, gstin, state, profile],
  );

  /** The checked form, or null after showing what's wrong. */
  const check = () => {
    if (extra.error) {
      setError(extra.error);
      toast.error(extra.error);
      return null;
    }
    const v = taxInvoiceInputSchema.safeParse(input);
    if (v.success) {
      setError(null);
      return v.data;
    }
    const issue = v.error.issues[0];
    const where = issue.path[0] === "items" && typeof issue.path[1] === "number" ? `Item ${issue.path[1] + 1}: ` : "";
    const msg = where + (issue.path.includes("qty") && issue.code === "invalid_type" ? "Enter the quantity" : issue.path.includes("price") && issue.code === "invalid_type" ? "Enter the price" : issue.message);
    setError(msg);
    toast.error(msg);
    return null;
  };

  const [preview, setPreview] = useState<InvoicePage | null>(null);
  const showPreview = () => {
    const data = check();
    if (!data) return;
    // The real number is given on save.
    setPreview(invoicePage({ ...data, id: "preview", number: target?.number ?? "Draft", createdAt: "", updatedAt: "" }, profile, "invoice"));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveState.clean) return;
    const data = check();
    if (!data) return;
    const at = saveState.sig;
    try {
      const inv = target ? await update.mutateAsync({ id: target.id, input: data }) : await create.mutateAsync(data);
      toast.success(`${inv.number} saved. You can download it now.`);
      saveState.markSaved(inv, at);
      if (!target) onSaved(inv);
    } catch (err) {
      setError(errorMessage(err));
      toast.error(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && closer.request()}>
      {/* Nothing focused on open: no field looks selected and no keyboard pops up. */}
      <DialogContent size="lg" popup onOpenAutoFocus={(e) => e.preventDefault()}>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{target ? `Edit invoice ${target.number}` : "New invoice"}</DialogTitle>
            <DialogDescription>{target ? "Fix anything and save. The invoice number stays the same." : "The invoice number is given when you save."}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5 pb-5">
            {/* Customer */}
            <fieldset className="space-y-3 rounded-2xl border bg-card p-3">
              <legend className="px-1 text-sm font-semibold">Bill to</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Customer name" htmlFor="inv-name" required>
                  <Input id="inv-name" className="h-11" placeholder="e.g. Abdul Rahman" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label="Contact number" htmlFor="inv-phone">
                  <Input id="inv-phone" className="h-11" type="tel" inputMode="tel" placeholder="Optional" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
                </Field>
              </div>
              <Field label="Address" htmlFor="inv-address">
                <Textarea id="inv-address" rows={2} placeholder="Optional" maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Customer GSTIN" htmlFor="inv-gstin">
                  <Input
                    id="inv-gstin"
                    className="h-11 uppercase"
                    placeholder="Optional"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => {
                      const v = e.target.value.toUpperCase();
                      setGstin(v);
                      const s = stateOfGstin(v);
                      if (s) setState(s);
                    }}
                  />
                </Field>
                <Field label="State (place of supply)" htmlFor="inv-state">
                  <StateSelect id="inv-state" value={state} onChange={setState} />
                </Field>
              </div>
              <ExtraFieldsEditor idPrefix="inv-field" fields={fields} onChange={setFields} />
            </fieldset>

            <Field label="Invoice date" htmlFor="inv-date" required>
              <DateField id="inv-date" value={date} onChange={(v) => setDate(v ?? todayKey())} chevron triggerClassName="h-11" />
            </Field>

            {/* Items */}
            <div className="space-y-3">
              <p className="text-sm font-semibold">Items</p>
              {items.map((it, idx) => {
                const line = totals.lines[idx];
                return (
                  <div key={it.key} className="space-y-3 rounded-2xl border bg-card p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">{items.length > 1 ? `Item ${idx + 1}` : "Item"}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive"
                        disabled={items.length === 1}
                        onClick={() => setItems((list) => list.filter((i) => i.key !== it.key))}
                        aria-label={`Remove item ${idx + 1}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
                      <Field label="Item name" htmlFor={`it-${it.key}-name`} required>
                        <Input id={`it-${it.key}-name`} className="h-11" placeholder="e.g. Course fee" maxLength={200} value={it.name} onChange={(e) => setItem(it.key, { name: e.target.value })} />
                      </Field>
                      <Field label="HSN / SAC" htmlFor={`it-${it.key}-hsn`}>
                        <Input id={`it-${it.key}-hsn`} className="h-11" placeholder="Optional" maxLength={20} value={it.hsn} onChange={(e) => setItem(it.key, { hsn: e.target.value })} />
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Field label="Quantity" htmlFor={`it-${it.key}-qty`} required>
                        <Input id={`it-${it.key}-qty`} className="tabular h-11" type="number" inputMode="decimal" min="0" step="any" value={it.qty} onChange={(e) => setItem(it.key, { qty: e.target.value })} />
                      </Field>
                      <Field label="Unit" htmlFor={`it-${it.key}-unit`}>
                        <Input id={`it-${it.key}-unit`} className="h-11" placeholder="Nos, Kg, Ser" maxLength={20} value={it.unit} onChange={(e) => setItem(it.key, { unit: e.target.value })} />
                      </Field>
                      <Field label="Price / unit" htmlFor={`it-${it.key}-price`} required>
                        <MoneyInput id={`it-${it.key}-price`} currencySymbol={currency.symbol} className="tabular h-11 pl-9" placeholder="0.00" value={it.price} onChange={(e) => setItem(it.key, { price: e.target.value })} />
                      </Field>
                      <Field label="GST" htmlFor={`it-${it.key}-gst`}>
                        <Select value={it.gst} onValueChange={(v) => setItem(it.key, { gst: v })}>
                          <SelectTrigger id={`it-${it.key}-gst`} className="h-11">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {GST_RATES.map((r) => (
                              <SelectItem key={r} value={String(r)}>
                                {r === 0 ? "No GST" : `${r}%`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>
                    <p className="text-right text-sm text-muted-foreground">
                      Amount <span className="tabular font-semibold text-foreground">{money(line?.amount ?? 0)}</span>
                      {line && line.tax > 0 ? <span className="text-xs"> (incl. {money(line.tax)} GST)</span> : null}
                    </p>
                  </div>
                );
              })}
              <Button type="button" variant="outline" className="text-primary hover:text-primary" onClick={() => setItems((list) => [...list, newItem()])} disabled={items.length >= 100}>
                <Plus /> Add item
              </Button>
            </div>

            {/* Totals */}
            <div className="space-y-1.5 rounded-2xl border bg-muted/30 p-3 text-sm">
              <Row label="Sub total" value={money(totals.subTotal)} />
              {totals.taxes.map((t) => (
                <Row key={t.label} label={t.label} value={money(t.amount)} />
              ))}
              <Row label="Total" value={money(totals.total)} strong />
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                <Field label="Received" htmlFor="inv-received">
                  <MoneyInput id="inv-received" currencySymbol={currency.symbol} className="tabular h-11 pl-9" placeholder="0.00" value={received} onChange={(e) => setReceived(e.target.value)} />
                </Field>
                <div className="flex items-end justify-between gap-2 pb-2.5 sm:justify-end">
                  <span className="text-muted-foreground">Balance</span>
                  <span className={cn("tabular font-semibold", totals.balance > 0 && "text-destructive")}>{money(totals.balance)}</span>
                </div>
              </div>
            </div>

            <Field label="Notes" htmlFor="inv-notes">
              <Textarea id="inv-notes" rows={2} placeholder="Optional, e.g. bank details or terms" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>

            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" className="max-sm:hidden" onClick={closer.request}>
              {saveState.wasSaved ? "Close" : "Cancel"}
            </Button>
            <Button type="button" variant="outline" onClick={showPreview}>
              <Eye /> Preview
            </Button>
            {saveState.clean ? (
              <Button key="download" type="button" loading={downloadingId === saveState.clean.id} onClick={() => onDownload(saveState.clean!, profile)}>
                <Download /> Download
              </Button>
            ) : (
              <Button key="save" type="submit" loading={saving}>
                <Save /> Save
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
      <InvoicePreviewDialog page={preview} onClose={() => setPreview(null)} />
      {closer.confirm}
    </Dialog>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", strong && "border-t pt-1.5 font-semibold")}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}

/* Added fields ------------------------------------------------------------------------------- */

type FieldDraft = { key: number; label: string; value: string };
let fieldKey = 0;
const toDrafts = (fields?: ExtraField[] | null): FieldDraft[] => (fields ?? []).map((f) => ({ key: ++fieldKey, label: f.label, value: f.value }));

/** The fields to save: empty rows are dropped; a half-filled row is an error. */
function readFields(drafts: FieldDraft[]): { fields: ExtraField[]; error?: string } {
  const fields: ExtraField[] = [];
  for (const d of drafts) {
    const label = d.label.trim();
    const value = d.value.trim();
    if (!label && !value) continue;
    if (!label) return { fields, error: "Enter a field name for each added field." };
    if (!value) return { fields, error: `Enter a value for “${label}”.` };
    fields.push({ label, value });
  }
  return { fields };
}

/** "Add field": rows of field name and value, printed as "Name: value" on the PDF. */
function ExtraFieldsEditor({ idPrefix, fields, onChange }: { idPrefix: string; fields: FieldDraft[]; onChange: (f: FieldDraft[]) => void }) {
  const [added, setAdded] = useState<number | null>(null);
  const set = (key: number, patch: Partial<FieldDraft>) => onChange(fields.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  return (
    <div className="space-y-2">
      {fields.map((f, i) => (
        <div key={f.key} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2">
          <Input
            id={`${idPrefix}-${f.key}-label`}
            aria-label={`Field ${i + 1} name`}
            className="h-11"
            placeholder="Field name, e.g. PAN"
            maxLength={40}
            autoFocus={added === f.key}
            value={f.label}
            onChange={(e) => set(f.key, { label: e.target.value })}
          />
          <Input
            id={`${idPrefix}-${f.key}-value`}
            aria-label={`Field ${i + 1} value`}
            className="h-11"
            placeholder="Field value"
            maxLength={200}
            value={f.value}
            onChange={(e) => set(f.key, { value: e.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => onChange(fields.filter((x) => x.key !== f.key))}
            aria-label={`Remove ${f.label.trim() || `field ${i + 1}`}`}
          >
            <X />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-primary hover:text-primary"
        disabled={fields.length >= MAX_EXTRA_FIELDS}
        onClick={() => {
          const key = ++fieldKey;
          setAdded(key);
          onChange([...fields, { key, label: "", value: "" }]);
        }}
      >
        <Plus /> Add field
      </Button>
    </div>
  );
}

/* New bill ----------------------------------------------------------------------------------- */

type BillItemDraft = { key: number; name: string; qty: string; price: string };
const newBillItem = (): BillItemDraft => ({ key: ++itemKey, name: "", qty: "1", price: "" });

function BillFormDialog({
  open,
  editing,
  profile,
  onClose,
  onSaved,
  onDownload,
  downloadingId,
}: {
  open: boolean;
  /** A saved one to fix; its number stays. */
  editing?: TaxInvoice | null;
  profile: BusinessProfile | null;
  onClose: () => void;
  /** After the first save of a new one. */
  onSaved: (inv: TaxInvoice) => void;
  onDownload: (inv: TaxInvoice, profile: BusinessProfile | null) => void;
  downloadingId: string | null;
}) {
  const create = useCreateInvoice();
  const update = useUpdateInvoice();
  const saving = create.isPending || update.isPending;
  const { money, currency } = useFormat();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [fields, setFields] = useState<FieldDraft[]>([]);
  const [date, setDate] = useState(todayKey());
  const [items, setItems] = useState<BillItemDraft[]>([newBillItem()]);
  const [advance, setAdvance] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<InvoicePage | null>(null);

  useEffect(() => {
    if (!open) return;
    const e = editing;
    setName(e?.customer.name ?? "");
    setPhone(e?.customer.phone ?? "");
    setAddress(e?.customer.address ?? "");
    setFields(toDrafts(e?.customer.fields));
    setDate(e?.date ?? todayKey());
    setItems(e?.items.length ? e.items.map((i) => ({ key: ++itemKey, name: i.name, qty: String(i.qty), price: String(i.price) })) : [newBillItem()]);
    setAdvance(e?.received ? String(e.received) : "");
    setNotes(e?.notes ?? "");
    setError(null);
  }, [open, editing]);

  const setItem = (key: number, patch: Partial<BillItemDraft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const extra = readFields(fields);
  const input = {
    date,
    kind: "bill" as const,
    customer: { name, phone, address, gstin: "", state: "", fields: extra.fields },
    items: items.map((i) => ({ name: i.name, hsn: "", qty: num(i.qty), unit: "", price: num(i.price), gst: 0 })),
    received: advance.trim() ? Number(advance) : 0,
    notes,
  };
  const saveState = useSaveThenDownload(open, editing, input);
  const target = saveState.target;
  const closer = useGuardedClose(saveState.dirty, onClose);
  const totals = useMemo(
    () =>
      invoiceTotals(
        {
          customer: { gstin: "", state: "" },
          items: input.items.map((i) => ({ ...i, qty: Number.isFinite(i.qty) ? i.qty : 0, price: Number.isFinite(i.price) ? i.price : 0 })),
          received: Number.isFinite(input.received) ? input.received : 0,
        },
        null,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, advance],
  );

  const check = () => {
    const fail = (msg: string) => {
      setError(msg);
      toast.error(msg);
      return null;
    };
    if (extra.error) return fail(extra.error);
    const v = taxInvoiceInputSchema.safeParse(input);
    if (v.success) {
      setError(null);
      return v.data;
    }
    const issue = v.error.issues[0];
    const where = issue.path[0] === "items" && typeof issue.path[1] === "number" ? `Item ${issue.path[1] + 1}: ` : "";
    return fail(where + (issue.path.includes("qty") && issue.code === "invalid_type" ? "Enter the quantity" : issue.path.includes("price") && issue.code === "invalid_type" ? "Enter the price" : issue.message));
  };

  const showPreview = () => {
    const data = check();
    if (!data) return;
    setPreview(invoicePage({ ...data, id: "preview", number: target?.number ?? "Draft", createdAt: "", updatedAt: "" }, profile, "bill"));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveState.clean) return;
    const data = check();
    if (!data) return;
    const at = saveState.sig;
    try {
      const inv = target ? await update.mutateAsync({ id: target.id, input: data }) : await create.mutateAsync(data);
      toast.success(`${inv.number} saved. You can download it now.`);
      saveState.markSaved(inv, at);
      if (!target) onSaved(inv);
    } catch (err) {
      setError(errorMessage(err));
      toast.error(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && closer.request()}>
      {/* Nothing focused on open: no field looks selected and no keyboard pops up. */}
      <DialogContent size="lg" popup onOpenAutoFocus={(e) => e.preventDefault()}>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{target ? `Edit bill ${target.number}` : "New bill"}</DialogTitle>
            <DialogDescription>{target ? "Fix anything and save. The bill number stays the same." : "The bill number is given when you save. See it first with Preview."}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5 pb-5">
            <fieldset className="space-y-3 rounded-2xl border bg-card p-3">
              <legend className="px-1 text-sm font-semibold">Bill to</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Customer name" htmlFor="bill-name">
                  <Input id="bill-name" className="h-11" placeholder="Optional, e.g. Abdul Rahman" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label="Contact number" htmlFor="bill-phone">
                  <Input id="bill-phone" className="h-11" type="tel" inputMode="tel" placeholder="Optional" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
                </Field>
              </div>
              <Field label="Address" htmlFor="bill-address">
                <Textarea id="bill-address" rows={2} placeholder="Optional" maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} />
              </Field>
              <ExtraFieldsEditor idPrefix="bill-field" fields={fields} onChange={setFields} />
            </fieldset>

            <Field label="Bill date" htmlFor="bill-date" required>
              <DateField id="bill-date" value={date} onChange={(v) => setDate(v ?? todayKey())} chevron triggerClassName="h-11" />
            </Field>

            {/* Items: Sl No, item, quantity, price of one, total */}
            <div className="space-y-2">
              <p className="text-sm font-semibold">Items</p>
              <div className="hidden grid-cols-[2rem_minmax(0,1fr)_5.5rem_8rem_7rem_2rem] gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid">
                <span>Sl No</span>
                <span>Item</span>
                <span>Quantity</span>
                <span>Price (1 item)</span>
                <span className="text-right">Total</span>
                <span />
              </div>
              {items.map((it, idx) => {
                const line = totals.lines[idx];
                return (
                  <div key={it.key} className="grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-2 rounded-2xl border bg-card p-2.5 sm:grid-cols-[2rem_minmax(0,1fr)_5.5rem_8rem_7rem_2rem] sm:rounded-xl sm:p-2">
                    <span className="tabular text-center text-sm font-medium text-muted-foreground">{idx + 1}</span>
                    <Input id={`bi-${it.key}-name`} aria-label={`Item ${idx + 1} name`} className="h-11" placeholder="Item name" maxLength={200} value={it.name} onChange={(e) => setItem(it.key, { name: e.target.value })} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-destructive sm:order-last"
                      disabled={items.length === 1}
                      onClick={() => setItems((list) => list.filter((i) => i.key !== it.key))}
                      aria-label={`Remove item ${idx + 1}`}
                    >
                      <Trash2 />
                    </Button>
                    <div className="col-span-3 grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 pl-10 sm:contents">
                      <Input id={`bi-${it.key}-qty`} aria-label={`Item ${idx + 1} quantity`} className="tabular h-11" type="number" inputMode="decimal" min="0" step="any" value={it.qty} onChange={(e) => setItem(it.key, { qty: e.target.value })} />
                      <MoneyInput id={`bi-${it.key}-price`} aria-label={`Item ${idx + 1} price of one`} currencySymbol={currency.symbol} className="tabular h-11 pl-9" placeholder="0.00" value={it.price} onChange={(e) => setItem(it.key, { price: e.target.value })} />
                      <p className="tabular col-span-2 text-right text-sm font-semibold sm:col-span-1">
                        <span className="mr-1 text-xs font-normal text-muted-foreground sm:hidden">Total</span>
                        {money(line?.amount ?? 0)}
                      </p>
                    </div>
                  </div>
                );
              })}
              <Button type="button" variant="outline" className="text-primary hover:text-primary" onClick={() => setItems((list) => [...list, newBillItem()])} disabled={items.length >= 100}>
                <Plus /> Add item
              </Button>
            </div>

            {/* Totals */}
            <div className="space-y-2 rounded-2xl border bg-muted/30 p-3 text-sm">
              <Row label="Total" value={money(totals.total)} />
              <div className="grid items-end gap-3 sm:grid-cols-2">
                <Field label="Advance paid" htmlFor="bill-advance" hint="Already paid: taken off the grand total.">
                  <MoneyInput id="bill-advance" currencySymbol={currency.symbol} className="tabular h-11 pl-9" placeholder="0.00" value={advance} onChange={(e) => setAdvance(e.target.value)} />
                </Field>
                {totals.received > 0 && <Row label="Less advance" value={`− ${money(totals.received)}`} />}
              </div>
              <div className="flex items-center justify-between gap-3 border-t pt-2">
                <span className="font-semibold">Grand total</span>
                <span className={cn("tabular text-lg font-bold", totals.balance < 0 && "text-destructive")}>{money(totals.balance)}</span>
              </div>
            </div>

            <Field label="Notes" htmlFor="bill-notes">
              <Textarea id="bill-notes" rows={2} placeholder="Optional, e.g. thank you note or terms" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>

            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" className="max-sm:hidden" onClick={closer.request}>
              {saveState.wasSaved ? "Close" : "Cancel"}
            </Button>
            <Button type="button" variant="outline" onClick={showPreview}>
              <Eye /> See bill
            </Button>
            {saveState.clean ? (
              <Button key="download" type="button" loading={downloadingId === saveState.clean.id} onClick={() => onDownload(saveState.clean!, profile)}>
                <Download /> Download
              </Button>
            ) : (
              <Button key="save" type="submit" loading={saving}>
                <Save /> Save
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
      <InvoicePreviewDialog page={preview} onClose={() => setPreview(null)} />
      {closer.confirm}
    </Dialog>
  );
}
