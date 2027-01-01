import * as React from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "~/lib/theme";

/*
 * A very light wash of colour in the two top corners (aqua on the left, lavender on the right) that fades
 * into the page background, so pages are not flat white or flat black. It stays put while the page scrolls
 * over it. Each colour fades to its own transparent shade: fading to "transparent" greys out on iOS.
 */
const GLOW = {
  light: { left: [103, 232, 249, 0.3], right: [167, 139, 250, 0.32] },
  dark: { left: [34, 211, 238, 0.12], right: [139, 92, 246, 0.18] },
} as const;

const rgba = ([r, g, b]: readonly number[], a: number) => `rgba(${r}, ${g}, ${b}, ${a})`;

export function CornerGlow() {
  const { dark } = useTheme();
  const { height } = useWindowDimensions();
  const g = dark ? GLOW.dark : GLOW.light;
  return (
    <View pointerEvents="none" style={[styles.box, { height: Math.round(height * 0.45) }]}>
      <LinearGradient colors={[rgba(g.left, g.left[3]), rgba(g.left, 0)]} start={{ x: 0, y: 0 }} end={{ x: 0.7, y: 0.75 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[rgba(g.right, g.right[3]), rgba(g.right, 0)]} start={{ x: 1, y: 0 }} end={{ x: 0.3, y: 0.75 }} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({ box: { position: "absolute", top: 0, left: 0, right: 0 } });
