import * as React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

/** The logo's violet (public/brand/loader.svg), a touch deeper so white text stays easy to read. Same as the website's card. */
export const HERO_COLORS = ["#4338ca", "#6d3df2", "#8b5cf6"] as const;

let uid = 0;

/**
 * The purple cards (Total Balance, Net income, formula results…), matching the website: the
 * brand gradient, one soft light in the top-right corner and a hairline border. Nothing else
 * (no extra colours, rings or a gloss band, which left a visible line across the card).
 * The shadow sits on an outer view: iOS drops a shadow on a view that clips (overflow hidden).
 */
export function HeroGradient({ children, radius = 22, style, contentStyle }: { children: React.ReactNode; radius?: number; style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle> }) {
  const id = React.useMemo(() => `hero${++uid}`, []);
  return (
    <View style={[{ borderRadius: radius, backgroundColor: HERO_COLORS[1], shadowColor: "#4c1d95", shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 8 }, style]}>
      <LinearGradient
        colors={[...HERO_COLORS]}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: radius, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" }}
      >
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id={id} cx="100%" cy="0%" rx="65%" ry="85%" fx="100%" fy="0%">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={0.22} />
                <Stop offset="0.6" stopColor="#ffffff" stopOpacity={0.06} />
                <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
        </View>
        <View style={contentStyle}>{children}</View>
      </LinearGradient>
    </View>
  );
}
