"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { AlertTriangle, Check, Copy, DatabaseBackup, FlaskConical, Heart, Mail, Laptop, Moon, RotateCcw, Save, Sparkles, Sun, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Label, Separator, Skeleton, Switch } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/shared/common";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataExportMenu, ImportDataButton } from "@/components/data/data-transfer";
import { AccountSection, DeleteAccountButton } from "@/components/settings/account-section";
import { PlanSection } from "@/components/billing/billing";
import { EncryptionSettings, useEncrypted } from "@/components/vault/vault-gate";
import { LegalLinks } from "@/components/legal/legal";
import { SITE } from "@/lib/site";
import { useUser } from "@/components/auth/user-context";
import { startDemo } from "@/components/layout/demo";
import { errorMessage } from "@/lib/api-client";
import { useCategories, useDataAction, useSaveSettings, useSettingsQuery } from "@/hooks/use-data";
import { FALLBACK_SETTINGS } from "@/hooks/use-settings";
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
  const [demoBusy, setDemoBusy] = useState(false);
  const isEmpty = categories.length === 0;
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
    <>
      {/* Save / Reset sit at the bottom of the Dashboard card (the settings they apply to). */}
      <PageHeader title="Settings" />

      {isLoading ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : (
        <div className="min-w-0 space-y-4 sm:space-y-5">
          <AccountSection />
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
          {/* Phones: one column in the order below. Large screens: two balanced columns (cards keep their own height). */}
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5 lg:flex-row lg:items-start">
            <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-5">
            <div className="order-2 min-w-0 lg:order-none">
            <SectionCard title="Regional" description="How amounts and dates are displayed throughout the app.">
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
            <div className="order-3 min-w-0 lg:order-none">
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
            <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-5">
            <div className="order-1 min-w-0 empty:hidden lg:order-none">
            <PlanSection />
            </div>
            <div className="order-2 min-w-0 empty:hidden lg:order-none">
            <EncryptionSettings />
            </div>
            <div className="order-4 min-w-0 lg:order-none">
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
          <Card className="overflow-hidden border-destructive/40">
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
      )}

      <SettingsFooter />

      <ConfirmDialog
        open={confirm === "sample"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Fill your account with sample data?"
        description="Your account is empty, so nothing is replaced. Sample categories, expenses and cash entries are added, and you can delete them later from this page."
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
    </>
  );
}

const FEEDBACK_EMAIL = SITE.email;

function SettingsFooter() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(FEEDBACK_EMAIL);
      setCopied(true);
      toast.success("Email address copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy. Press and hold the address to copy it.");
    }
  };
  return (
    <footer className="mt-10 border-t pt-6">
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 text-center">
        <div className="flex w-full items-center gap-3 rounded-xl border bg-card p-3.5 text-left shadow-sm">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Mail className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Feedback or any issue?</p>
            <a href={`mailto:${FEEDBACK_EMAIL}?subject=Totalio%20feedback`} className="block break-all text-xs font-medium text-primary hover:underline">
              {FEEDBACK_EMAIL}
            </a>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={copy} aria-label="Copy email address" className="shrink-0 text-muted-foreground">
            {copied ? <Check className="text-success" /> : <Copy />}
          </Button>
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <LegalLinks className="pb-2" />
          <p>© Totalio {new Date().getFullYear()}. All rights reserved.</p>
          <p className="inline-flex items-center gap-1">
            Developed with full of love
            <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" aria-label="love" />
          </p>
        </div>
      </div>
    </footer>
  );
}
