import * as React from "react";
import { View } from "react-native";
import { AlertTriangle, Calculator, Inbox, RefreshCw, type LucideIcon } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { API_URL } from "~/lib/config";
import { Button, Card, Icon, Skeleton, Text } from "~/components/ui";
import { getCategoryIcon } from "@/lib/constants";
import type { Category } from "@/lib/types";

/* The website's src/components/shared/common.tsx on the phone. */

export function CategoryIcon({ icon, color, size = "md", className }: { icon: string; color: string; size?: "xs" | "sm" | "md" | "lg"; className?: string }) {
  const I = getCategoryIcon(icon) as unknown as LucideIcon;
  const dims = { xs: "h-6 w-6 rounded-md", sm: "h-8 w-8 rounded-lg", md: "h-10 w-10 rounded-xl", lg: "h-12 w-12 rounded-xl" }[size];
  const px = { xs: 14, sm: 16, md: 18, lg: 20 }[size];
  return (
    <View className={cn("items-center justify-center", dims, className)} style={{ backgroundColor: `${color}1f`, borderWidth: 1, borderColor: `${color}2e` }}>
      <I color={color} size={px} strokeWidth={2.2} />
    </View>
  );
}

export function CategoryLabel({
  category,
  size = "sm",
  showCode,
  className,
  textClassName,
}: {
  category: Pick<Category, "icon" | "color" | "name" | "code" | "type">;
  size?: "xs" | "sm" | "md";
  showCode?: boolean;
  className?: string;
  textClassName?: string;
}) {
  return (
    <View className={cn("min-w-0 flex-row items-center gap-2.5", className)}>
      <CategoryIcon icon={category.icon} color={category.color} size={size} />
      <View className="min-w-0 flex-1">
        <View className="min-w-0 flex-row items-center gap-1.5">
          <Text numberOfLines={1} className={cn("shrink text-sm font-medium", textClassName)}>
            {category.name}
          </Text>
          {category.type === "CALCULATED" && <Icon as={Calculator} size={14} className="text-primary" accessibilityLabel="Grouped category" />}
        </View>
        {showCode && <Text className="font-mono text-[11px] text-muted-foreground">{category.code}</Text>}
      </View>
    </View>
  );
}

export const ColorDot = ({ color, className }: { color: string; className?: string }) => (
  <View className={cn("h-2.5 w-2.5 rounded-full", className)} style={{ backgroundColor: color }} />
);

export function PageHeader({ title, description, actions, className, children }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  return (
    <View className={cn("mb-5 gap-4", className)}>
      <View className="flex-row items-center justify-between gap-3">
        <View className="min-w-0 flex-1">
          {typeof title === "string" ? <Text accessibilityRole="header" className="text-2xl font-semibold tracking-tight">{title}</Text> : title}
          {description ? typeof description === "string" ? <Text className="mt-1.5 text-sm text-muted-foreground">{description}</Text> : description : null}
        </View>
        {actions ? <View className="flex-row flex-wrap items-center gap-2">{actions}</View> : null}
      </View>
      {children}
    </View>
  );
}

export function EmptyState({ icon = Inbox, title, description, action, className, compact }: { icon?: LucideIcon; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string; compact?: boolean }) {
  return (
    <View className={cn("items-center justify-center px-6", compact ? "py-8" : "py-14", className)}>
      <View className="mb-4">
        <View className="absolute -inset-2 rounded-2xl bg-primary/15" />
        <View className="h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card">
          <Icon as={icon} size={20} className="text-primary" />
        </View>
      </View>
      <Text className="text-center text-[15px] font-semibold">{title}</Text>
      {description ? typeof description === "string" ? <Text className="mt-1 max-w-sm text-center text-sm text-muted-foreground">{description}</Text> : description : null}
      {action ? <View className="mt-5 flex-row flex-wrap justify-center gap-2">{action}</View> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const message = error instanceof Error ? error.message : "An unexpected error occurred.";
  return (
    <Card className={cn("border-destructive/30", className)}>
      <EmptyState
        icon={AlertTriangle}
        title="Couldn't load this data"
        description={
          __DEV__ ? (
            <View className="items-center">
              <Text className="mt-1 max-w-sm text-center text-sm text-muted-foreground">{message}</Text>
              <DevErrorDetails error={error} />
            </View>
          ) : (
            message
          )
        }
        action={onRetry ? <Button variant="outline" icon={RefreshCw} onPress={onRetry}>Try again</Button> : undefined}
      />
    </Card>
  );
}

/** Dev builds only: what was called, where, and what came back, so a failed load can be diagnosed on the device. */
function DevErrorDetails({ error }: { error: unknown }) {
  const e = error as { status?: number; url?: string; name?: string } | null;
  const status = e?.status === undefined ? null : e.status === 0 ? "no response (server unreachable or timed out)" : `HTTP ${e.status}`;
  const rows: [string, string][] = [
    ["Server", API_URL],
    ...(e?.url ? ([["Request", e.url.replace(API_URL, "") || e.url]] as [string, string][]) : []),
    ...(status ? ([["Result", status]] as [string, string][]) : []),
    ...(!status && e?.name ? ([["Error", e.name]] as [string, string][]) : []),
  ];
  return (
    <View className="mt-3 w-full max-w-sm rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2">
      <Text className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Developer details</Text>
      {rows.map(([k, v]) => (
        <View key={k} className="flex-row gap-2">
          <Text className="w-16 font-mono text-[11px] text-muted-foreground">{k}</Text>
          <Text selectable className="flex-1 font-mono text-[11px]">{v}</Text>
        </View>
      ))}
    </View>
  );
}

export function CardSkeleton({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <Card className={cn("p-5", className)}>
      <Skeleton className="h-4 w-1/3" />
      <View className="mt-4 gap-2.5">
        {Array.from({ length: lines }).map((_, i) => (
          <Skeleton key={i} className="h-3.5" style={{ width: `${90 - i * 15}%` }} />
        ))}
      </View>
    </Card>
  );
}

const TONES = {
  primary: ["bg-primary/10", "text-primary"],
  success: ["bg-success/10", "text-success"],
  violet: ["bg-violet-500/10", "text-violet-600 dark:text-violet-400"],
  amber: ["bg-amber-500/10", "text-amber-600 dark:text-amber-400"],
  sky: ["bg-sky-500/10", "text-sky-600 dark:text-sky-400"],
  rose: ["bg-rose-500/10", "text-rose-600 dark:text-rose-400"],
} as const;

export function StatCard({ label, value, sub, icon, tone = "primary", loading, className, onPress }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: LucideIcon; tone?: keyof typeof TONES; loading?: boolean; className?: string; onPress?: () => void }) {
  const [bg, fg] = TONES[tone];
  return (
    <Card className={cn("min-w-0 flex-1 overflow-hidden p-3.5", className)} onTouchEnd={onPress}>
      <View className="flex-row items-start justify-between gap-2">
        <Text className="min-w-0 flex-1 text-xs font-medium leading-snug text-muted-foreground">{label}</Text>
        <View className={cn("h-8 w-8 items-center justify-center rounded-lg", bg)}>
          <Icon as={icon} size={16} className={fg} />
        </View>
      </View>
      {loading ? (
        <View className="mt-auto">
          <Skeleton className="mt-2 h-6 w-2/3" />
          <Skeleton className="mt-2.5 h-3 w-1/2" />
        </View>
      ) : (
        <View className="mt-auto min-w-0">
          {typeof value === "string" || typeof value === "number" ? (
            <Text numberOfLines={1} adjustsFontSizeToFit className="mt-1 text-xl font-semibold tracking-tight">{value}</Text>
          ) : (
            value
          )}
          {sub ? typeof sub === "string" ? <Text numberOfLines={1} className="mt-0.5 text-[11px] text-muted-foreground">{sub}</Text> : sub : null}
        </View>
      )}
    </Card>
  );
}
