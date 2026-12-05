/* eslint-disable @next/next/no-img-element -- a small static logo; a plain <img> keeps it simple and cacheable */
import { cn } from "@/lib/utils";
import { LOGO_URL } from "@/lib/notices";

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

/**
 * Served by /api/brand/logo: the admin's festival logo while one is set,
 * otherwise the usual logo (public/brand/logo-*.png).
 */
export function BrandLogo({ className, label }: { className?: string; label?: string }) {
  return (
    <img
      src={`${LOGO_URL}?s=128`}
      srcSet={`${LOGO_URL}?s=128 1x, ${LOGO_URL}?s=256 2x, ${LOGO_URL}?s=512 4x`}
      width={128}
      height={128}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      draggable={false}
      decoding="async"
      // Rounded like the usual logo, so a square festival logo gets the same corners.
      className={cn("h-9 w-9 shrink-0 select-none rounded-[22%] object-contain drop-shadow-[0_4px_12px_rgba(124,50,249,0.3)]", className)}
    />
  );
}
