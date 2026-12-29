/*
 * Same design tokens as the website (../tailwind.config.ts + ../src/app/globals.css):
 * colours are CSS variables switched by light/dark, so screens can use the very
 * same classes as the web components (bg-card, text-muted-foreground, bg-primary/10…).
 * React Native needs one font file per weight, so font-* classes pick the Geist file.
 */
const plugin = require("tailwindcss/plugin");
const c = (v) => `hsl(var(--${v}) / <alpha-value>)`;

const WEIGHTS = {
  thin: ["Geist_100Thin", "100"],
  extralight: ["Geist_200ExtraLight", "200"],
  light: ["Geist_300Light", "300"],
  normal: ["Geist_400Regular", "400"],
  medium: ["Geist_500Medium", "500"],
  semibold: ["Geist_600SemiBold", "600"],
  bold: ["Geist_700Bold", "700"],
  extrabold: ["Geist_800ExtraBold", "800"],
  black: ["Geist_900Black", "900"],
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  corePlugins: { fontWeight: false },
  theme: {
    extend: {
      fontFamily: { sans: ["Geist_400Regular"], mono: ["GeistMono_400Regular", "monospace"] },
      colors: {
        border: c("border"),
        input: c("input"),
        ring: c("ring"),
        background: c("background"),
        foreground: c("foreground"),
        primary: { DEFAULT: c("primary"), foreground: c("primary-foreground") },
        secondary: { DEFAULT: c("secondary"), foreground: c("secondary-foreground") },
        destructive: { DEFAULT: c("destructive"), foreground: c("destructive-foreground") },
        success: { DEFAULT: c("success"), foreground: c("success-foreground") },
        warning: { DEFAULT: c("warning"), foreground: c("warning-foreground") },
        muted: { DEFAULT: c("muted"), foreground: c("muted-foreground") },
        accent: { DEFAULT: c("accent"), foreground: c("accent-foreground") },
        popover: { DEFAULT: c("popover"), foreground: c("popover-foreground") },
        card: { DEFAULT: c("card"), foreground: c("card-foreground") },
        sidebar: { DEFAULT: c("sidebar"), foreground: c("sidebar-foreground"), accent: c("sidebar-accent"), border: c("sidebar-border") },
        chart: { grid: c("chart-grid"), axis: c("chart-axis") },
      },
      borderRadius: { lg: "12px", md: "10px", sm: "8px", xl: "16px" },
      // One step up from Tailwind's 12/14/16: those read too small on iPhones (iOS body text is 17pt).
      fontSize: { xs: ["13px", { lineHeight: "18px" }], sm: ["15px", { lineHeight: "21px" }], base: ["17px", { lineHeight: "25px" }] },
    },
  },
  plugins: [
    plugin(({ addUtilities }) => {
      addUtilities(Object.fromEntries(Object.entries(WEIGHTS).map(([k, [family]]) => [`.font-${k}`, { fontFamily: family }])));
    }),
  ],
};
