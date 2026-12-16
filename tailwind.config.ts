import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "1rem" },
    extend: {
      screens: { xs: "425px", "3xl": "1920px" },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        success: { DEFAULT: "hsl(var(--success))", foreground: "hsl(var(--success-foreground))" },
        warning: { DEFAULT: "hsl(var(--warning))", foreground: "hsl(var(--warning-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar))",
          foreground: "hsl(var(--sidebar-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          border: "hsl(var(--sidebar-border))",
        },
        chart: {
          grid: "hsl(var(--chart-grid))",
          axis: "hsl(var(--chart-axis))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl: "calc(var(--radius) + 4px)",
      },
      boxShadow: {
        // Card shadows. (Not named "card": that clashes with the "card" colour and turns the shadow white.)
        elevated: "0 1px 3px 0 rgb(15 23 42 / 0.08), 0 6px 18px -6px rgb(15 23 42 / 0.16)",
        "elevated-hover": "0 2px 6px -1px rgb(15 23 42 / 0.10), 0 12px 28px -8px rgb(15 23 42 / 0.22)",
        glow: "0 8px 24px -8px hsl(var(--primary) / 0.45)",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        "pop-in": { "0%": { opacity: "0", transform: "scale(0.85)" }, "100%": { opacity: "1", transform: "scale(1)" } },
        "nav-progress": { "0%": { transform: "scaleX(0.05)" }, "100%": { transform: "scaleX(0.9)" } },
        "dot-pulse": { "0%, 80%, 100%": { opacity: "0.25", transform: "scale(0.75)" }, "40%": { opacity: "1", transform: "scale(1)" } },
        float: { "0%, 100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-6px)" } },
        scan: { "0%": { top: "8%", opacity: "0" }, "10%": { opacity: "1" }, "90%": { opacity: "1" }, "100%": { top: "88%", opacity: "0" } },
        "transfer-flow": { "0%": { transform: "translateY(-110%)", opacity: "0" }, "30%, 70%": { opacity: "1" }, "100%": { transform: "translateY(110%)", opacity: "0" } },
        wave: { "0%, 60%, 100%": { transform: "rotate(0deg)" }, "10%, 30%": { transform: "rotate(14deg)" }, "20%": { transform: "rotate(-8deg)" }, "40%": { transform: "rotate(-4deg)" }, "50%": { transform: "rotate(10deg)" } },
      },
      animation: {
        "fade-in": "fade-in 0.3s ease-out both",
        "pop-in": "pop-in 0.18s ease-out both",
        "nav-progress": "nav-progress 8s cubic-bezier(0.1, 0.75, 0.2, 1) forwards",
        "dot-pulse": "dot-pulse 1.2s ease-in-out infinite",
        "transfer-flow": "transfer-flow 0.9s linear infinite",
        wave: "wave 1.8s ease-in-out 2",
        float: "float 5s ease-in-out infinite",
        scan: "scan 2.6s ease-in-out infinite",
      },
    },
  },
  plugins: [animate],
};

export default config;
