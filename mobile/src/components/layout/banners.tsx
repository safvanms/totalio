import * as React from "react";
import { Linking, Pressable, View } from "react-native";
import { router } from "expo-router";
import { AlertTriangle, CalendarClock, CloudOff, FlaskConical, Info, PartyPopper, RefreshCw, ServerCrash, ShieldAlert, X } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { kv, KEYS } from "~/lib/storage";
import { useAuth } from "~/stores/auth-store";
import { useOutbox, flushOutbox } from "~/lib/outbox";
import { usePlan } from "~/hooks/use-billing";
import { useMobileConfig } from "~/hooks/use-config";
import { useOnline } from "~/hooks/use-online";
import { errorMessage, isServerDown, markServerUp } from "~/lib/api";
import { API_URL, PAYMENTS } from "~/lib/config";
import { on } from "~/lib/events";
import { queryClient } from "~/lib/query-client";
import { SERVER_BANNER } from "@/lib/server-status";
import { Icon, Text, toast } from "~/components/ui";
import { endingMessage } from "@/lib/billing";
import type { PublicNotice } from "@/lib/notices";

/* The coloured bars above the page, as on the website (admin view, demo, plan ending, admin notices) plus offline/sync. */

function Bar({ className, icon, children, action, onClose, textClassName = "text-white" }: { className: string; icon?: React.ComponentProps<typeof Icon>["as"]; children: React.ReactNode; action?: { label: string; onPress: () => void; className?: string; textClassName?: string }; onClose?: () => void; textClassName?: string }) {
  return (
    <View accessibilityRole="summary" className={cn("flex-row items-center gap-2 px-4 py-2", className)}>
      {icon ? <Icon as={icon} size={16} className={textClassName} /> : null}
      <Text className={cn("min-w-0 flex-1 text-[14px] font-medium", textClassName)}>{children}</Text>
      {action ? (
        <Pressable onPress={action.onPress} className={cn("rounded-md bg-white px-2.5 py-1", action.className)}>
          <Text className={cn("text-xs font-semibold text-violet-700", action.textClassName)}>{action.label}</Text>
        </Pressable>
      ) : null}
      {onClose ? (
        <Pressable accessibilityLabel="Hide" hitSlop={8} onPress={onClose} className="rounded-md p-1">
          <Icon as={X} size={16} className={textClassName} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function AdminViewBanner() {
  const user = useAuth((s) => s.user);
  if (!user?.viaAdmin) return null;
  return (
    <Bar className="bg-amber-500" textClassName="text-amber-950" icon={ShieldAlert}>
      Admin view: you're inside {user.name}'s account ({user.email}). Changes affect their real data.
    </Bar>
  );
}

export function DemoBanner() {
  const user = useAuth((s) => s.user);
  const exitDemo = useAuth((s) => s.exitDemo);
  const [leaving, setLeaving] = React.useState(false);
  if (!user?.isDemo) return null;
  return (
    <Bar
      className="bg-violet-600"
      icon={FlaskConical}
      action={{
        label: leaving ? "Leaving…" : "Exit demo",
        onPress: async () => {
          setLeaving(true);
          try {
            await exitDemo();
          } catch (e) {
            toast.error(errorMessage(e));
            setLeaving(false);
          }
        },
      }}
    >
      Demo mode: you're exploring sample data. Your own data is untouched.
    </Bar>
  );
}

export function PlanBanner() {
  const user = useAuth((s) => s.user);
  const plan = usePlan();
  const [hidden, setHidden] = React.useState<string | null>(null);
  const msg = plan ? endingMessage(plan, !PAYMENTS) : null;
  const stamp = plan ? `${plan.state}:${plan.freeDaysLeft}:${plan.freeEntriesLeft}:${plan.paidDaysLeft}` : "";
  if (!plan || !msg || hidden === stamp || user?.viaAdmin || user?.isDemo) return null;
  return (
    <Bar
      className="bg-indigo-600"
      icon={CalendarClock}
      action={{ label: plan.canPay ? (plan.state === "paid" ? "Renew" : "Upgrade") : "Details", onPress: () => router.push(plan.canPay ? "/plans" : "/settings?s=plan") }}
      onClose={() => setHidden(stamp)}
    >
      {msg}
    </Bar>
  );
}

const TONE = {
  festival: { icon: PartyPopper, bar: "bg-fuchsia-600", text: "text-white" },
  info: { icon: Info, bar: "bg-sky-700", text: "text-white" },
  important: { icon: AlertTriangle, bar: "bg-amber-400", text: "text-amber-950" },
} as const;
const CLOSED_KEY = `${KEYS.prefs}.notices-closed`;

/** Messages from the admin. Closing one is remembered on this phone until the admin edits it. */
export function NoticeBanners({ variant = "bar", className }: { variant?: "bar" | "card"; className?: string }) {
  const { data } = useMobileConfig();
  const [closed, setClosed] = React.useState<string[]>(() => kv.getJSON<string[]>(CLOSED_KEY, []));
  const shown = (data?.notices ?? []).filter((n) => !closed.includes(n.version));
  if (!shown.length) return null;
  const close = (n: PublicNotice) => {
    const next = [...closed.filter((v) => data?.notices.some((x) => x.version === v)), n.version];
    kv.setJSON(CLOSED_KEY, next);
    setClosed(next);
  };
  return (
    <View className={cn(variant === "card" && "gap-2", className)}>
      {shown.map((n) => {
        const tone = TONE[(n.tone as keyof typeof TONE) ?? "info"] ?? TONE.info;
        const url = n.message.match(/https?:\/\/[^\s]+[^\s.,;:!?)]/)?.[0];
        return variant === "card" ? (
          <View key={n.version} className="flex-row gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3">
            <Icon as={tone.icon} size={16} className="mt-0.5 text-primary" />
            <View className="min-w-0 flex-1">
              {n.title ? <Text className="text-sm font-semibold">{n.title}</Text> : null}
              <Text className="text-sm text-muted-foreground" onPress={url ? () => Linking.openURL(url) : undefined}>{n.message}</Text>
            </View>
            <Pressable accessibilityLabel="Close" hitSlop={8} onPress={() => close(n)}>
              <Icon as={X} size={16} className="text-muted-foreground" />
            </Pressable>
          </View>
        ) : (
          <View key={n.version} className={tone.bar} style={n.color ? { backgroundColor: n.color } : undefined}>
            <Bar className="" textClassName={tone.text} icon={tone.icon} onClose={() => close(n)} action={url ? { label: "Open", onPress: () => Linking.openURL(url) } : undefined}>
              {n.title ? `${n.title}: ` : ""}
              {n.message}
            </Bar>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Totalio's server isn't answering (lib/api reports it). Says so plainly and checks
 * /api/health every few seconds; once it answers, the bar goes, the data reloads and
 * changes saved on the phone meanwhile are sent.
 */
export function ServerBanner() {
  const online = useOnline();
  const [down, setDown] = React.useState(isServerDown);
  React.useEffect(() => {
    const offDown = on("server-down", () => setDown(true));
    const offUp = on("server-up", () => setDown(false));
    return () => {
      offDown();
      offUp();
    };
  }, []);
  React.useEffect(() => {
    if (!down || !online) return;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/api/health`, { headers: { Accept: "application/json" } });
        if (!res.ok || stopped) return;
        markServerUp();
        void queryClient.invalidateQueries();
        void flushOutbox();
      } catch {
        /* still down: the next check */
      }
    }, 8_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [down, online]);
  if (!down || !online) return null; // offline: the sync bar says so
  return (
    <Bar className="bg-amber-400" textClassName="text-amber-950" icon={ServerCrash}>
      {SERVER_BANNER}
    </Bar>
  );
}

/** Offline, and changes waiting to be sent. */
export function SyncBanner() {
  const online = useOnline();
  const pending = useOutbox((s) => s.items.length);
  const syncing = useOutbox((s) => s.syncing);
  const failures = useOutbox((s) => s.failures);
  const clear = useOutbox((s) => s.clearFailures);
  React.useEffect(() => {
    if (!failures.length) return;
    const f = failures[failures.length - 1];
    toast.error(`Couldn't sync: ${f.label}`, { description: f.error });
    clear();
  }, [failures, clear]);
  if (online && !pending) return null;
  return (
    <Bar
      className={online ? "bg-primary" : "bg-slate-700"}
      icon={online ? RefreshCw : CloudOff}
      action={online && pending && !syncing ? { label: "Sync now", onPress: () => void flushOutbox() } : undefined}
    >
      {online
        ? syncing
          ? `Syncing ${pending} change${pending === 1 ? "" : "s"}…`
          : `${pending} change${pending === 1 ? "" : "s"} waiting to sync`
        : pending
          ? `You're offline. ${pending} change${pending === 1 ? "" : "s"} will sync when you're back online.`
          : "You're offline. Showing your saved data; new entries will sync later."}
    </Bar>
  );
}
