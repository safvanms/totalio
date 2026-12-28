import * as React from "react";
import { Platform, Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg";
import { Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { useIsBusiness } from "~/hooks/use-terms";
import { useUser } from "~/stores/auth-store";
import { bankCardLook, cardTheme, CARD_CREAM, CARD_GOLD, CARD_LINES, CARD_RATIO, CARD_WAVES, type BankCardLook } from "@/lib/bank-cards";
import type { SourceLike } from "@/lib/sources";

/* The website's components/cash/bank-card.tsx: an account as a debit card. */

const SERIF = { fontFamily: Platform.select({ ios: "Georgia", default: "serif" }) } as const;

/** The waves and gold lines on the right of a card. */
function CardArt({ look }: { look: BankCardLook }) {
  const theme = cardTheme(look);
  return (
    <Svg viewBox="0 0 1160 730" preserveAspectRatio="xMaxYMin slice" width="100%" height="100%" style={{ position: "absolute", inset: 0 }} pointerEvents="none">
      <Defs>
        {theme.waves.map(([a, b], i) => (
          <SvgGradient key={i} id={`w${i}`} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor={a} />
            <Stop offset="1" stopColor={b} />
          </SvgGradient>
        ))}
      </Defs>
      {CARD_LINES.map((d, i) => (
        <Path key={i} d={d} fill="none" stroke={CARD_GOLD} strokeWidth={1.3} strokeOpacity={0.16 + (i % 5) * 0.05} />
      ))}
      {CARD_WAVES.map((d, i) => (
        <Path key={i} d={d} fill={`url(#w${i})`} stroke={CARD_CREAM} strokeWidth={6} strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

function Mark({ look }: { look: BankCardLook }) {
  return (
    <View className="h-11 w-11 items-center justify-center rounded-full" style={{ backgroundColor: CARD_CREAM }}>
      <Text style={{ ...SERIF, fontWeight: "700", fontSize: look.mark.length > 2 ? 12 : 15, color: cardTheme(look).background[1] }}>{look.mark}</Text>
    </View>
  );
}

/**
 * Badge and bank name, the plan (Business / General), a bar of how much of what
 * it had is spent, the person's name and the balance. Tapping the card runs
 * onPress (opens the account).
 */
export function BankCard({ source, balance, share, onPress, actions }: { source: SourceLike; balance: number; /** Spent ÷ what it had, 0–1 */ share: number; onPress?: () => void; actions?: React.ReactNode }) {
  const { money } = useFormat();
  const business = useIsBusiness();
  const user = useUser();
  const look = bankCardLook(source);
  const theme = cardTheme(look);
  const negative = balance < 0;
  const pct = Math.round(Math.min(1, Math.max(0, share)) * 100);
  const holder = (user.name.trim() || user.email.split("@")[0]).toUpperCase();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${look.name}, ${money(balance)}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }], shadowColor: theme.background[1], shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 10 }, elevation: 6, borderRadius: 20 })}
    >
      <LinearGradient colors={theme.background} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 20, overflow: "hidden", aspectRatio: CARD_RATIO }}>
        <CardArt look={look} />
        <View className="flex-1 p-5">
          <View className="flex-row items-center gap-3">
            <Mark look={look} />
            <Text numberOfLines={1} className="flex-1 text-white" style={{ ...SERIF, fontSize: 19 }}>
              {look.name}
            </Text>
            {actions}
          </View>
          <View className="absolute rounded-full bg-white px-3 py-1" style={{ right: "7%", top: "33%" }}>
            <Text className="text-[11px] font-medium text-slate-800">{business ? "Business" : "General"}</Text>
          </View>
          <View className="mt-auto flex-row items-end gap-3">
            <View className="min-w-0 flex-1">
              <View className="flex-row items-center gap-2" style={{ maxWidth: "85%" }}>
                <View className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
                  {pct > 0 ? <View className="h-full rounded-full" style={{ width: `${Math.max(3, pct)}%`, backgroundColor: negative ? "#fca5a5" : CARD_CREAM }} /> : null}
                </View>
                <Text className="text-[10px] text-white/70">{negative ? "Overspent" : `${pct}% spent`}</Text>
              </View>
              <Text numberOfLines={1} className="mt-2 text-white" style={{ ...SERIF, fontSize: 15, letterSpacing: 0.6 }}>
                {holder}
              </Text>
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...SERIF, fontSize: 28, maxWidth: "55%", color: negative ? "#fecdd3" : CARD_CREAM }}>
              {money(balance)}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}
