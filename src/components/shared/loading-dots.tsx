import { cn } from "@/lib/utils";

/**
 * Three pulsing dots: shown in place of a number while the real value is
 * loading, so an old figure is never mistaken for the new one.
 */
export function LoadingDots({ className, label = "Loading" }: { className?: string; label?: string }) {
  return (
    <span role="status" aria-label={label} className={cn("inline-flex items-center gap-1 align-middle", className)}>
      {[0, 160, 320].map((delay) => (
        <span
          key={delay}
          aria-hidden
          className="h-1.5 w-1.5 animate-dot-pulse rounded-full bg-current"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
