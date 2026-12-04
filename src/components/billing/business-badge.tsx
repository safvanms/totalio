import { Briefcase } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Business" pill shown wherever a Totalio Business subscription is displayed. */
export function BusinessBadge({ className, label = "Business" }: { className?: string; label?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-white shadow-sm",
        className,
      )}
    >
      <Briefcase className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}
