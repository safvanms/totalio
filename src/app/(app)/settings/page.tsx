"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  DatabaseBackup,
  FlaskConical,
  Globe,
  Heart,
  Landmark,
  LayoutDashboard,
  Laptop,
  Moon,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Label, Separator, Skeleton, Switch } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/shared/common";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataExportMenu, ImportDataButton } from "@/components/data/data-transfer";
import { StatementImportButton } from "@/components/data/statement-import";
import { AccountSection, DeleteAccountButton } from "@/components/settings/account-section";
import { PlanSection, useBilling } from "@/components/billing/billing";
import { EncryptionSettings, useEncrypted } from "@/components/vault/vault-gate";
import { LegalLinks } from "@/components/legal/legal";
import { BrandLogo, BrandWordmark } from "@/components/shared/brand-logo";
import { SITE } from "@/lib/site";
import { initials, useUser } from "@/components/auth/user-context";
import { useVaultStore } from "@/stores/vault-store";
import { startDemo } from "@/components/layout/demo";
import { errorMessage } from "@/lib/api-client";
import { useCategories, useDataAction, useSaveSettings, useSettingsQuery } from "@/hooks/use-data";
import { FALLBACK_SETTINGS } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import { DATE_FORMATS, formatDateKey, PRESET_LABELS, todayKey } from "@/lib/dates";
import { CURRENCIES, formatMoney } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";
import type { RangePreset, Settings } from "@/lib/types";

const CHARTS: { key: keyof Settings["dashboard"]["visibleCharts"]; label: string }[] = [
  { key: "bars", label: "Expenses by category (top 4 + Others)" },
  { key: "donut", label: "Category share (donut) · similar to the bars above" },
  { key: "monthly", label: "Monthly expenses (bar)" },
  { key: "trend", label: "Spending trend (line)" },
  { key: "top", label: "Top spending categories · similar to the bars above" },
  { key: "cumulative", label: "Cumulative expenses (area)" },
  { key: "heatmap", label: "Expenses spent, day by day (last 22 weeks)" },
];

function SectionCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
      {footer}
    </Card>
  );
}

/* Settings is a menu of sections; picking one shows only that section, like a mobile app. -------------- */

type SectionId = "account" | "plan" | "encryption" | "appearance" | "regional" | "dashboard" | "data" | "danger";
const SECTION_IDS: SectionId[] = ["account", "plan", "encryption", "appearance", "regional", "dashboard", "data", "danger"];
const asSection = (v: string | null | undefined): SectionId | null => (SECTION_IDS.includes(v as SectionId) ? (v as SectionId) : null);

/**
 * The open section lives only in ?s=… (read through Next's search params), so
 * the back button returns to the menu and any link to plain /settings, such as
 * the user menu's "Settings", always shows the full list again.
 */
function useOpenSection() {
  const params = useSearchParams();
  const section = asSection(params.get("s"));

  // Old links (#account, #plan, #demo, ?highlight=demo, ?linked=…, ?oauth_error=…) are rewritten to ?s=…
  useEffect(() => {
    const normalize = () => {
      const now = new URLSearchParams(window.location.search);
      if (asSection(now.get("s"))) return;
      const hash = window.location.hash.slice(1);
      const target = hash === "demo" || now.get("highlight") === "demo" ? "data" : now.has("linked") || now.has("oauth_error") ? "account" : asSection(hash);
      if (!target) return;
      now.set("s", target);
      window.history.replaceState(window.history.state, "", `/settings?${now.toString()}`);
    };
    normalize();
    window.addEventListener("hashchange", normalize);
    return () => window.removeEventListener("hashchange", normalize);
  }, [params]);

  // Opened from the menu here: closing goes back (so the back button and "close" agree).
  // Arrived straight on a section (a link to ?s=…): closing replaces, so it never leaves Settings.
  const openedHere = useRef(false);
  const open = (id: SectionId) => {
    window.history.pushState(null, "", `/settings?s=${id}`);
    openedHere.current = true;
    window.scrollTo({ top: 0 });
  };
  const close = () => {
    if (openedHere.current) window.history.back();
    else window.history.replaceState(null, "", "/settings");
    openedHere.current = false;
    window.scrollTo({ top: 0 });
  };
  // Leaving the section any other way (user menu, back button) resets it.
  useEffect(() => {
    if (!section) openedHere.current = false;
  }, [section]);
  return { section, open, close };
}

function MenuRow({
  icon: Icon,
  title,
  description,
  onClick,
  tone = "primary",
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  onClick: () => void;
  tone?: "primary" | "destructive";
}) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors active:bg-accent/60">
      <span
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
          tone === "destructive" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm font-medium", tone === "destructive" && "text-destructive")}>{title}</span>
        {description && <span className="block truncate text-xs text-muted-foreground">{description}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function SettingsMenu({ onOpen, draft }: { onOpen: (id: SectionId) => void; draft: Settings }) {
  const user = useUser();
  const { data: billing } = useBilling();
  const plan = billing?.billing;
  const encrypted = useEncrypted();
  const vaultMeta = useVaultStore((s) => s.meta);
  const { theme } = useTheme();
  const showPlan = !user.isDemo && plan?.state !== "off";
  const planText = !plan
    ? "Your plan and payments"
    : plan.state === "paid"
      ? plan.tier === "business"
        ? "Totalio Business · active"
        : "General plan · active"
      : plan.state === "locked"
        ? "Renew to keep adding entries"
        : "Free trial";
  const themeText = theme === "light" ? "Light" : theme === "dark" ? "Dark" : "System";
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <button type="button" onClick={() => onOpen("account")} className="flex w-full items-center gap-3 p-4 text-left transition-colors active:bg-accent/60">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-semibold text-white">
            {initials(user.name, user.email)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold">{user.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </Card>
      <Card className="divide-y overflow-hidden">
        {showPlan && <MenuRow icon={Sparkles} title="Plan" description={planText} onClick={() => onOpen("plan")} />}
        {encrypted && vaultMeta && <MenuRow icon={ShieldCheck} title="End-to-end encryption" description="On · passphrase and recovery key" onClick={() => onOpen("encryption")} />}
        <MenuRow icon={Palette} title="Appearance" description={themeText} onClick={() => onOpen("appearance")} />
        <MenuRow icon={Globe} title="Regional" description={`${draft.currency} · ${formatDateKey(todayKey(), draft.dateFormat)}`} onClick={() => onOpen("regional")} />
        <MenuRow icon={LayoutDashboard} title="Dashboard" description="Default range and visible charts" onClick={() => onOpen("dashboard")} />
        <MenuRow icon={DatabaseBackup} title="Data" description="Export, import, bank statements and demo" onClick={() => onOpen("data")} />
      </Card>
      <Card className="overflow-hidden border-destructive/40">
        <MenuRow icon={AlertTriangle} title="Danger zone" description="Delete data or your account" tone="destructive" onClick={() => onOpen("danger")} />
      </Card>
    </div>
  );
}

function ToggleRow({ id, label, description, checked, onChange }: { id: string; label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{description}</span>}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export default function SettingsPage() {
  const encrypted = useEncrypted();
  const { data, isLoading } = useSettingsQuery();
  const save = useSaveSettings();
  const action = useDataAction();
  const router = useRouter();
  const { data: categories = [] } = useCategories();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState<Settings>(FALLBACK_SETTINGS);
  const [confirm, setConfirm] = useState<null | "sample" | "clear">(null);
  const user = useUser();
  const { section, open: openSection, close: closeSection } = useOpenSection();
  // Settings opens as a menu; only the section picked from it is shown.
  const only = (id: SectionId) => cn(section !== id && "hidden");
  const [demoBusy, setDemoBusy] = useState(false);
  // New accounts start with a few starter categories: still "empty" until something is added to them.
  const isEmpty = categories.every((c) => c.type === "NORMAL" && c.expenseCount === 0);
  // Arriving from the welcome prompt ("Take a demo"): spotlight the demo box for a while.
  const [spotlight, setSpotlight] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("highlight") !== "demo") return;
    setSpotlight(true);
    const scroll = window.setTimeout(() => document.getElementById("demo")?.scrollIntoView({ behavior: "smooth", block: "center" }), 350);
    const off = window.setTimeout(() => setSpotlight(false), 12_000);
    return () => {
      window.clearTimeout(scroll);
      window.clearTimeout(off);
    };
  }, [isLoading]);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  const dirty = !!data && JSON.stringify(draft) !== JSON.stringify(data);
  const setDash = (patch: Partial<Settings["dashboard"]>) => setDraft((d) => ({ ...d, dashboard: { ...d.dashboard, ...patch } }));

  const saveButtons = (
    <>
      {dirty && (
        <Button variant="ghost" onClick={() => data && setDraft(data)}>
          <RotateCcw /> Reset
        </Button>
      )}
      <Button onClick={() => save.mutate(draft)} disabled={!dirty} loading={save.isPending}>
        <Save /> Save changes
      </Button>
    </>
  );

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* Menu and sections share one readable width on every screen. */}
      <div className={cn(section && "hidden")}>
        <PageHeader title="Settings" />
      </div>
      {section && (
        <Button variant="ghost" size="sm" onClick={closeSection} className="-ml-2 mb-3 text-muted-foreground">
          <ChevronLeft /> Settings
        </Button>
      )}

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : (
        <>
        {!section && <SettingsMenu onOpen={openSection} draft={draft} />}
        <div className={cn("min-w-0 space-y-4 sm:space-y-5", !section && "hidden")}>
          <div className={only("account")}>
            <AccountSection />
          </div>
          <div className={only("appearance")}>
          <SectionCard title="Appearance" description="Theme applies instantly and is remembered on this device.">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
              {(
                [
                  { v: "light", label: "Light", icon: Sun },
                  { v: "dark", label: "Dark", icon: Moon },
                  { v: "system", label: "System", icon: Laptop },
                ] as const
              ).map((o) => {
                const active = mounted && theme === o.v;
                return (
                  <button
                    key={o.v}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTheme(o.v)}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-xl border p-3 text-sm font-medium transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4",
                      active && "border-primary bg-primary/5 text-primary ring-1 ring-primary",
                    )}
                  >
                    <o.icon className="h-5 w-5" />
                    {o.label}
                  </button>
                );
              })}
            </div>
          </SectionCard>
          </div>
          {/* One section is shown at a time, so a single column is enough. */}
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <div className="contents">
            <div className={cn("order-2 min-w-0 lg:order-none", only("regional"))}>
            <SectionCard
              title="Regional"
              description="How amounts and dates are displayed throughout the app."
              footer={
                // Regional is shown on its own, so it needs its own Save.
                <div className="flex items-center justify-end gap-2 border-t bg-muted/30 px-5 py-4 max-md:[&>*]:flex-1">{saveButtons}</div>
              }
            >
              <Field label="Currency" htmlFor="currency" hint={`Preview: ${formatMoney(123456.78, draft.currency)}`}>
                <Select value={draft.currency} onValueChange={(currency) => setDraft((d) => ({ ...d, currency }))}>
                  <SelectTrigger id="currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        <span className="w-10 font-mono text-xs text-muted-foreground">{c.code}</span> {c.name} ({c.symbol})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Date format" htmlFor="datefmt" hint={`Today: ${formatDateKey(todayKey(), draft.dateFormat)}`}>
                <Select value={draft.dateFormat} onValueChange={(dateFormat) => setDraft((d) => ({ ...d, dateFormat }))}>
                  <SelectTrigger id="datefmt">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_FORMATS.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.example} <span className="text-xs text-muted-foreground">({f.value})</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </SectionCard>
            </div>
            <div className={cn("order-3 min-w-0 lg:order-none", only("dashboard"))}>
            <SectionCard
              title="Dashboard"
              description="Choose what the dashboard shows by default."
              footer={
                <div className="flex items-center justify-end gap-2 border-t bg-muted/30 px-5 py-4 max-md:[&>*]:flex-1">{saveButtons}</div>
              }
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Default date range" htmlFor="defrange">
                  <Select value={draft.dashboard.defaultRange} onValueChange={(v) => setDash({ defaultRange: v as RangePreset })}>
                    <SelectTrigger id="defrange">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["prev_month", "today", "week", "month", "year", "all"] as RangePreset[]).map((p) => (
                        <SelectItem key={p} value={p}>
                          {PRESET_LABELS[p]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Week starts on" htmlFor="weekstart">
                  <Select value={String(draft.dashboard.weekStartsOn)} onValueChange={(v) => setDash({ weekStartsOn: Number(v) as 0 | 1 })}>
                    <SelectTrigger id="weekstart">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">Monday</SelectItem>
                      <SelectItem value="0">Sunday</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Separator />
              <ToggleRow
                id="show-calc"
                label="Show calculated categories"
                description="List formula-based categories on the dashboard"
                checked={draft.dashboard.showCalculatedOnDashboard}
                onChange={(v) => setDash({ showCalculatedOnDashboard: v })}
              />
              <Separator />
              <p className="text-sm font-medium">Visible charts</p>
              <div className="space-y-3.5">
                {CHARTS.map((c) => (
                  <ToggleRow
                    key={c.key}
                    id={`chart-${c.key}`}
                    label={c.label}
                    checked={draft.dashboard.visibleCharts[c.key]}
                    onChange={(v) => setDash({ visibleCharts: { ...draft.dashboard.visibleCharts, [c.key]: v } })}
                  />
                ))}
              </div>
            </SectionCard>
            </div>
            </div>
            <div className="contents">
            <div className={cn("order-1 min-w-0 empty:hidden lg:order-none", only("plan"))}>
            <PlanSection />
            </div>
            <div className={cn("order-2 min-w-0 empty:hidden lg:order-none", only("encryption"))}>
            <EncryptionSettings />
            </div>
            <div className={cn("order-4 min-w-0 lg:order-none", only("data"))}>
            <SectionCard title="Data" description="Export, import, back up or reset your data.">
              <div className="rounded-xl border p-4">
                <div className="flex gap-3">
                  <DatabaseBackup className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Export & import</p>
                    <p className="text-xs text-muted-foreground">
                      Export everything (categories, formulas, expenses and settings) as CSV, Excel or JSON. Import the file at any time to restore it
                      exactly, or to merge it with your current data.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <DataExportMenu />
                      <ImportDataButton />
                    </div>
                  </div>
                </div>
              </div>
              <div className="rounded-xl border p-4">
                <div className="flex gap-3">
                  <Landmark className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Bank statement</p>
                    <p className="text-xs text-muted-foreground">
                      Upload a statement (PDF, Excel or CSV) to add its last 13 months in one go: debits as expenses, credits as money added to the bank. It&apos;s read on
                      your device and you check every row before saving.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <StatementImportButton />
                    </div>
                  </div>
                </div>
              </div>
              <div
                id="demo"
                className={cn(
                  "relative scroll-mt-24 rounded-xl border p-4 transition-[box-shadow,background-color,border-color] duration-500",
                  spotlight && "border-violet-500 bg-violet-500/[0.06] shadow-[0_0_0_4px_rgba(139,92,246,0.18),0_12px_32px_-8px_rgba(139,92,246,0.45)]",
                )}
              >
                {spotlight && (
                  <span className="absolute -top-2.5 right-3 flex items-center gap-1 rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
                    </span>
                    Start here
                  </span>
                )}
                <div className="flex gap-3">
                  <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Try the demo</p>
                    <p className="text-xs text-muted-foreground">
                      {user.isDemo
                        ? "You're in the demo right now. Use “Exit demo” in the banner to go back to your own data."
                        : "Explore Totalio with realistic sample data in a separate, temporary demo account. Your own data is never touched, and the demo is deleted when you exit."}
                    </p>
                    {!user.isDemo && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          variant={spotlight ? "default" : "outline"}
                          size="sm"
                          loading={demoBusy}
                          onClick={async () => {
                            setDemoBusy(true);
                            try {
                              await startDemo();
                            } catch (e) {
                              toast.error(errorMessage(e));
                              setDemoBusy(false);
                            }
                          }}
                        >
                          {!demoBusy && <FlaskConical />} Try the demo
                        </Button>
                        {isEmpty && !encrypted && (
                          <Button variant="ghost" size="sm" onClick={() => setConfirm("sample")}>
                            <Sparkles /> Fill my empty account with samples
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </SectionCard>
            </div>
            </div>
          </div>
          {/* Irreversible actions, always last */}
          <Card className={cn("overflow-hidden border-destructive/40", only("danger"))}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" /> Danger zone
              </CardTitle>
              <CardDescription>These can&apos;t be undone. Export a backup first if you might need your data.</CardDescription>
            </CardHeader>
            <CardContent className="divide-y p-0 sm:p-0">
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Delete all data</p>
                  <p className="text-xs text-muted-foreground">
                    Permanently deletes your {pluralize(categories.length, "category", "categories")}, every expense and all cash entries. Your account and
                    settings are kept.
                  </p>
                </div>
                <Button variant="destructive" size="sm" className="shrink-0 self-start sm:self-auto" onClick={() => setConfirm("clear")}>
                  <Trash2 /> Delete all data
                </Button>
              </div>
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Delete account</p>
                  <p className="text-xs text-muted-foreground">Permanently removes your account and all of its data.</p>
                </div>
                <div className="shrink-0">
                  <DeleteAccountButton />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
        </>
      )}

      <div className={cn(section && "hidden")}>
        <SettingsFooter />
      </div>

      <ConfirmDialog
        open={confirm === "sample"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Fill your account with sample data?"
        description="Your account has no expenses yet. Its current categories and any money or loan entries are replaced with sample categories, expenses and cash entries, which you can delete later from this page."
        destructive={false}
        confirmLabel="Add sample data"
        loading={action.isPending}
        onConfirm={async () => {
          const r = await action.mutateAsync({ action: "sample" });
          toast.success(`Loaded ${r.categories} categories and ${r.expenses} expenses`);
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={confirm === "clear"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete all data?"
        description="Every category, formula, expense and cash entry will be permanently deleted. Settings are kept. This can't be undone."
        confirmLabel="Delete everything"
        loading={action.isPending}
        onConfirm={async () => {
          await action.mutateAsync({ action: "clear" });
          setConfirm(null);
          router.push("/data-deleted");
        }}
      />
    </div>
  );
}

/** Settings footer: brand, policy links, then copyright and support on one line. */
function SettingsFooter() {
  const t = useTerms();
  return (
    <footer className="mt-10 border-t pt-6 text-xs text-muted-foreground">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <span className="flex items-center gap-2 text-sm text-foreground">
          <BrandLogo className="h-6 w-6 rounded-md" />
          <BrandWordmark />
        </span>
        <p>Personal and business expense tracker and money manager.</p>
        <p className="font-medium text-foreground/80">{t.business ? "Privacy by Design" : "Your Money Only Yours"}</p>
      </div>
      <LegalLinks className="mt-4" />
      <div className="mt-5 flex flex-col items-center gap-1.5 border-t pt-4 text-center sm:flex-row sm:justify-between sm:text-left">
        <p>© Totalio {new Date().getFullYear()}. All rights reserved.</p>
        <a href={`mailto:${SITE.email}?subject=Totalio%20feedback`} className="font-medium text-primary underline-offset-4 hover:underline">
          Feedback: {SITE.email}
        </a>
        <p className="inline-flex items-center gap-1">
          Developed with full of love
          <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" aria-label="love" />
        </p>
      </div>
    </footer>
  );
}
