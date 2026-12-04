import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/** "🛡 Encrypted": shown wherever a value is end-to-end encrypted (Totalio Business). */
export function EncryptedMark({ label = "Encrypted", className, iconOnly }: { label?: string; className?: string; iconOnly?: boolean }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 whitespace-nowrap font-medium text-primary", className)}
      title="End-to-end encrypted: only the account owner can see this"
    >
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {iconOnly ? <span className="sr-only">{label}</span> : label}
    </span>
  );
}
