import * as React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

/** The logo's violet (public/brand/loader.svg), a touch deeper so white text stays easy to read. */
export const HERO_COLORS = ["#4f46e5", "#6d3df2", "#8b5cf6"] as const;

let uid = 0;

/**
 * The purple cards (Total Balance, Net income, formula results…): the brand gradient
 * with a soft light in the top-right, a warm glow bottom-left, a glossy top edge and
 * a hairline border. The shadow sits on an outer view: iOS drops a shadow on a view
 * that clips (overflow hidden), which is why the old cards had none.
 */
export function HeroGradient({ children, radius = 22, style, contentStyle }: { children: React.ReactNode; radius?: number; style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle> }) {
  const id = React.useMemo(() => `hero${++uid}`, []);
  return (
    <View style={[{ borderRadius: radius, backgroundColor: HERO_COLORS[1], shadowColor: "#5b21b6", shadowOpacity: 0.32, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 8 }, style]}>
      <LinearGradient
        colors={[...HERO_COLORS]}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: radius, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.16)" }}
      >
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id={`${id}a`} cx="92%" cy="0%" rx="60%" ry="80%" fx="92%" fy="0%">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={0.3} />
                <Stop offset="0.5" stopColor="#ffffff" stopOpacity={0.08} />
                <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id={`${id}b`} cx="0%" cy="100%" rx="55%" ry="75%" fx="0%" fy="100%">
                <Stop offset="0" stopColor="#f0abfc" stopOpacity={0.32} />
                <Stop offset="1" stopColor="#f0abfc" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id}a)`} />
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id}b)`} />
          </Svg>
          {/* Two faint rings in the top-right corner */}
          <View style={{ position: "absolute", right: -70, top: -90, width: 220, height: 220, borderRadius: 110, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }} />
          <View style={{ position: "absolute", right: -30, top: -50, width: 140, height: 140, borderRadius: 70, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" }} />
          {/* Glossy top edge */}
          <LinearGradient colors={["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: "absolute", top: 0, left: 0, right: 0, height: "45%" }} />
        </View>
        <View style={contentStyle}>{children}</View>
      </LinearGradient>
    </View>
  );
}
