import * as React from "react";
import { Linking, Pressable, Share, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight, BarChart3, BookOpen, BookUser, CalendarClock, ChevronRight, Coins, Cookie, FileText,
  FlaskConical, Heart, LifeBuoy, Lock, LogOut, Mail, Pencil, PiggyBank, ReceiptIndianRupee, ReceiptText, Scale, Settings, Share2,
  ShieldCheck, Sigma, Tag, Truck, type LucideIcon,
} from "lucide-react-native";
import { moreGroups, moreTools, planLine, type MoreIcon, type MoreItem } from "@/lib/more-menu";
import { SITE } from "@/lib/site";
import { Badge, Icon, Text, confirm, toast } from "~/components/ui";
import { Screen } from "~/components/layout/screen";
import { BrandLogo, BrandWordmark } from "~/components/shared/brand";
import { Avatar } from "~/features/settings/account-section";
import { useBilling } from "~/hooks/use-billing";
import { useTerms } from "~/hooks/use-terms";
import { api, errorMessage } from "~/lib/api";
import { API_URL, APP_VERSION, BUILD, PAYMENTS } from "~/lib/config";
import { useOutbox } from "~/lib/outbox";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { useAuth, useUser } from "~/stores/auth-store";

const ICONS: Record<MoreIcon, LucideIcon> = {
  reports: BarChart3, budgets: PiggyBank, emis: CalendarClock, savings: Coins, creditBook: BookUser, invoices: ReceiptIndianRupee, bills: FileText, incomeExpense: ArrowLeftRight, builder: Sigma,
  contact: LifeBuoy, guide: BookOpen, feedback: Mail,
  share: Share2, pricing: Tag, shield: ShieldCheck, privacy: Lock, terms: FileText, refund: ReceiptText, delivery: Truck, cookie: Cookie, rules: Scale,
  settings: Settings, exitDemo: FlaskConical, signOut: LogOut,
};

/** An iOS Settings-style icon: a white glyph on a coloured rounded square. */
function Tile({ icon, color, size = 30, plain }: { icon: MoreIcon; color: string; size?: number; plain?: boolean }) {
  const I = ICONS[icon];
  if (plain) {
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <Icon as={I} size={21} strokeWidth={1.9} className="text-muted-foreground" />
      </View>
    );
  }
  return (
    <LinearGradient
      colors={[color, `${color}d9`]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0.4, y: 1 }}
      style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: "center", justifyContent: "center" }}
    >
      <I color="#fff" size={size * 0.56} strokeWidth={2.1} />
    </LinearGradient>
  );
}

/**
 * A More page card: a lightly see-through surface with a clear border and a soft
 * shadow, so it reads well in light mode too (it replaced the liquid glass here).
 */
function Panel({ radius = 22, children }: { radius?: number; children: React.ReactNode }) {
  const { dark } = useTheme();
  return (
    // Shadow on the outside, clipping on the inside: iOS drops the shadow of a view that clips.
    <View style={{ borderRadius: radius, shadowColor: dark ? "#000" : "#4338ca", shadowOpacity: dark ? 0.3 : 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } }}>
      <View className={cn("overflow-hidden border", dark ? "border-white/[0.09] bg-white/[0.06]" : "border-black/[0.06] bg-white/[0.82]")} style={{ borderRadius: radius }}>
        {children}
      </View>
    </View>
  );
}

const pressed = ({ pressed: p }: { pressed: boolean }) => (p ? { opacity: 0.7, transform: [{ scale: 0.98 }] } : undefined);

/**
 * The "More" tab: profile and plan, the tools that aren't in the tab bar, then every setting, help and
 * policy as grouped card lists, like the iOS Settings app. Same contents as the website (lib/more-menu).
 */
export function MoreScreen() {
  const user = useUser();
  const t = useTerms();
  const { dark } = useTheme();
  const { data: billing } = useBilling();
  const signOut = useAuth((s) => s.signOut);
  const exitDemo = useAuth((s) => s.exitDemo);
  const { data: guide } = useQuery({ queryKey: ["user-guide"], queryFn: () => api<{ url: string } | null>("/api/user-guide/info"), staleTime: 3_600_000 });
  const [busy, setBusy] = React.useState<string | null>(null);

  const plan = planLine(billing?.billing, !!user.isDemo, PAYMENTS);
  const flags = { builder: t.builder, demo: !!user.isDemo, guide: !!guide?.url, payments: PAYMENTS };
  const tools = moreTools(flags);
  const groups = moreGroups(flags);

  const open = async (item: MoreItem) => {
    void Haptics.selectionAsync().catch(() => {});
    const to = item.to;
    if ("page" in to) return router.push((to.app ?? to.page) as never);
    if ("site" in to) return void WebBrowser.openBrowserAsync(`${SITE.url}${to.site}`).catch(() => {});
    try {
      if (to.action === "share") await Share.share({ message: `Track expenses, budgets and savings with Totalio: ${SITE.url}`, url: SITE.url });
      else if (to.action === "feedback") await Linking.openURL(`mailto:${SITE.email}?subject=Totalio%20feedback`);
      else if (to.action === "guide" && guide?.url) await WebBrowser.openBrowserAsync(guide.url.startsWith("http") ? guide.url : `${API_URL}${guide.url}`);
      else if (to.action === "exitDemo") {
        setBusy(item.key);
        await exitDemo();
      } else if (to.action === "signOut") {
        const pending = useOutbox.getState().items.length;
        if (pending && !(await confirm({ title: "Sign out?", message: `${pending} change${pending === 1 ? " hasn't" : "s haven't"} synced yet and will be lost.`, confirmLabel: "Sign out", destructive: true }))) return;
        setBusy(item.key);
        await signOut();
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const hairline = dark ? "border-white/[0.08]" : "border-black/[0.07]";

  return (
    <Screen contentClassName="pt-3">
      {/* Soft colour behind the top of the page */}
      <View pointerEvents="none" style={{ position: "absolute", top: -40, left: -40, right: -40, height: 320 }}>
        <LinearGradient
          colors={dark ? ["rgba(99,102,241,0.28)", "rgba(168,85,247,0.12)", "transparent"] : ["rgba(129,140,248,0.30)", "rgba(232,121,249,0.14)", "transparent"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={{ flex: 1 }}
        />
      </View>

      <Text accessibilityRole="header" className="mb-4 text-[34px] font-bold tracking-tight">
        More
      </Text>

      {/* Profile and plan */}
      <Panel radius={26}>
        <View className="flex-row items-center gap-3.5 p-4">
          <Avatar size={58} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-[18px] font-semibold">
              {user.name}
            </Text>
            <Text numberOfLines={1} className="text-[14px] text-muted-foreground">
              {user.email}
            </Text>
            {t.business ? <Badge className="mt-1.5">Totalio Business</Badge> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            onPress={() => router.push("/settings?s=account" as never)}
            style={pressed}
            className={cn("h-10 w-10 items-center justify-center rounded-full", dark ? "bg-white/10" : "bg-black/[0.06]")}
          >
            <Icon as={Pencil} size={18} className="text-foreground" />
          </Pressable>
        </View>
        {plan ? (
          <View className={cn("flex-row items-center gap-3 border-t px-4 py-3", hairline, dark ? "bg-primary/15" : "bg-primary/[0.08]")}>
            <View className="min-w-0 flex-1">
              <Text className="text-sm font-semibold">Your plan</Text>
              <Text numberOfLines={1} className="text-[14px] text-muted-foreground">
                {plan}
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => router.push("/settings?s=plan" as never)} style={pressed} className="rounded-full bg-primary px-4 py-2">
              <Text className="text-[14px] font-semibold text-primary-foreground">{billing?.billing?.state === "paid" || !PAYMENTS ? "Manage" : "View plans"}</Text>
            </Pressable>
          </View>
        ) : null}
      </Panel>

      {/* Tools */}
      <Pressable accessibilityRole="button" accessibilityLabel={tools.wide.label} onPress={() => void open(tools.wide)} style={pressed} className="mt-5">
        <Panel radius={22}>
          <View className="flex-row items-center gap-3.5 p-4">
            <Tile icon={tools.wide.icon} color={tools.wide.color} size={44} />
            <View className="min-w-0 flex-1">
              <Text className="text-[15px] font-semibold">{tools.wide.label}</Text>
              <Text numberOfLines={1} className="text-[14px] text-muted-foreground">
                {tools.wide.hint}
              </Text>
            </View>
            <Icon as={ChevronRight} size={20} className="text-muted-foreground" />
          </View>
        </Panel>
      </Pressable>
      <View className="mt-3 flex-row flex-wrap" style={{ marginHorizontal: -6 }}>
        {tools.grid.map((item, i) => (
          // With an odd number of tiles the last one spans the whole row.
          <View key={item.key} style={{ width: tools.grid.length % 2 === 1 && i === tools.grid.length - 1 ? "100%" : "50%", padding: 6 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={item.label} onPress={() => void open(item)} style={pressed}>
              <Panel radius={22}>
                <View className="h-[108px] justify-between p-4">
                  <Tile icon={item.icon} color={item.color} size={44} />
                  <Text numberOfLines={1} className="text-[15px] font-semibold">
                    {item.label}
                  </Text>
                </View>
              </Panel>
            </Pressable>
          </View>
        ))}
      </View>

      {/* Settings, support, policies, account */}
      {groups.map((g) => (
        <View key={g.title} className="mt-6">
          <Text accessibilityRole="header" className="mb-2 px-1 text-[20px] font-bold tracking-tight">
            {g.title}
          </Text>
          <Panel radius={22}>
            {g.items.map((item, i) => (
              <Pressable
                key={item.key}
                accessibilityRole={"action" in item.to ? "button" : "link"}
                accessibilityLabel={item.label}
                disabled={busy === item.key}
                onPress={() => void open(item)}
                className={cn("flex-row items-center gap-3 pl-4", dark ? "active:bg-white/10" : "active:bg-black/[0.05]")}
              >
                <Tile icon={item.icon} color={item.color} plain={item.plain} />
                <View className={cn("min-h-[52px] flex-1 flex-row items-center gap-2 py-3 pr-4", i > 0 && cn("border-t", hairline))}>
                  <Text numberOfLines={1} className={cn("flex-1 text-[16px]", item.destructive && "font-medium text-destructive")}>
                    {busy === item.key ? (item.key === "sign-out" ? "Signing out…" : "Leaving…") : item.label}
                  </Text>
                  {item.hint ? (
                    <Text numberOfLines={1} className="max-w-[45%] text-[14px] text-muted-foreground">
                      {item.hint}
                    </Text>
                  ) : null}
                  {"action" in item.to ? null : <Icon as={ChevronRight} size={17} className="text-muted-foreground/70" />}
                </View>
              </Pressable>
            ))}
          </Panel>
        </View>
      ))}

      <View className="mt-10 items-center gap-2 pb-4">
        <BrandLogo size={56} />
        <BrandWordmark className="text-xl" />
        <Text className="text-center text-xs text-muted-foreground">Personal and business expense tracker and money manager.</Text>
        <Text className="-mt-1 text-center text-xs font-medium text-foreground/80">{t.business ? "Privacy by Design" : "Your Money Only Yours"}</Text>
        <View className="flex-row items-center gap-1">
          <Text className="text-xs text-muted-foreground">Developed with full of love</Text>
          <Icon as={Heart} size={14} className="text-rose-500" fill="#f43f5e" />
        </View>
        <Text className="text-[12px] text-muted-foreground/80">
          Version {APP_VERSION} ({BUILD})
        </Text>
      </View>
    </Screen>
  );
}
