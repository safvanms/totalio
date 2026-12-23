import * as React from "react";
import { Linking, Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams, useNavigation } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  ChevronRight,
  DatabaseBackup,
  Fingerprint,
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
  Sparkles,
  Sun,
  Trash2,
  type LucideIcon,
} from "lucide-react-native";
import { DATE_FORMATS, formatDateKey, PRESET_LABELS, todayKey } from "@/lib/dates";
import { CURRENCIES, formatMoney } from "@/lib/money";
import { SITE } from "@/lib/site";
import type { RangePreset, Settings } from "@/lib/types";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Icon, Select, Separator, Skeleton, Text, confirm, toast } from "~/components/ui";
import { Screen } from "~/components/layout/screen";
import { BrandLogo, BrandWordmark } from "~/components/shared/brand";
import { useBilling } from "~/hooks/use-billing";
import { useCategories, useDataAction, useSaveSettings, useSettingsQuery } from "~/hooks/use-data";
import { FALLBACK_SETTINGS } from "~/hooks/use-settings";
import { api, errorMessage } from "~/lib/api";
import { API_URL, APP_VERSION, BUILD, PAYMENTS } from "~/lib/config";
import { setThemePreference, useThemePreference, type ThemePreference } from "~/lib/theme-preference";
import { cn, pluralize } from "~/lib/utils";
import { useAuth, useUser } from "~/stores/auth-store";
import { useLock } from "~/stores/lock-store";
import { PlanSection } from "~/features/billing/billing-ui";
import { DataExportMenu, ImportDataButton } from "~/features/data/data-transfer";
import { StatementImportButton } from "~/features/data/statement-import-dialog";
import { AccountSection, Avatar, DeleteAccountButton } from "./account-section";
import { NotificationsSection, SecuritySection, ToggleRow } from "./device-sections";

/* The website's app/(app)/settings/page.tsx: a menu of sections; picking one shows only that section. */

const CHARTS: { key: keyof Settings["dashboard"]["visibleCharts"]; label: string }[] = [
  { key: "bars", label: "Expenses by category (top 4 + Others)" },
  { key: "donut", label: "Category share (donut) · similar to the bars above" },
  { key: "monthly", label: "Monthly expenses (bar)" },
  { key: "trend", label: "Spending trend (line)" },
  { key: "top", label: "Top spending categories · similar to the bars above" },
  { key: "cumulative", label: "Cumulative expenses (area)" },
  { key: "heatmap", label: "Expenses spent, day by day (last 22 weeks)" },
];

type SectionId = "account" | "plan" | "notifications" | "security" | "appearance" | "regional" | "dashboard" | "data" | "danger";
const SECTIONS: Record<SectionId, string> = {
  account: "Account",
  plan: "Plan",
  notifications: "Notifications",
  security: "Security",
  appearance: "Appearance",
  regional: "Regional",
  dashboard: "Dashboard",
  data: "Data",
  danger: "Danger zone",
};
/** The stack navigator's "beforeRemove" event (header back, Android back, swipe). */
type BeforeRemoveSource = { addListener(event: "beforeRemove", cb: (e: { preventDefault(): void }) => void): () => void };

const asSection = (v: unknown): SectionId | null => (typeof v === "string" && v in SECTIONS ? (v as SectionId) : null);

/**
 * The open section: starts from ?s=… (links such as "/settings?s=plan"); opening one
 * from the menu and going back (header back, Android back) returns to the menu.
 */
function useOpenSection() {
  const params = useLocalSearchParams<{ s?: string; highlight?: string }>();
  const navigation = useNavigation();
  const [section, setSection] = React.useState<SectionId | null>(() => asSection(params.s) ?? (params.highlight === "demo" ? "data" : null));
  const openedHere = React.useRef(false);
  React.useEffect(() => {
    const s = asSection(params.s);
    if (s) {
      setSection(s);
      openedHere.current = false;
    }
  }, [params.s]);
  React.useEffect(
    () =>
      (navigation as unknown as BeforeRemoveSource).addListener("beforeRemove", (e) => {
        if (!section || !openedHere.current) return;
        e.preventDefault();
        openedHere.current = false;
        setSection(null);
      }),
    [navigation, section],
  );
  const open = (id: SectionId) => {
    openedHere.current = true;
    setSection(id);
  };
  const close = () => {
    openedHere.current = false;
    setSection(null);
  };
  return { section, open, close };
}

function MenuRow({ icon, title, description, onPress, tone = "primary", first }: { icon: LucideIcon; title: string; description?: string; onPress: () => void; tone?: "primary" | "destructive"; first?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={cn("flex-row items-center gap-3 px-4 py-3.5 active:bg-accent/60", !first && "border-t border-border")}>
      <View className={cn("h-9 w-9 items-center justify-center rounded-xl", tone === "destructive" ? "bg-destructive/10" : "bg-primary/10")}>
        <Icon as={icon} size={18} className={tone === "destructive" ? "text-destructive" : "text-primary"} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className={cn("text-sm font-medium", tone === "destructive" && "text-destructive")}>{title}</Text>
        {description ? (
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {description}
          </Text>
        ) : null}
      </View>
      <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
    </Pressable>
  );
}

function SettingsMenu({ onOpen, draft }: { onOpen: (id: SectionId) => void; draft: Settings }) {
  const user = useUser();
  const { data: billing } = useBilling();
  const plan = billing?.billing;
  const theme = useThemePreference();
  const lock = useLock((s) => s.prefs.enabled);
  const showPlan = !user.isDemo && plan?.state !== "off";
  const planText = !plan
    ? "Your plan and payments"
    : plan.state === "paid"
      ? plan.tier === "business"
        ? "Totalio Business · active"
        : "General plan · active"
      : plan.state === "locked"
        ? PAYMENTS
          ? "Renew to keep adding entries"
          : "Plan inactive"
        : "Free trial";
  const themeText = theme === "light" ? "Light" : theme === "dark" ? "Dark" : "System";
  return (
    <View className="gap-4">
      <Card className="overflow-hidden">
        <Pressable accessibilityRole="button" onPress={() => onOpen("account")} className="flex-row items-center gap-3 p-4 active:bg-accent/60">
          <Avatar size={48} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-base font-semibold">
              {user.name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              {user.email}
            </Text>
          </View>
          <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
        </Pressable>
      </Card>
      <Card className="overflow-hidden">
        {showPlan && <MenuRow first icon={Sparkles} title="Plan" description={planText} onPress={() => onOpen("plan")} />}
        <MenuRow first={!showPlan} icon={Palette} title="Appearance" description={themeText} onPress={() => onOpen("appearance")} />
        <MenuRow icon={Globe} title="Regional" description={`${draft.currency} · ${formatDateKey(todayKey(), draft.dateFormat)}`} onPress={() => onOpen("regional")} />
        <MenuRow icon={LayoutDashboard} title="Dashboard" description="Default range and visible charts" onPress={() => onOpen("dashboard")} />
        <MenuRow icon={Bell} title="Notifications" description="Budget alerts, reminders and plan updates" onPress={() => onOpen("notifications")} />
        <MenuRow icon={Fingerprint} title="Security" description={lock ? "App lock on" : "App lock off"} onPress={() => onOpen("security")} />
        <MenuRow icon={DatabaseBackup} title="Data" description="Export, import, bank statements and demo" onPress={() => onOpen("data")} />
      </Card>
      <Card className="overflow-hidden border-destructive/40">
        <MenuRow first icon={AlertTriangle} title="Danger zone" description="Delete data or your account" tone="destructive" onPress={() => onOpen("danger")} />
      </Card>
    </View>
  );
}

function SectionCard({ title, description, children, footer }: { title: string; description: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="gap-5">{children}</CardContent>
      {footer}
    </Card>
  );
}

const THEMES: { v: ThemePreference; label: string; icon: LucideIcon }[] = [
  { v: "light", label: "Light", icon: Sun },
  { v: "dark", label: "Dark", icon: Moon },
  { v: "system", label: "System", icon: Laptop },
];

function AppearanceSection() {
  const theme = useThemePreference();
  return (
    <SectionCard title="Appearance" description="Theme applies instantly and is remembered on this device.">
      <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel="Theme">
        {THEMES.map((o) => {
          const active = theme === o.v;
          return (
            <Pressable
              key={o.v}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => setThemePreference(o.v)}
              className={cn("flex-1 items-center gap-2 rounded-xl border border-border p-3 active:bg-accent/50", active && "border-primary bg-primary/5")}
            >
              <Icon as={o.icon} size={20} className={active ? "text-primary" : "text-foreground"} />
              <Text className={cn("text-sm font-medium", active && "text-primary")}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SectionCard>
  );
}

function DataSection({ spotlight }: { spotlight: boolean }) {
  const user = useUser();
  const startDemo = useAuth((s) => s.startDemo);
  const action = useDataAction();
  const { data: categories = [] } = useCategories();
  const [demoBusy, setDemoBusy] = React.useState(false);
  const isEmpty = categories.every((c) => c.type === "NORMAL" && c.expenseCount === 0);
  return (
    <SectionCard title="Data" description="Export, import, back up or reset your data.">
      <View className="rounded-xl border border-border p-4">
        <View className="flex-row gap-3">
          <Icon as={DatabaseBackup} size={20} className="mt-0.5 text-primary" />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-medium">Export &amp; import</Text>
            <Text className="text-xs text-muted-foreground">
              Export everything (categories, formulas, expenses and settings) as CSV, Excel or JSON. Import the file at any time to restore it exactly, or to merge it with your
              current data.
            </Text>
            <View className="mt-3 flex-row flex-wrap gap-2">
              <DataExportMenu />
              <ImportDataButton />
            </View>
          </View>
        </View>
      </View>
      <View className="rounded-xl border border-border p-4">
        <View className="flex-row gap-3">
          <Icon as={Landmark} size={20} className="mt-0.5 text-primary" />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-medium">Bank statement</Text>
            <Text className="text-xs text-muted-foreground">
              Upload a statement (PDF, Excel or CSV) to add its last 13 months in one go: debits as expenses, credits as money added to the bank. CSV files are read on this
              phone; PDF and Excel files are read securely by Totalio and never stored. You check every row before saving.
            </Text>
            <View className="mt-3 flex-row flex-wrap gap-2">
              <StatementImportButton />
            </View>
          </View>
        </View>
      </View>
      <View className={cn("rounded-xl border border-border p-4", spotlight && "border-violet-500 bg-violet-500/5")}>
        {spotlight && (
          <View className="absolute -top-2.5 right-3 rounded-full bg-violet-600 px-2 py-0.5">
            <Text className="text-[11px] font-semibold text-white">Start here</Text>
          </View>
        )}
        <View className="flex-row gap-3">
          <Icon as={FlaskConical} size={20} className="mt-0.5 text-violet-600 dark:text-violet-400" />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-medium">Try the demo</Text>
            <Text className="text-xs text-muted-foreground">
              {user.isDemo
                ? "You're in the demo right now. Use “Exit demo” in the banner to go back to your own data."
                : "Explore Totalio with realistic sample data in a separate, temporary demo account. Your own data is never touched, and the demo is deleted when you exit."}
            </Text>
            {!user.isDemo && (
              <View className="mt-3 flex-row flex-wrap gap-2">
                <Button
                  variant={spotlight ? "default" : "outline"}
                  size="sm"
                  loading={demoBusy}
                  icon={demoBusy ? undefined : FlaskConical}
                  onPress={async () => {
                    setDemoBusy(true);
                    try {
                      await startDemo();
                      router.replace("/dashboard");
                    } catch (e) {
                      toast.error(errorMessage(e));
                      setDemoBusy(false);
                    }
                  }}
                >
                  Try the demo
                </Button>
                {isEmpty && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Sparkles}
                    loading={action.isPending}
                    onPress={async () => {
                      const ok = await confirm({
                        title: "Fill your account with sample data?",
                        message:
                          "Your account has no expenses yet. Its current categories and any money or loan entries are replaced with sample categories, expenses and cash entries, which you can delete later from this page.",
                        confirmLabel: "Add sample data",
                      });
                      if (!ok) return;
                      const r = await action.mutateAsync({ action: "sample" }).catch(() => null);
                      if (r) toast.success(`Loaded ${r.categories} categories and ${r.expenses} expenses`);
                    }}
                  >
                    Fill my empty account with samples
                  </Button>
                )}
              </View>
            )}
          </View>
        </View>
      </View>
    </SectionCard>
  );
}

function DangerSection() {
  const action = useDataAction();
  const { data: categories = [] } = useCategories();
  return (
    <Card className="overflow-hidden border-destructive/40">
      <CardHeader>
        <View className="flex-row items-center gap-2">
          <Icon as={AlertTriangle} size={16} className="text-destructive" />
          <Text className="text-[15px] font-semibold tracking-tight text-destructive">Danger zone</Text>
        </View>
        <CardDescription>These can&apos;t be undone. Export a backup first if you might need your data.</CardDescription>
      </CardHeader>
      <View className="gap-3 px-4 py-4">
        <View>
          <Text className="text-sm font-medium">Delete all data</Text>
          <Text className="text-xs text-muted-foreground">
            Permanently deletes your {pluralize(categories.length, "category", "categories")}, every expense and all cash entries. Your account and settings are kept.
          </Text>
        </View>
        <Button
          variant="destructive"
          size="sm"
          icon={Trash2}
          className="self-start"
          loading={action.isPending}
          onPress={async () => {
            const ok = await confirm({
              title: "Delete all data?",
              message: "Every category, formula, expense and cash entry will be permanently deleted. Settings are kept. This can't be undone.",
              confirmLabel: "Delete everything",
              destructive: true,
            });
            if (!ok) return;
            const r = await action.mutateAsync({ action: "clear" }).catch(() => null);
            if (!r) return;
            toast.success("All your data has been deleted");
            router.replace("/dashboard");
          }}
        >
          Delete all data
        </Button>
      </View>
      <View className="gap-3 border-t border-border px-4 py-4">
        <View>
          <Text className="text-sm font-medium">Delete account</Text>
          <Text className="text-xs text-muted-foreground">Permanently removes your account and all of its data.</Text>
        </View>
        <DeleteAccountButton />
      </View>
    </Card>
  );
}

export function SettingsScreen() {
  const { data, isLoading } = useSettingsQuery();
  const save = useSaveSettings();
  const [draft, setDraft] = React.useState<Settings>(FALLBACK_SETTINGS);
  const params = useLocalSearchParams<{ highlight?: string }>();
  const { section, open, close } = useOpenSection();
  const [spotlight, setSpotlight] = React.useState(params.highlight === "demo");
  React.useEffect(() => {
    if (!spotlight) return;
    const off = setTimeout(() => setSpotlight(false), 12_000);
    return () => clearTimeout(off);
  }, [spotlight]);

  React.useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  const dirty = !!data && JSON.stringify(draft) !== JSON.stringify(data);
  const setDash = (patch: Partial<Settings["dashboard"]>) => setDraft((d) => ({ ...d, dashboard: { ...d.dashboard, ...patch } }));

  const saveBar = (
    <View className="flex-row items-center justify-end gap-2 border-t border-border bg-muted/30 px-4 py-4">
      {dirty && (
        <Button variant="ghost" icon={RotateCcw} className="flex-1" onPress={() => data && setDraft(data)}>
          Reset
        </Button>
      )}
      <Button icon={Save} className="flex-1" disabled={!dirty} loading={save.isPending} onPress={() => save.mutate(draft)}>
        Save changes
      </Button>
    </View>
  );

  return (
    <Screen tabs={false}>
      <Stack.Screen options={{ title: section ? SECTIONS[section] : "Settings" }} />
      {section && (
        <Pressable onPress={close} hitSlop={8} className="-ml-1 mb-3 flex-row items-center gap-1 self-start">
          <Icon as={ChevronRight} size={16} className="text-muted-foreground" style={{ transform: [{ rotate: "180deg" }] }} />
          <Text className="text-sm font-medium text-muted-foreground">Settings</Text>
        </Pressable>
      )}

      {isLoading && !data ? (
        <View className="gap-4">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </View>
      ) : !section ? (
        <SettingsMenu onOpen={open} draft={draft} />
      ) : section === "account" ? (
        <AccountSection />
      ) : section === "plan" ? (
        <PlanSection />
      ) : section === "notifications" ? (
        <NotificationsSection />
      ) : section === "security" ? (
        <SecuritySection />
      ) : section === "appearance" ? (
        <AppearanceSection />
      ) : section === "regional" ? (
        <SectionCard title="Regional" description="How amounts and dates are displayed throughout the app." footer={saveBar}>
          <Field label="Currency" hint={`Preview: ${formatMoney(123456.78, draft.currency)}`}>
            <Select
              value={draft.currency}
              onChange={(currency) => setDraft((d) => ({ ...d, currency }))}
              title="Currency"
              options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.name} (${c.symbol})`, left: <Text className="w-10 font-mono text-xs text-muted-foreground">{c.code}</Text> }))}
            />
          </Field>
          <Field label="Date format" hint={`Today: ${formatDateKey(todayKey(), draft.dateFormat)}`}>
            <Select
              value={draft.dateFormat}
              onChange={(dateFormat) => setDraft((d) => ({ ...d, dateFormat }))}
              title="Date format"
              options={DATE_FORMATS.map((f) => ({ value: f.value, label: f.example, description: f.value }))}
            />
          </Field>
        </SectionCard>
      ) : section === "dashboard" ? (
        <SectionCard title="Dashboard" description="Choose what the dashboard shows by default." footer={saveBar}>
          <Field label="Default date range">
            <Select
              value={draft.dashboard.defaultRange}
              onChange={(v) => setDash({ defaultRange: v as RangePreset })}
              title="Default date range"
              options={(["prev_month", "today", "week", "month", "year", "all"] as RangePreset[]).map((p) => ({ value: p, label: PRESET_LABELS[p] }))}
            />
          </Field>
          <Field label="Week starts on">
            <Select
              value={String(draft.dashboard.weekStartsOn)}
              onChange={(v) => setDash({ weekStartsOn: Number(v) as 0 | 1 })}
              title="Week starts on"
              options={[
                { value: "1", label: "Monday" },
                { value: "0", label: "Sunday" },
              ]}
            />
          </Field>
          <Separator />
          <ToggleRow
            label="Show calculated categories"
            description="List formula-based categories on the dashboard"
            checked={draft.dashboard.showCalculatedOnDashboard}
            onChange={(v) => setDash({ showCalculatedOnDashboard: v })}
          />
          <Separator />
          <Text className="text-sm font-medium">Visible charts</Text>
          <View className="gap-3.5">
            {CHARTS.map((c) => (
              <ToggleRow
                key={c.key}
                label={c.label}
                checked={draft.dashboard.visibleCharts[c.key]}
                onChange={(v) => setDash({ visibleCharts: { ...draft.dashboard.visibleCharts, [c.key]: v } })}
              />
            ))}
          </View>
        </SectionCard>
      ) : section === "data" ? (
        <DataSection spotlight={spotlight} />
      ) : (
        <DangerSection />
      )}

      {!section && <SettingsFooter />}
    </Screen>
  );
}

/** Settings footer: brand, user guide, policy links, copyright, support and the app version. */
function SettingsFooter() {
  const { data: guide } = useQuery({ queryKey: ["user-guide"], queryFn: () => api<{ url: string } | null>("/api/user-guide/info"), staleTime: 3_600_000 });
  return (
    <View className="mt-10 border-t border-border pt-6">
      <View className="items-center gap-1.5">
        <View className="flex-row items-center gap-2">
          <BrandLogo size={24} />
          <BrandWordmark />
        </View>
        <Text className="text-center text-xs text-muted-foreground">Personal and business expense tracker and money manager, Privacy by design.</Text>
      </View>
      {guide?.url ? (
        <Button
          variant="outline"
          size="sm"
          icon={BookOpen}
          className="mt-4 self-center"
          onPress={() => void WebBrowser.openBrowserAsync(guide.url.startsWith("http") ? guide.url : `${API_URL}${guide.url}`).catch(() => {})}
        >
          User guide
        </Button>
      ) : null}
      <View className="mt-5 items-center gap-1.5 border-t border-border pt-4">
        <Text className="text-xs text-muted-foreground">© Totalio {new Date().getFullYear()}. All rights reserved.</Text>
        <Pressable onPress={() => void Linking.openURL(`mailto:${SITE.email}?subject=Totalio%20feedback`).catch(() => {})} hitSlop={6}>
          <Text className="text-xs font-medium text-primary">Feedback: {SITE.email}</Text>
        </Pressable>
        <View className="flex-row items-center gap-1">
          <Text className="text-xs text-muted-foreground">Developed with full of love</Text>
          <Icon as={Heart} size={14} className="text-rose-500" fill="#f43f5e" />
        </View>
        <Text className="text-[11px] text-muted-foreground/80">
          Version {APP_VERSION} ({BUILD})
        </Text>
      </View>
    </View>
  );
}
