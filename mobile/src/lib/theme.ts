import { useColorScheme } from "nativewind";

/*
 * The website's colours as plain values, for places that can't take a class
 * (chart libraries, status bar, navigation, icons passed by prop). Same HSL as
 * src/global.css.
 */
type HSL = [number, number, number];
const LIGHT = {
  background: [220, 33, 98], foreground: [224, 32, 12], card: [0, 0, 100], primary: [243, 75, 59], primaryForeground: [0, 0, 100],
  secondary: [226, 40, 95], muted: [220, 24, 95], mutedForeground: [220, 10, 42], accent: [238, 70, 96], success: [160, 84, 32],
  warning: [38, 92, 45], destructive: [0, 72, 51], border: [220, 20, 90], input: [220, 20, 87], chartGrid: [220, 16, 92], chartAxis: [220, 10, 46],
} satisfies Record<string, HSL>;
const DARK: typeof LIGHT = {
  background: [228, 28, 6], foreground: [220, 20, 94], card: [228, 20, 12], primary: [243, 85, 68], primaryForeground: [0, 0, 100],
  secondary: [228, 18, 17], muted: [228, 17, 16.5], mutedForeground: [220, 12, 64], accent: [243, 30, 20], success: [158, 64, 48],
  warning: [38, 92, 56], destructive: [0, 72, 60], border: [228, 15, 20], input: [228, 15, 24], chartGrid: [228, 14, 19], chartAxis: [220, 10, 62],
};

export function hslToHex([h, s, l]: HSL): string {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

export type Palette = Record<keyof typeof LIGHT, string>;
const toPalette = (p: typeof LIGHT) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, hslToHex(v)])) as Palette;
export const PALETTES = { light: toPalette(LIGHT), dark: toPalette(DARK) };

/** Adds alpha to a #rrggbb colour ("#4f46e5", 0.1 → "#4f46e51a"). */
export const alpha = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, "0")}`;

export function useTheme() {
  const { colorScheme } = useColorScheme();
  const dark = colorScheme === "dark";
  return { dark, colors: dark ? PALETTES.dark : PALETTES.light };
}
