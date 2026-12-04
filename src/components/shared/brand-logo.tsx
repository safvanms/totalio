/* eslint-disable @next/next/no-img-element -- a small static logo; a plain <img> keeps it simple and cacheable */
import { cn } from "@/lib/utils";

/**
 * The Totalio logo (white wallet on a violet rounded square), from public/brand.
 * Size it with className (e.g. "h-9 w-9"). Decorative by default; pass `label`
 * when it stands alone.
 */
/**
 * The name as it appears next to the logo: "Total" + "io" in the brand colour.
 * Size and weight come from className; on a violet background pass a lighter accent.
 */
export function BrandWordmark({ className, accentClassName = "text-primary" }: { className?: string; accentClassName?: string }) {
  return (
    <span className={cn("font-semibold tracking-tight", className)}>
      Total<span className={accentClassName}>io</span>
    </span>
  );
}

export function BrandLogo({ className, label }: { className?: string; label?: string }) {
  return (
    <img
      src="/brand/logo-128.png"
      srcSet="/brand/logo-128.png 1x, /brand/logo-256.png 2x, /brand/logo-512.png 4x"
      width={128}
      height={128}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      draggable={false}
      decoding="async"
      className={cn("h-9 w-9 shrink-0 select-none drop-shadow-[0_4px_12px_rgba(124,50,249,0.3)]", className)}
    />
  );
}
