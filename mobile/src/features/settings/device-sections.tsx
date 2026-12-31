import * as React from "react";
import { AppState, Linking, Platform, View } from "react-native";
import * as Notifications from "expo-notifications";
import * as LocalAuthentication from "expo-local-authentication";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { BellRing, Fingerprint } from "lucide-react-native";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Dialog, Icon, Select, Separator, Switch, Text, toast } from "~/components/ui";
import { getNotificationPrefs, registerForPush, saveNotificationPrefs, type NotificationPrefs } from "~/lib/notifications";
import { useTheme } from "~/lib/theme";
import { rescheduleEmiReminders } from "~/features/emis/emi-notifications";
import { rescheduleMoneyReminders } from "~/features/reminders/money-reminders";
import { useIsBusiness } from "~/hooks/use-terms";
import { biometricSupport, useLock } from "~/stores/lock-store";
import { getWidgetPrefs, setWidgetPrefs } from "~/widgets";
import { widgetPrefsChanged } from "~/widgets/use-widget-sync";

/* Phone-only settings (the website has no equivalent): notifications and the app lock. */

export function ToggleRow({ label, description, checked, onChange, disabled }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View className="flex-row items-center justify-between gap-4">
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-medium">{label}</Text>
        {description ? <Text className="mt-0.5 text-xs text-muted-foreground">{description}</Text> : null}
      </View>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} accessibilityLabel={label} />
    </View>
  );
}

const timeText = (t: { hour: number; minute: number }) => new Date(2000, 0, 1, t.hour, t.minute).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function usePermission() {
  const [granted, setGranted] = React.useState<boolean | null>(null);
  const check = React.useCallback(async () => {
    const p = await Notifications.getPermissionsAsync().catch(() => null);
    setGranted(!!p && (p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL));
  }, []);
  React.useEffect(() => {
    void check();
    // Coming back from the system settings: read it again.
    const sub = AppState.addEventListener("change", (s) => s === "active" && void check());
    return () => sub.remove();
  }, [check]);
  return { granted, check };
}

function GroupLabel({ children }: { children: string }) {
  return <Text className="-mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</Text>;
}

export function NotificationsSection() {
  const [prefs, setPrefs] = React.useState<NotificationPrefs>(getNotificationPrefs);
  const { granted, check } = usePermission();
  const { dark } = useTheme();
  const [iosPicker, setIosPicker] = React.useState<Date | null>(null);
  const business = useIsBusiness();

  const update = async (patch: Partial<NotificationPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      await saveNotificationPrefs(next);
      if (patch.emi !== undefined) await rescheduleEmiReminders();
      if (patch.savings !== undefined || patch.loans !== undefined) await rescheduleMoneyReminders();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the notification settings.");
    }
  };

  const enable = async () => {
    const ok = await registerForPush(true);
    await check();
    void rescheduleEmiReminders();
    void rescheduleMoneyReminders();
    if (!ok) {
      const p = await Notifications.getPermissionsAsync().catch(() => null);
      if (p && !p.granted && !p.canAskAgain) void Linking.openSettings();
      else if (!p?.granted) toast.error("Notifications are turned off for Totalio.");
    }
  };

  const pickTime = () => {
    const at = prefs.daily ?? { hour: 21, minute: 0 };
    const value = new Date(2000, 0, 1, at.hour, at.minute);
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        mode: "time",
        value,
        onChange: (e, d) => {
          if (e.type === "set" && d) void update({ daily: { hour: d.getHours(), minute: d.getMinutes() } });
        },
      });
    } else setIosPicker(value);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Choose what Totalio tells you about on this phone.</CardDescription>
      </CardHeader>
      <CardContent className="gap-5">
        {granted === false && (
          <View className="flex-row items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
            <Icon as={BellRing} size={18} className="mt-0.5 text-warning" />
            <View className="flex-1 gap-2">
              <Text className="text-sm">Notifications are off for Totalio on this phone.</Text>
              <Button size="sm" className="self-start" onPress={enable}>
                Turn on notifications
              </Button>
            </View>
          </View>
        )}
        <GroupLabel>Alerts</GroupLabel>
        <ToggleRow label="Budget alerts" description="When spending reaches a budget's alert level or goes over it" checked={prefs.budget} onChange={(v) => update({ budget: v })} />
        <ToggleRow label="Plan & payments" description="Payment receipts and reminders before your plan ends" checked={prefs.plan} onChange={(v) => update({ plan: v })} />
        <ToggleRow label="Account" description="Important changes to your account" checked={prefs.account} onChange={(v) => update({ account: v })} />
        <Separator />
        <GroupLabel>Summaries</GroupLabel>
        <ToggleRow
          label="Weekly & monthly summary"
          description="Sunday evening: how your week went. On the 1st: last month at a glance"
          checked={prefs.summary}
          onChange={(v) => update({ summary: v })}
        />
        <Separator />
        <GroupLabel>Reminders</GroupLabel>
        <ToggleRow
          label="Daily reminder"
          description={prefs.daily ? `Every day at ${timeText(prefs.daily)}: “Log today's spending”` : "A nudge each evening to add what you spent"}
          checked={!!prefs.daily}
          onChange={(v) => {
            if (v && granted === false) void enable();
            void update({ daily: v ? (prefs.daily ?? { hour: 21, minute: 0 }) : null });
          }}
        />
        {prefs.daily ? (
          <Button variant="outline" size="sm" className="self-start" onPress={pickTime}>
            {`Change time (${timeText(prefs.daily)})`}
          </Button>
        ) : null}
        <Separator />
        <ToggleRow
          label="EMI & bill reminders"
          description="A reminder each morning before an EMI or bill is due, until you mark it paid"
          checked={prefs.emi}
          onChange={(v) => {
            if (v && granted === false) void enable();
            void update({ emi: v });
          }}
        />
        <ToggleRow
          label="Savings goals"
          description="What to put in each month to stay on track, a nudge before a target date, and milestones as you save"
          checked={prefs.savings}
          onChange={(v) => {
            if (v && granted === false) void enable();
            void update({ savings: v });
          }}
        />
        <ToggleRow
          label={business ? "Loans & Credit Book" : "Loans"}
          description={
            business
              ? "Before money you lent or borrowed is due, and each Monday what customers owe you"
              : "Before money you lent or borrowed is due, and when it's overdue"
          }
          checked={prefs.loans}
          onChange={(v) => {
            if (v && granted === false) void enable();
            void update({ loans: v });
          }}
        />
        <Separator />
        <GroupLabel>From Totalio</GroupLabel>
        <ToggleRow label="Announcements" description="New features, offers and service updates. Rare, we promise" checked={prefs.news} onChange={(v) => update({ news: v })} />
      </CardContent>
      <Dialog
        open={!!iosPicker}
        onOpenChange={(o) => !o && setIosPicker(null)}
        title="Reminder time"
        size="sm"
        footer={
          <>
            <Button variant="outline" onPress={() => setIosPicker(null)}>
              Cancel
            </Button>
            <Button
              onPress={() => {
                if (iosPicker) void update({ daily: { hour: iosPicker.getHours(), minute: iosPicker.getMinutes() } });
                setIosPicker(null);
              }}
            >
              Save
            </Button>
          </>
        }
      >
        {iosPicker ? (
          <DateTimePicker mode="time" display="spinner" value={iosPicker} themeVariant={dark ? "dark" : "light"} onChange={(_e, d) => d && setIosPicker(d)} />
        ) : null}
      </Dialog>
    </Card>
  );
}

const GRACE = [
  { value: "0", label: "Immediately" },
  { value: "60", label: "After 1 minute" },
  { value: "300", label: "After 5 minutes" },
  { value: "900", label: "After 15 minutes" },
  { value: "3600", label: "After 1 hour" },
];

/** Home-screen widgets show amounts by default; anyone can see the home screen, so they can be hidden. */
function WidgetPrivacyRow() {
  const [hidden, setHidden] = React.useState(() => getWidgetPrefs().hideAmounts);
  return (
    <ToggleRow
      label="Hide amounts in widgets"
      description="Home-screen widgets show •••• instead of your balance, savings and budget"
      checked={hidden}
      onChange={(v) => {
        setHidden(v);
        setWidgetPrefs({ hideAmounts: v });
        widgetPrefsChanged();
      }}
    />
  );
}

export function SecuritySection() {
  const prefs = useLock((s) => s.prefs);
  const setPrefs = useLock((s) => s.setPrefs);
  const [support, setSupport] = React.useState<{ available: boolean; label: string } | null>(null);
  React.useEffect(() => {
    void biometricSupport()
      .then(setSupport)
      .catch(() => setSupport({ available: false, label: "Biometrics" }));
  }, []);
  const label = support?.label ?? (Platform.OS === "ios" ? "Face ID" : "Fingerprint");

  const toggle = async (on: boolean) => {
    // Prove it's the phone's owner before turning the lock on or off.
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: on ? `Turn on ${label} lock` : `Turn off ${label} lock`, cancelLabel: "Cancel", disableDeviceFallback: false });
    if (!r.success) return;
    setPrefs({ enabled: on });
    toast.success(on ? `${label} lock is on` : `${label} lock is off`);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Security</CardTitle>
        <CardDescription>Keep Totalio locked on this phone.</CardDescription>
      </CardHeader>
      <CardContent className="gap-5">
        {support && !support.available ? (
          <View className="flex-row items-start gap-3 rounded-xl border border-border bg-muted/40 p-3">
            <Icon as={Fingerprint} size={18} className="mt-0.5 text-muted-foreground" />
            <Text className="flex-1 text-sm text-muted-foreground">
              Set up {Platform.OS === "ios" ? "Face ID, Touch ID or a passcode" : "a fingerprint, face unlock or a screen lock"} in your phone&apos;s settings to lock Totalio.
            </Text>
          </View>
        ) : null}
        <ToggleRow
          label={`Unlock with ${label}`}
          description="Ask for it (or your phone's passcode) when Totalio opens"
          checked={prefs.enabled}
          disabled={!support?.available && !prefs.enabled}
          onChange={(v) => void toggle(v)}
        />
        {prefs.enabled ? (
          <View className="gap-1.5">
            <Text className="text-[14px] font-medium text-foreground/90">Ask again</Text>
            <Select value={String(prefs.graceSeconds)} onChange={(v) => setPrefs({ graceSeconds: Number(v) })} options={GRACE} title="Ask again" />
          </View>
        ) : null}
        <Separator />
        <ToggleRow
          label="Hide in the app switcher"
          description="Cover your balances when switching apps"
          checked={prefs.privacyScreen}
          onChange={(v) => setPrefs({ privacyScreen: v })}
        />
        <Separator />
        <WidgetPrivacyRow />
      </CardContent>
    </Card>
  );
}
