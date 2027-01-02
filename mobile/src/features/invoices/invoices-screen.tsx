import * as React from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Building2, ChevronLeft, ChevronRight, Crown, Download, Eye, FileText, ImagePlus, Info, Lock, Pencil, PenLine, Plus, ReceiptText, Save, Trash2, X } from "lucide-react-native";
import { Button, Card, CardDescription, CardTitle, Dialog, Field, Icon, Input, Select, Skeleton, Text, Textarea, confirm, toast } from "~/components/ui";
import { PageHeader } from "~/components/shared/common";
import { DateField } from "~/components/shared/date-field";
import { Screen } from "~/components/layout/screen";
import { useBusinessProfile, useCreateInvoice, useDeleteInvoice, useInvoices, useSaveBusinessProfile, useUpdateInvoice } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useIsBusiness } from "~/hooks/use-terms";
import { errorMessage } from "~/lib/api";
import { PAYMENTS } from "~/lib/config";
import { cn } from "~/lib/utils";
import { useUser } from "~/stores/auth-store";
import { MoneyInput } from "~/features/expenses/parts";
import { FormAlert, useOpenSession } from "~/features/cash/kit";
import { shareTaxInvoice } from "./pdf";
import { InvoicePreviewDialog } from "./preview";
import { todayKey } from "@/lib/dates";
import { formatMoneyFixed } from "@/lib/money";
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
import { Motion } from "~/components/ui/motion";

/* Tax invoices and bills (Totalio Business), the app's side of src/components/invoices/invoices-view.tsx. */

const WORDS: Record<DocKind, { one: string; many: string; title: string; lockedText: string }> = {
  invoice: { one: "invoice", many: "Invoices", title: "Tax invoices", lockedText: "Make GST tax invoices with your logo and GSTIN, keep a list of them, and save each one as a PDF." },
  bill: { one: "bill", many: "Bills", title: "Bills", lockedText: "Make simple bills with your logo: items, quantity and price, less any advance paid. Keep a list of them and save each one as a PDF." },
};

export function InvoicesScreen() {
  const business = useIsBusiness();
  return (
    <Screen tabs={false}>
      <PageHeader title="Tax invoices" description="Make GST invoices and save them as PDF" />
      {business ? <InvoicesSection kind="invoice" /> : <InvoicesLocked kind="invoice" />}
    </Screen>
  );
}

export function BillsScreen() {
  const business = useIsBusiness();
  return (
    <Screen tabs={false}>
      <PageHeader title="Bills" description="Make bills for your customers, see them, and save them as PDF" />
      {business ? <InvoicesSection kind="bill" /> : <InvoicesLocked kind="bill" />}
    </Screen>
  );
}

function InvoicesLocked({ kind }: { kind: DocKind }) {
  const user = useUser();
  return (
    <Card className="items-center gap-2 px-6 py-10">
      <View className="h-12 w-12 items-center justify-center rounded-full bg-primary">
        <Icon as={ReceiptText} size={24} className="text-primary-foreground" />
        <View className="absolute -bottom-0.5 -right-0.5 h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted">
          <Icon as={Lock} size={10} className="text-muted-foreground" />
        </View>
      </View>
      <CardTitle className="text-base">{WORDS[kind].title}</CardTitle>
      <CardDescription className="text-center">{WORDS[kind].lockedText}</CardDescription>
      {user?.isDemo || !PAYMENTS ? (
        <Text className="text-xs font-medium text-muted-foreground">Available on Totalio Business.</Text>
      ) : (
        <Button variant="outline" icon={Crown} className="mt-1 border-violet-300 dark:border-violet-400/40" textClassName="text-violet-700 dark:text-violet-300" onPress={() => router.push("/plans")}>
          Upgrade to Business
        </Button>
      )}
    </Card>
  );
}

/** Invoices per page in the list */
const PAGE_SIZE = 10;

function useShare() {
  const { data: profile } = useBusinessProfile();
  const { date, currency } = useFormat();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (inv: TaxInvoice, p: BusinessProfile | null | undefined = profile) => {
    setBusy(inv.id);
    try {
      await shareTaxInvoice(invoicePage(inv, p), (n) => formatMoneyFixed(n, currency.code), date);
    } catch (e) {
      toast.error(`Couldn't make the PDF. ${errorMessage(e)}`);
    } finally {
      setBusy(null);
    }
  };
  return { run, busy };
}

function LogoThumb({ logo, size = 44 }: { logo?: string | null; size?: number }) {
  return logo ? (
    <Image source={{ uri: logo }} resizeMode="contain" accessibilityIgnoresInvertColors className="rounded-xl border border-border bg-white" style={{ width: size, height: size }} />
  ) : (
    <View className="items-center justify-center rounded-xl bg-primary/10" style={{ width: size, height: size }}>
      <Icon as={Building2} size={20} className="text-primary" />
    </View>
  );
}

function InvoicesSection({ kind }: { kind: DocKind }) {
  const { data: profile, isLoading: loadingProfile } = useBusinessProfile();
  const { data: all, isLoading, error, refetch } = useInvoices();
  const words = WORDS[kind];
  // Invoices and bills are saved in one list; each screen shows its own.
  const invoices = React.useMemo(() => all?.filter((i) => kindOf(i) === kind), [all, kind]);
  const { money, date } = useFormat();
  const del = useDeleteInvoice();
  const share = useShare();
  const [editingProfile, setEditingProfile] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  /** The saved invoice/bill being fixed (the form opens filled in). */
  const [editing, setEditing] = React.useState<TaxInvoice | null>(null);
  const [previewing, setPreviewing] = React.useState<TaxInvoice | null>(null);
  const [pageNo, setPageNo] = React.useState(0);
  const ready = !!profile?.name && !!profile.address && !!profile.phone;
  const sellerState = profile?.state || stateOfGstin(profile?.gstin);
  const pages = Math.max(1, Math.ceil((invoices?.length ?? 0) / PAGE_SIZE));
  // After a delete the last page can empty out: stay on the last one there is.
  const current = Math.min(pageNo, pages - 1);
  const shown = (invoices ?? []).slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const previewPage = React.useMemo(() => (previewing ? invoicePage(previewing, profile) : null), [previewing, profile]);

  const startNew = () => {
    if (!ready) {
      toast.info(`Add your business details first. They go at the top of every ${words.one}.`);
      setEditingProfile(true);
      return;
    }
    setCreating(true);
  };

  const remove = async (inv: TaxInvoice) => {
    const ok = await confirm({ title: `Delete ${inv.number}?`, message: "It goes from your list for good. A PDF you already saved or sent stays as it is.", confirmLabel: "Delete", destructive: true });
    if (!ok) return;
    await del.mutateAsync(inv.id).then(() => toast.success(`${inv.number} deleted`)).catch(() => {});
  };

  return (
    <View className="gap-4">
      {loadingProfile ? (
        <Skeleton className="h-[72px] rounded-2xl" />
      ) : ready ? (
        <Card className="flex-row items-center gap-3 rounded-2xl p-3">
          <LogoThumb logo={profile!.logo} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="font-semibold">
              {profile!.name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              {[profile!.gstin ? `GSTIN ${profile!.gstin}` : "No GSTIN added", stateLabel(sellerState)].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit business details" hitSlop={8} onPress={() => setEditingProfile(true)} className="h-10 w-10 items-center justify-center rounded-lg active:bg-accent">
            <Icon as={Pencil} size={18} className="text-foreground" />
          </Pressable>
        </Card>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setEditingProfile(true)} className="flex-row items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-3 py-3 active:bg-primary/5">
          <View className="h-11 w-11 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={Building2} size={20} className="text-primary" />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="font-semibold">Add your business details</Text>
            <Text className="text-xs text-muted-foreground">Logo, name, address, GSTIN, state, signature and any fields you add, for every invoice and bill</Text>
          </View>
          <Icon as={Plus} size={20} className="text-primary" />
        </Pressable>
      )}

      {loadingProfile ? (
        <Skeleton className="h-12 rounded-lg" />
      ) : (
        <Button size="lg" icon={Plus} onPress={startNew}>
          {`New ${words.one}`}
        </Button>
      )}

      <View className="gap-2">
        <View className="flex-row items-center gap-1.5">
          <Text accessibilityRole="header" className="text-sm font-semibold text-muted-foreground">
            {words.many}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`About keeping a backup of your ${words.many.toLowerCase()}`}
            hitSlop={10}
            onPress={() => toast.info(`Always keep a backup: save each ${words.one} PDF on your phone or drive. Copies you keep stay safe even if this list changes.`)}
          >
            <Icon as={Info} size={14} className="text-muted-foreground" />
          </Pressable>
        </View>
        {isLoading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-[68px] rounded-2xl" />)
        ) : error ? (
          <Card className="gap-2 p-4">
            <Text className="text-sm text-destructive">{errorMessage(error)}</Text>
            <Button variant="outline" size="sm" onPress={() => void refetch()}>
              Try again
            </Button>
          </Card>
        ) : !invoices?.length ? (
          <Card className="items-center gap-2 rounded-2xl px-6 py-10">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
              <Icon as={FileText} size={24} className="text-primary" />
            </View>
            <Text className="font-semibold">{`No ${words.many.toLowerCase()} yet`}</Text>
            <Text className="text-center text-sm text-muted-foreground">{`${words.many} you make show here. See any of them, or save it again as a PDF.`}</Text>
          </Card>
        ) : (
          <>
          {shown.map((inv) => (
            <Motion key={inv.id}><View className="flex-row items-center gap-2 rounded-2xl border border-border bg-card p-3">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Edit ${inv.number}`}
                onPress={() => setEditing(inv)}
                className="min-w-0 flex-1 rounded-xl active:opacity-60"
              >
                <Text numberOfLines={1} className="font-semibold">
                  {inv.customer.name || (kind === "bill" ? "Bill" : "Customer")}
                </Text>
                <Text numberOfLines={1} className="text-xs text-muted-foreground">
                  {inv.number} · {date(inv.date)}
                </Text>
                <Text numberOfLines={1} className="mt-0.5 text-sm font-semibold">
                  {money(kind === "bill" ? invoiceTotals({ ...inv, items: inv.items.map((it) => ({ ...it, gst: 0 })) }, null).balance : invoiceTotals(inv, sellerState).total)}
                </Text>
              </Pressable>
              <Button variant="ghost" size="icon" icon={Eye} accessibilityLabel={`Preview ${inv.number}`} onPress={() => setPreviewing(inv)} />
              <Button variant="ghost" size="icon" icon={Download} loading={share.busy === inv.id} accessibilityLabel={`Save ${inv.number} as PDF`} onPress={() => void share.run(inv)} />
              <Button variant="ghost" size="icon" icon={Trash2} textClassName="text-muted-foreground" accessibilityLabel={`Delete ${inv.number}`} onPress={() => void remove(inv)} />
            </View></Motion>
          ))}
          {pages > 1 ? (
            <View className="flex-row items-center justify-between gap-2 pt-1">
              <Button variant="outline" size="sm" icon={ChevronLeft} disabled={current === 0} onPress={() => setPageNo(current - 1)}>
                Newer
              </Button>
              <Text className="text-xs text-muted-foreground">
                {current * PAGE_SIZE + 1}–{Math.min(invoices.length, (current + 1) * PAGE_SIZE)} of {invoices.length}
              </Text>
              <Button variant="outline" size="sm" iconRight={ChevronRight} disabled={current >= pages - 1} onPress={() => setPageNo(current + 1)}>
                Older
              </Button>
            </View>
          ) : null}
          <View className="flex-row items-start gap-1.5 px-1 pt-1">
            <Icon as={Info} size={12} className="mt-px text-muted-foreground" />
            <Text className="flex-1 text-[12px] leading-4 text-muted-foreground">{`Always keep a backup: save each ${words.one} PDF on your phone or drive for future reference.`}</Text>
          </View>
          </>
        )}
      </View>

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
          onDownload={(inv, p) => void share.run(inv, p)}
          downloadingId={share.busy}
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
          onDownload={(inv, p) => void share.run(inv, p)}
          downloadingId={share.busy}
        />
      )}
      <InvoicePreviewDialog page={previewPage} onClose={() => setPreviewing(null)} save />
    </View>
  );
}

/* Business details ------------------------------------------------------------------------ */

const STATE_OPTIONS = [{ value: "none", label: "No state" }, ...GST_STATES.map((s) => ({ value: s.code, label: `${s.code}-${s.name}` }))];

function StateSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Select value={value || "none"} onChange={(v) => onChange(v === "none" ? "" : v)} options={STATE_OPTIONS} title="State" searchable placeholder="Pick a state" />;
}

/** Picks an image from the library, shrunk to at most 400 px wide, as a PNG data: URL. */
function pickLogo(): Promise<string | null> {
  return pickImage({ maxW: 400, maxH: 240, what: "logo", crop: false, png: true });
}

/** A photo of a signature, cropped by the user to just the signature, as a JPEG data: URL. */
function pickSignature(): Promise<string | null> {
  return pickImage({ maxW: 480, maxH: 180, what: "signature", crop: true, png: false });
}

async function pickImage(o: { maxW: number; maxH: number; what: string; crop: boolean; png: boolean }): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    toast.error(`Allow photo access to add your ${o.what}.`, {
      description: "Turn on Photos for Totalio in your phone settings.",
      action: { label: "Open Settings", onPress: () => void Linking.openSettings() },
      duration: 8000,
    });
    return null;
  }
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsEditing: o.crop, exif: false });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  const k = Math.min(1, o.maxW / (a.width || o.maxW), o.maxH / (a.height || o.maxH));
  const image = await ImageManipulator.manipulate(a.uri).resize({ width: Math.max(1, Math.round((a.width || o.maxW) * k)) }).renderAsync();
  const saved = await image.saveAsync({ format: o.png ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.85, base64: true });
  if (!saved.base64) throw new Error("Couldn't read that image.");
  const url = `data:image/${o.png ? "png" : "jpeg"};base64,${saved.base64}`;
  if (url.length > 380_000) throw new Error(`That ${o.what} is too large. Try a smaller image.`);
  return url;
}

function BusinessDetailsDialog(props: { open: boolean; profile: BusinessProfile | null; onClose: () => void }) {
  const session = useOpenSession(props.open);
  return <BusinessDetailsBody key={session} {...props} />;
}

function BusinessDetailsBody({ open, profile, onClose }: { open: boolean; profile: BusinessProfile | null; onClose: () => void }) {
  const save = useSaveBusinessProfile();
  const [logo, setLogo] = React.useState(profile?.logo ?? "");
  const [name, setName] = React.useState(profile?.name ?? "");
  const [address, setAddress] = React.useState(profile?.address ?? "");
  const [phone, setPhone] = React.useState(profile?.phone ?? "");
  const [email, setEmail] = React.useState(profile?.email ?? "");
  const [gstin, setGstin] = React.useState(profile?.gstin ?? "");
  const [state, setState] = React.useState(profile?.state ?? "");
  const [signature, setSignature] = React.useState(profile?.signature ?? "");
  const [fields, setFields] = React.useState<FieldDraft[]>(() => toDrafts(profile?.fields));
  const [error, setError] = React.useState<string | null>(null);

  const fail = (msg: string) => {
    setError(msg);
    toast.error(msg);
  };

  const submit = async () => {
    if (!name.trim()) return fail("Enter your business name.");
    if (!address.trim()) return fail("Enter your address.");
    if (!phone.trim()) return fail("Enter a phone number.");
    const g = gstin.trim().toUpperCase();
    if (g && !GSTIN_RE.test(g)) return fail("That GSTIN doesn't look right (15 characters, e.g. 32ABCDE1234F1Z5).");
    const extra = readFields(fields);
    if (extra.error) return fail(extra.error);
    setError(null);
    try {
      await save.mutateAsync({ name, biller: profile?.biller ?? null, address, phone, email, gstin: g, state: state || stateOfGstin(g) || "", logo, signature, fields: extra.fields });
      toast.success("Business details saved");
      onClose();
    } catch (e) {
      fail(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Business details"
      description="Printed at the top of every invoice and bill."
      footer={
        <>
          <Button variant="outline" size="lg" onPress={onClose}>
            Cancel
          </Button>
          <Button size="lg" loading={save.isPending} onPress={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <View className="flex-row items-center gap-3">
        <LogoThumb logo={logo} size={64} />
        <View className="flex-row flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={ImagePlus}
            onPress={async () => {
              try {
                const url = await pickLogo();
                if (url) setLogo(url);
              } catch (e) {
                toast.error(errorMessage(e));
              }
            }}
          >
            {logo ? "Change logo" : "Add logo"}
          </Button>
          {logo ? (
            <Button variant="ghost" size="sm" icon={X} onPress={() => setLogo("")}>
              Remove
            </Button>
          ) : null}
        </View>
      </View>
      <Field label="Business name" required>
        <Input className="h-12 text-base" placeholder="e.g. Kumar Traders Pvt Ltd" maxLength={80} autoCapitalize="words" value={name} onChangeText={setName} />
      </Field>
      <Field label="Address" required>
        <Textarea placeholder="e.g. 2nd Floor, MG Road, Kochi 682016" maxLength={200} value={address} onChangeText={setAddress} />
      </Field>
      <Field label="Phone" required>
        <Input className="h-12 text-base" keyboardType="phone-pad" inputMode="tel" placeholder="98470 12345" maxLength={20} value={phone} onChangeText={setPhone} />
      </Field>
      <Field label="Email">
        <Input className="h-12 text-base" keyboardType="email-address" inputMode="email" autoCapitalize="none" placeholder="Optional" maxLength={254} value={email} onChangeText={setEmail} />
      </Field>
      <Field label="GSTIN" hint="Leave empty if you're not GST registered: the PDF then says “Invoice”.">
        <Input
          className="h-12 text-base"
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="32ABCDE1234F1Z5"
          maxLength={15}
          value={gstin}
          onChangeText={(v) => {
            const up = v.toUpperCase();
            setGstin(up);
            const s = stateOfGstin(up);
            if (s) setState(s);
          }}
        />
      </Field>
      <Field label="State">
        <StateSelect value={state} onChange={setState} />
      </Field>
      <Field label="More details" hint="Anything else to print with your details, e.g. PAN, website, bank account or UPI ID.">
        <ExtraFieldsEditor fields={fields} onChange={setFields} />
      </Field>
      <Field label="Signature" hint="Sign on white paper, take a photo, then crop it to just the signature. It's printed above “Authorized Signatory”. Without one, the invoice shows a “Digitally Signed” stamp there.">
        <View className="flex-row flex-wrap items-center gap-3">
          <View className="h-16 w-40 items-center justify-center rounded-xl border border-border bg-white p-1.5">
            {signature ? (
              <Image source={{ uri: signature }} resizeMode="contain" accessibilityLabel="Your signature" style={{ width: "100%", height: "100%" }} />
            ) : (
              <Icon as={PenLine} size={20} className="text-neutral-400" />
            )}
          </View>
          <View className="flex-row flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={PenLine}
              onPress={async () => {
                try {
                  const url = await pickSignature();
                  if (url) setSignature(url);
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
            >
              {signature ? "Change" : "Add signature"}
            </Button>
            {signature ? (
              <Button variant="ghost" size="sm" icon={X} onPress={() => setSignature("")}>
                Remove
              </Button>
            ) : null}
          </View>
        </View>
      </Field>
      <FormAlert message={error} />
    </Dialog>
  );
}

/* New invoice ------------------------------------------------------------------------------- */

type ItemDraft = { key: number; name: string; hsn: string; qty: string; unit: string; price: string; gst: string };
let itemKey = 0;
const newItem = (): ItemDraft => ({ key: ++itemKey, name: "", hsn: "", qty: "1", unit: "", price: "", gst: "0" });
const num = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(/,/g, "")));
const GST_OPTIONS = GST_RATES.map((r) => ({ value: String(r), label: r === 0 ? "No GST" : `${r}%` }));

type FormProps = {
  open: boolean;
  /** A saved one to fix; its number stays. */
  editing?: TaxInvoice | null;
  profile: BusinessProfile | null;
  onClose: () => void;
  /** After the first save of a new one. */
  onSaved: (inv: TaxInvoice) => void;
  onDownload: (inv: TaxInvoice, p: BusinessProfile | null) => void;
  downloadingId: string | null;
};

/**
 * Save first, then Download: after a save the button turns into Download, and any
 * change after that asks to Save again. Later saves update the same invoice or bill.
 * The form body remounts on each open, so the state starts fresh.
 */
function useSaveThenDownload(editing: TaxInvoice | null | undefined, input: unknown) {
  const sig = JSON.stringify(input);
  const [saved, setSaved] = React.useState<TaxInvoice | null>(null);
  /** The form as it was when opened, or when last saved. */
  const [base, setBase] = React.useState(sig);
  return {
    sig,
    target: saved ?? editing ?? null,
    clean: saved && base === sig ? saved : null,
    /** Changes that closing would lose. */
    dirty: base !== sig,
    markSaved: (inv: TaxInvoice, at: string) => {
      setSaved(inv);
      setBase(at);
    },
  };
}

/** Closing with unsaved changes (X, tapping outside, Android back) asks first. */
async function guardedClose(dirty: boolean, onClose: () => void) {
  if (dirty && !(await confirm({ title: "Discard your changes?", message: "You have changes that aren't saved. If you close now, they'll be lost.", confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true }))) return;
  onClose();
}

function InvoiceFormDialog(props: FormProps) {
  const session = useOpenSession(props.open);
  return <InvoiceFormBody key={session} {...props} />;
}

function InvoiceFormBody({ open, editing, profile, onClose, onSaved, onDownload, downloadingId }: FormProps) {
  const create = useCreateInvoice();
  const update = useUpdateInvoice();
  const saving = create.isPending || update.isPending;
  const e = editing;
  const { money, currency } = useFormat();
  const [name, setName] = React.useState(e?.customer.name ?? "");
  const [phone, setPhone] = React.useState(e?.customer.phone ?? "");
  const [address, setAddress] = React.useState(e?.customer.address ?? "");
  const [gstin, setGstin] = React.useState(e?.customer.gstin ?? "");
  const [state, setState] = React.useState(e?.customer.state ?? "");
  const [fields, setFields] = React.useState<FieldDraft[]>(() => toDrafts(e?.customer.fields));
  const [date, setDate] = React.useState(e?.date ?? todayKey());
  const [items, setItems] = React.useState<ItemDraft[]>(() =>
    e?.items.length ? e.items.map((i) => ({ key: ++itemKey, name: i.name, hsn: i.hsn ?? "", qty: String(i.qty), unit: i.unit ?? "", price: String(i.price), gst: String(i.gst ?? 0) })) : [newItem()],
  );
  const [received, setReceived] = React.useState(e?.received ? String(e.received) : "");
  const [notes, setNotes] = React.useState(e?.notes ?? "");
  const [error, setError] = React.useState<string | null>(null);

  const setItem = (key: number, patch: Partial<ItemDraft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const extra = readFields(fields);
  const customer = { name, phone, address, gstin, state, fields: extra.fields };
  const parsedItems = items.map((i) => ({ name: i.name, hsn: i.hsn, qty: num(i.qty), unit: i.unit, price: num(i.price), gst: Number(i.gst) || 0 }));
  const receivedNum = received.trim() ? num(received) : 0;
  const totals = invoiceTotals(
    {
      customer,
      items: parsedItems.map((i) => ({ ...i, qty: Number.isFinite(i.qty) ? i.qty : 0, price: Number.isFinite(i.price) ? i.price : 0 })),
      received: Number.isFinite(receivedNum) ? receivedNum : 0,
    },
    profile?.state || stateOfGstin(profile?.gstin),
  );
  const saveState = useSaveThenDownload(e, { date, customer, items: parsedItems, received: receivedNum, notes });
  const target = saveState.target;

  /** The checked form, or null after showing what's wrong. */
  const check = () => {
    if (extra.error) {
      setError(extra.error);
      toast.error(extra.error);
      return null;
    }
    const v = taxInvoiceInputSchema.safeParse({ date, kind: "invoice", customer, items: parsedItems, received: receivedNum, notes });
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

  const [preview, setPreview] = React.useState<InvoicePage | null>(null);
  const showPreview = () => {
    const data = check();
    // The real number is given on save.
    if (data) setPreview(invoicePage({ ...data, id: "preview", number: target?.number ?? "Draft", createdAt: "", updatedAt: "" }, profile, "invoice"));
  };

  const submit = async () => {
    if (saveState.clean) return;
    const data = check();
    if (!data) return;
    const at = saveState.sig;
    try {
      const inv = target ? await update.mutateAsync({ id: target.id, input: data }) : await create.mutateAsync(data);
      toast.success(`${inv.number} saved. You can download it now.`);
      saveState.markSaved(inv, at);
      if (!target) onSaved(inv);
    } catch (e) {
      setError(errorMessage(e));
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(o) => !o && void guardedClose(saveState.dirty, onClose)}
      size="full"
      title={target ? `Edit invoice ${target.number}` : "New invoice"}
      description={target ? "Fix anything and save. The invoice number stays the same." : "The invoice number is given when you save."}
      footer={
        <>
          <Button variant="outline" size="lg" icon={Eye} onPress={showPreview}>
            Preview
          </Button>
          {saveState.clean ? (
            <Button key="download" size="lg" icon={Download} loading={downloadingId === saveState.clean.id} onPress={() => onDownload(saveState.clean!, profile)}>
              Download
            </Button>
          ) : (
            <Button key="save" size="lg" icon={Save} loading={saving} onPress={() => void submit()}>
              Save
            </Button>
          )}
        </>
      }
    >
      {/* Customer */}
      <View className="gap-3 rounded-2xl border border-border bg-card p-3">
        <Text className="text-sm font-semibold">Bill to</Text>
        <Field label="Customer name" required>
          <Input className="h-12 rounded-xl text-base" placeholder="e.g. Abdul Rahman" maxLength={100} autoCapitalize="words" value={name} onChangeText={setName} />
        </Field>
        <Field label="Contact number">
          <Input className="h-12 rounded-xl text-base" keyboardType="phone-pad" inputMode="tel" placeholder="Optional" maxLength={20} value={phone} onChangeText={setPhone} />
        </Field>
        <Field label="Address">
          <Textarea className="rounded-xl" placeholder="Optional" maxLength={300} value={address} onChangeText={setAddress} />
        </Field>
        <Field label="Customer GSTIN">
          <Input
            className="h-12 rounded-xl text-base"
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Optional"
            maxLength={15}
            value={gstin}
            onChangeText={(v) => {
              const up = v.toUpperCase();
              setGstin(up);
              const s = stateOfGstin(up);
              if (s) setState(s);
            }}
          />
        </Field>
        <Field label="State (place of supply)">
          <StateSelect value={state} onChange={setState} />
        </Field>
        <ExtraFieldsEditor fields={fields} onChange={setFields} />
      </View>

      <Field label="Invoice date" required>
        <DateField value={date} onChange={(v) => setDate(v ?? todayKey())} chevron className="rounded-xl" />
      </Field>

      {/* Items */}
      <Text className="text-sm font-semibold">Items</Text>
      {items.map((it, idx) => {
        const line = totals.lines[idx];
        return (
          <View key={it.key} className="gap-3 rounded-2xl border border-border bg-card px-3 pb-3 pt-1.5">
            <View className="flex-row items-center justify-between">
              <Text className="text-xs font-medium text-muted-foreground">{items.length > 1 ? `Item ${idx + 1}` : "Item"}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove item ${idx + 1}`}
                hitSlop={8}
                disabled={items.length === 1}
                onPress={() => setItems((list) => list.filter((i) => i.key !== it.key))}
                className={cn("h-8 w-8 items-center justify-center rounded-lg active:bg-accent", items.length === 1 && "opacity-40")}
              >
                <Icon as={Trash2} size={17} className="text-muted-foreground" />
              </Pressable>
            </View>
            <Field label="Item name" required>
              <Input className="h-12 rounded-xl text-base" placeholder="e.g. Course fee" maxLength={200} value={it.name} onChangeText={(v) => setItem(it.key, { name: v })} />
            </Field>
            <View className="flex-row gap-3">
              <Field label="HSN / SAC" className="flex-1">
                <Input className="h-12 rounded-xl text-base" placeholder="Optional" maxLength={20} value={it.hsn} onChangeText={(v) => setItem(it.key, { hsn: v })} />
              </Field>
              <Field label="Unit" className="flex-1">
                <Input className="h-12 rounded-xl text-base" placeholder="Nos, Kg" maxLength={20} value={it.unit} onChangeText={(v) => setItem(it.key, { unit: v })} />
              </Field>
            </View>
            <View className="flex-row gap-3">
              <Field label="Quantity" required className="flex-1">
                <Input className="h-12 rounded-xl text-base" keyboardType="decimal-pad" inputMode="decimal" value={it.qty} onChangeText={(v) => setItem(it.key, { qty: v })} />
              </Field>
              <Field label="Price / unit" required className="flex-[1.4]">
                <MoneyInput currencySymbol={currency.symbol} className="h-12 rounded-xl text-base" value={it.price} onChangeText={(v) => setItem(it.key, { price: v })} />
              </Field>
            </View>
            <Field label="GST">
              <Select value={it.gst} onChange={(v) => setItem(it.key, { gst: v })} options={GST_OPTIONS} title="GST rate" />
            </Field>
            <View className="flex-row items-center justify-end gap-1.5">
              <Text className="text-sm text-muted-foreground">Amount</Text>
              <Text className="text-sm font-semibold">{money(line?.amount ?? 0)}</Text>
              {line && line.tax > 0 ? <Text className="text-xs text-muted-foreground">(incl. {money(line.tax)} GST)</Text> : null}
            </View>
          </View>
        );
      })}
      <Button variant="outline" icon={Plus} textClassName="text-primary" className="rounded-xl" disabled={items.length >= 100} onPress={() => setItems((list) => [...list, newItem()])}>
        Add item
      </Button>

      {/* Totals */}
      <View className="gap-1.5 rounded-2xl border border-border bg-muted/30 p-3">
        <Row label="Sub total" value={money(totals.subTotal)} />
        {totals.taxes.map((t) => (
          <Row key={t.label} label={t.label} value={money(t.amount)} />
        ))}
        <Row label="Total" value={money(totals.total)} strong />
        <Field label="Received" className="pt-2">
          <MoneyInput currencySymbol={currency.symbol} className="h-12 rounded-xl text-base" value={received} onChangeText={setReceived} />
        </Field>
        <Row label="Balance" value={money(totals.balance)} strong danger={totals.balance > 0} />
      </View>

      <Field label="Notes">
        <Textarea className="rounded-xl" placeholder="Optional, e.g. bank details or terms" maxLength={500} value={notes} onChangeText={setNotes} />
      </Field>
      <FormAlert message={error} />
      {/* Inside the form sheet, not beside it: iOS can only show a second sheet on top of the one that's open. */}
      <InvoicePreviewDialog page={preview} onClose={() => setPreview(null)} />
    </Dialog>
    </>
  );
}

function Row({ label, value, strong, danger }: { label: string; value: string; strong?: boolean; danger?: boolean }) {
  return (
    <View className={cn("flex-row items-center justify-between gap-3", strong && "border-t border-border pt-1.5")}>
      <Text className={cn("text-sm", strong ? "font-semibold" : "text-muted-foreground")}>{label}</Text>
      <Text className={cn("text-sm", strong && "font-semibold", danger && "text-destructive")}>{value}</Text>
    </View>
  );
}

/* Added fields ------------------------------------------------------------------------------ */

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
function ExtraFieldsEditor({ fields, onChange }: { fields: FieldDraft[]; onChange: (f: FieldDraft[]) => void }) {
  const [added, setAdded] = React.useState<number | null>(null);
  const set = (key: number, patch: Partial<FieldDraft>) => onChange(fields.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  return (
    <View className="gap-2">
      {fields.map((f, i) => (
        <View key={f.key} className="flex-row items-center gap-2">
          <Input
            accessibilityLabel={`Field ${i + 1} name`}
            className="h-12 flex-[2] rounded-xl text-base"
            placeholder="Field name"
            maxLength={40}
            autoFocus={added === f.key}
            value={f.label}
            onChangeText={(v) => set(f.key, { label: v })}
          />
          <Input accessibilityLabel={`Field ${i + 1} value`} className="h-12 flex-[3] rounded-xl text-base" placeholder="Value" maxLength={200} value={f.value} onChangeText={(v) => set(f.key, { value: v })} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${f.label.trim() || `field ${i + 1}`}`}
            hitSlop={8}
            onPress={() => onChange(fields.filter((x) => x.key !== f.key))}
            className="h-9 w-9 items-center justify-center rounded-lg active:bg-accent"
          >
            <Icon as={X} size={17} className="text-muted-foreground" />
          </Pressable>
        </View>
      ))}
      <Button
        variant="outline"
        size="sm"
        icon={Plus}
        textClassName="text-primary"
        className="self-start rounded-xl"
        disabled={fields.length >= MAX_EXTRA_FIELDS}
        onPress={() => {
          const key = ++fieldKey;
          setAdded(key);
          onChange([...fields, { key, label: "", value: "" }]);
        }}
      >
        Add field
      </Button>
    </View>
  );
}

/* New bill ------------------------------------------------------------------------------------ */

type BillItemDraft = { key: number; name: string; qty: string; price: string };
const newBillItem = (): BillItemDraft => ({ key: ++itemKey, name: "", qty: "1", price: "" });

function BillFormDialog(props: FormProps) {
  const session = useOpenSession(props.open);
  return <BillFormBody key={session} {...props} />;
}

function BillFormBody({ open, editing, profile, onClose, onSaved, onDownload, downloadingId }: FormProps) {
  const create = useCreateInvoice();
  const update = useUpdateInvoice();
  const saving = create.isPending || update.isPending;
  const e = editing;
  const { money, currency } = useFormat();
  const [name, setName] = React.useState(e?.customer.name ?? "");
  const [phone, setPhone] = React.useState(e?.customer.phone ?? "");
  const [address, setAddress] = React.useState(e?.customer.address ?? "");
  const [fields, setFields] = React.useState<FieldDraft[]>(() => toDrafts(e?.customer.fields));
  const [date, setDate] = React.useState(e?.date ?? todayKey());
  const [items, setItems] = React.useState<BillItemDraft[]>(() => (e?.items.length ? e.items.map((i) => ({ key: ++itemKey, name: i.name, qty: String(i.qty), price: String(i.price) })) : [newBillItem()]));
  const [advance, setAdvance] = React.useState(e?.received ? String(e.received) : "");
  const [notes, setNotes] = React.useState(e?.notes ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<InvoicePage | null>(null);

  const setItem = (key: number, patch: Partial<BillItemDraft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const extra = readFields(fields);
  const parsedItems = items.map((i) => ({ name: i.name, hsn: "", qty: num(i.qty), unit: "", price: num(i.price), gst: 0 }));
  const advanceNum = advance.trim() ? num(advance) : 0;
  const totals = invoiceTotals(
    {
      customer: { gstin: "", state: "" },
      items: parsedItems.map((i) => ({ ...i, qty: Number.isFinite(i.qty) ? i.qty : 0, price: Number.isFinite(i.price) ? i.price : 0 })),
      received: Number.isFinite(advanceNum) ? advanceNum : 0,
    },
    null,
  );
  const saveState = useSaveThenDownload(e, { date, name, phone, address, fields: extra.fields, items: parsedItems, received: advanceNum, notes });
  const target = saveState.target;

  const check = () => {
    const fail = (msg: string) => {
      setError(msg);
      toast.error(msg);
      return null;
    };
    if (extra.error) return fail(extra.error);
    const v = taxInvoiceInputSchema.safeParse({
      date,
      kind: "bill",
      customer: { name, phone, address, gstin: "", state: "", fields: extra.fields },
      items: parsedItems,
      received: advanceNum,
      notes,
    });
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
    if (data) setPreview(invoicePage({ ...data, id: "preview", number: target?.number ?? "Draft", createdAt: "", updatedAt: "" }, profile, "bill"));
  };

  const submit = async () => {
    if (saveState.clean) return;
    const data = check();
    if (!data) return;
    const at = saveState.sig;
    try {
      const inv = target ? await update.mutateAsync({ id: target.id, input: data }) : await create.mutateAsync(data);
      toast.success(`${inv.number} saved. You can download it now.`);
      saveState.markSaved(inv, at);
      if (!target) onSaved(inv);
    } catch (e) {
      setError(errorMessage(e));
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => !o && void guardedClose(saveState.dirty, onClose)}
        size="full"
        title={target ? `Edit bill ${target.number}` : "New bill"}
        description={target ? "Fix anything and save. The bill number stays the same." : "The bill number is given when you save. See it first with See bill."}
        footer={
          <>
            <Button variant="outline" size="lg" icon={Eye} onPress={showPreview}>
              See bill
            </Button>
            {saveState.clean ? (
              <Button key="download" size="lg" icon={Download} loading={downloadingId === saveState.clean.id} onPress={() => onDownload(saveState.clean!, profile)}>
                Download
              </Button>
            ) : (
              <Button key="save" size="lg" icon={Save} loading={saving} onPress={() => void submit()}>
                Save
              </Button>
            )}
          </>
        }
      >
        <View className="gap-3 rounded-2xl border border-border bg-card p-3">
          <Text className="text-sm font-semibold">Bill to</Text>
          <Field label="Customer name">
            <Input className="h-12 rounded-xl text-base" placeholder="Optional, e.g. Abdul Rahman" maxLength={100} autoCapitalize="words" value={name} onChangeText={setName} />
          </Field>
          <Field label="Contact number">
            <Input className="h-12 rounded-xl text-base" keyboardType="phone-pad" inputMode="tel" placeholder="Optional" maxLength={20} value={phone} onChangeText={setPhone} />
          </Field>
          <Field label="Address">
            <Textarea className="rounded-xl" placeholder="Optional" maxLength={300} value={address} onChangeText={setAddress} />
          </Field>
          <ExtraFieldsEditor fields={fields} onChange={setFields} />
        </View>

        <Field label="Bill date" required>
          <DateField value={date} onChange={(v) => setDate(v ?? todayKey())} chevron className="rounded-xl" />
        </Field>

        {/* Items: Sl No, item, quantity, price of one, total */}
        <Text className="text-sm font-semibold">Items</Text>
        {items.map((it, idx) => {
          const line = totals.lines[idx];
          return (
            <View key={it.key} className="gap-2.5 rounded-2xl border border-border bg-card p-3">
              <View className="flex-row items-center gap-2">
                <View className="h-7 w-7 items-center justify-center rounded-full bg-muted">
                  <Text className="text-xs font-semibold text-muted-foreground">{idx + 1}</Text>
                </View>
                <Input
                  accessibilityLabel={`Item ${idx + 1} name`}
                  className="h-12 flex-1 rounded-xl text-base"
                  placeholder="Item name"
                  maxLength={200}
                  value={it.name}
                  onChangeText={(v) => setItem(it.key, { name: v })}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove item ${idx + 1}`}
                  hitSlop={8}
                  disabled={items.length === 1}
                  onPress={() => setItems((list) => list.filter((i) => i.key !== it.key))}
                  className={cn("h-9 w-9 items-center justify-center rounded-lg active:bg-accent", items.length === 1 && "opacity-40")}
                >
                  <Icon as={Trash2} size={17} className="text-muted-foreground" />
                </Pressable>
              </View>
              <View className="flex-row gap-3">
                <Field label="Quantity" required className="flex-1">
                  <Input className="h-12 rounded-xl text-base" keyboardType="decimal-pad" inputMode="decimal" value={it.qty} onChangeText={(v) => setItem(it.key, { qty: v })} />
                </Field>
                <Field label="Price (1 item)" required className="flex-[1.4]">
                  <MoneyInput currencySymbol={currency.symbol} className="h-12 rounded-xl text-base" value={it.price} onChangeText={(v) => setItem(it.key, { price: v })} />
                </Field>
              </View>
              <View className="flex-row items-center justify-end gap-1.5">
                <Text className="text-sm text-muted-foreground">Total</Text>
                <Text className="text-sm font-semibold">{money(line?.amount ?? 0)}</Text>
              </View>
            </View>
          );
        })}
        <Button variant="outline" icon={Plus} textClassName="text-primary" className="rounded-xl" disabled={items.length >= 100} onPress={() => setItems((list) => [...list, newBillItem()])}>
          Add item
        </Button>

        {/* Totals */}
        <View className="gap-1.5 rounded-2xl border border-border bg-muted/30 p-3">
          <Row label="Total" value={money(totals.total)} />
          <Field label="Advance paid" hint="Already paid: taken off the grand total." className="pt-1">
            <MoneyInput currencySymbol={currency.symbol} className="h-12 rounded-xl text-base" value={advance} onChangeText={setAdvance} />
          </Field>
          {totals.received > 0 ? <Row label="Less advance" value={`− ${money(totals.received)}`} /> : null}
          <View className="flex-row items-center justify-between gap-3 border-t border-border pt-2">
            <Text className="font-semibold">Grand total</Text>
            <Text className={cn("text-lg font-bold", totals.balance < 0 && "text-destructive")}>{money(totals.balance)}</Text>
          </View>
        </View>

        <Field label="Notes">
          <Textarea className="rounded-xl" placeholder="Optional, e.g. thank you note or terms" maxLength={500} value={notes} onChangeText={setNotes} />
        </Field>
        <FormAlert message={error} />
        {/* Inside the form sheet, not beside it: iOS can only show a second sheet on top of the one that's open. */}
        <InvoicePreviewDialog page={preview} onClose={() => setPreview(null)} />
      </Dialog>
    </>
  );
}
