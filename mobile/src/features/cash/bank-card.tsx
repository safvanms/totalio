import * as React from "react";
import { Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { Plus } from "lucide-react-native";
import { Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { useIsBusiness } from "~/hooks/use-terms";
import { useUser } from "~/stores/auth-store";
import { cn } from "~/lib/utils";
import { bankCardLook, type BankCardLook, type CardPattern } from "@/lib/bank-cards";
import type { SourceLike } from "@/lib/sources";

/* The website's components/cash/bank-card.tsx: an account as a debit-card style card. */

function PatternArt({ pattern }: { pattern: CardPattern }) {
  const line = { fill: "none", stroke: "#fff", strokeWidth: 1.4 } as const;
  return (
    <Svg viewBox="0 0 200 120" preserveAspectRatio="xMaxYMid slice" width="100%" height="100%" style={{ position: "absolute", inset: 0 }} pointerEvents="none">
      {pattern === "waves" ? [0, 1, 2, 3, 4, 5].map((i) => <Path key={i} {...line} strokeOpacity={0.16 - i * 0.018} d={`M40 ${130 - i * 14} C 90 ${70 - i * 14}, 130 ${150 - i * 14}, 210 ${60 - i * 14}`} />) : null}
      {pattern === "rings" ? [26, 44, 62, 80].map((r, i) => <Circle key={r} {...line} cx={176} cy={18} r={r} strokeOpacity={0.2 - i * 0.04} />) : null}
      {pattern === "diagonal" ? (
        <>
          <Path d="M120 -10 L210 -10 L210 130 L60 130 Z" fill="#fff" fillOpacity={0.06} />
          <Path d="M150 -10 L210 -10 L210 130 L100 130 Z" fill="#fff" fillOpacity={0.06} />
          <Path {...line} strokeOpacity={0.14} d="M90 130 L200 -10" />
        </>
      ) : null}
      {pattern === "grid"
        ? Array.from({ length: 5 }).flatMap((_, r) =>
            Array.from({ length: 5 }).map((__, c) => <Rect key={`${r}-${c}`} x={118 + c * 16} y={14 + r * 16} width={9} height={9} rx={2} fill="#fff" fillOpacity={0.05 + ((r + c) % 3) * 0.025} />),
          )
        : null}
      {pattern === "arcs" ? (
        <>
          <Path {...line} strokeWidth={14} strokeOpacity={0.08} d="M110 140 A 90 90 0 0 1 200 50" />
          <Path {...line} strokeWidth={8} strokeOpacity={0.1} d="M140 140 A 60 60 0 0 1 200 80" />
          <Path {...line} strokeOpacity={0.18} d="M90 140 A 110 110 0 0 1 200 30" />
        </>
      ) : null}
    </Svg>
  );
}

function Mark({ look }: { look: BankCardLook }) {
  return (
    <View className="h-10 w-10 items-center justify-center rounded-xl bg-white" style={{ shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
      <Text className={cn("font-extrabold tracking-tight", look.mark.length > 2 ? "text-[11px]" : "text-sm")} style={{ color: look.colors[1] }}>
        {look.mark}
      </Text>
    </View>
  );
}

/** A frosted pill on a card (the account type). */
function GlassPill({ label, small }: { label: string; small?: boolean }) {
  return (
    <View className={cn("self-start rounded-full border border-white/35 bg-white/20", small ? "px-2.5 py-0.5" : "h-7 justify-center px-3")}>
      <Text className={cn("text-[11px] text-white", small ? "font-medium" : "font-semibold")}>{label}</Text>
    </View>
  );
}

/**
 * Bank name and badge, the account type (Business / General) in the top-right,
 * how much of what it had is spent, and the balance. Tapping the card runs onPress
 * (opens the account). On the account's screen `onAddMoney` puts an Add money
 * button in the top-right and the type moves under the name.
 */
export function BankCard({
  source,
  balance,
  share,
  onPress,
  onAddMoney,
  actions,
}: {
  source: SourceLike;
  balance: number;
  /** Spent ÷ what it had, 0–1 */
  share: number;
  onPress?: () => void;
  onAddMoney?: () => void;
  actions?: React.ReactNode;
}) {
  const { money } = useFormat();
  const business = useIsBusiness();
  const user = useUser();
  const look = bankCardLook(source);
  const holder = (user.name?.trim() || user.email.split("@")[0]).toUpperCase();
  const negative = balance < 0;
  const pct = Math.round(Math.min(1, Math.max(0, share)) * 100);
  const kind = business ? "Business account" : "General account";
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${look.name}, ${money(balance)}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }], shadowColor: look.colors[1], shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 10 }, elevation: 6, borderRadius: 22 })}
    >
      <LinearGradient colors={look.colors} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, overflow: "hidden", minHeight: 176 }}>
        <PatternArt pattern={look.pattern} />
        {/* Liquid glass: a glossy sheen and a bright rim over the colour */}
        <LinearGradient pointerEvents="none" colors={["rgba(255,255,255,0.13)", "rgba(255,255,255,0.03)", "rgba(255,255,255,0)"]} locations={[0, 0.22, 0.34]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: "absolute", inset: 0 }} />
        <View pointerEvents="none" style={{ position: "absolute", inset: 0, borderRadius: 22, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", borderTopColor: "rgba(255,255,255,0.42)" }} />
        <View className="flex-1 p-4">
          <View className="flex-row items-start gap-3">
            <Mark look={look} />
            <View className="min-w-0 flex-1 pt-0.5">
              <Text numberOfLines={1} className="text-[15px] font-bold uppercase tracking-wide text-white">
                {look.name}
              </Text>
              {onAddMoney ? (
                <View className="mt-1.5">
                  <GlassPill label={kind} small />
                </View>
              ) : null}
            </View>
            {onAddMoney ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Add money to ${look.name}`} hitSlop={6} onPress={onAddMoney} className="h-8 flex-row items-center gap-1 rounded-full bg-white px-3 active:opacity-80">
                <Icon as={Plus} size={14} color={look.colors[1]} />
                <Text className="text-xs font-semibold" style={{ color: look.colors[1] }}>
                  Add money
                </Text>
              </Pressable>
            ) : (
              <GlassPill label={kind} />
            )}
            {actions}
          </View>
          <View className="mt-auto flex-row items-end gap-4 pt-6">
            <View className="min-w-0 flex-1">
              <Text className="text-xs font-medium text-white/85">{negative ? "Overspent" : `${pct}% spent`}</Text>
              <View className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20">
                {pct > 0 ? <View className="h-full rounded-full" style={{ width: `${Math.max(3, pct)}%`, backgroundColor: negative ? "#fca5a5" : look.accent }} /> : null}
              </View>
              <Text numberOfLines={1} className="mt-2.5 text-[13px] font-semibold tracking-[1px] text-white/95">
                {holder}
              </Text>
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit className={cn("max-w-[55%] text-[26px] font-bold tracking-tight text-white", negative && "text-rose-100")}>
              {money(balance)}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}
