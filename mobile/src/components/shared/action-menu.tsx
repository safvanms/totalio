import * as React from "react";
import { Pressable, View } from "react-native";
import { MoreHorizontal, MoreVertical, type LucideIcon } from "lucide-react-native";
import { Dialog, Icon, Text } from "~/components/ui";
import { cn } from "~/lib/utils";

export type MenuAction = { icon: LucideIcon; label: string; onPress: () => void; destructive?: boolean; disabled?: boolean };

/** Title, optional subtitle, optional leading picture (a ledger icon, a bank tile…). */
export type SheetHeader = { title: React.ReactNode; subtitle?: React.ReactNode; leading?: React.ReactNode };

function Header({ title, subtitle, leading }: SheetHeader) {
  return (
    <View className="min-w-0 flex-row items-center gap-3">
      {leading}
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-[17px] font-semibold">
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** A soft square with an icon, for a sheet header (when there's no picture of its own). */
export function SheetGlyph({ icon, destructive }: { icon: LucideIcon; destructive?: boolean }) {
  return (
    <View className={cn("h-10 w-10 items-center justify-center rounded-xl", destructive ? "bg-destructive/10" : "bg-primary/10")}>
      <Icon as={icon} size={20} className={destructive ? "text-destructive" : "text-primary"} />
    </View>
  );
}

function Group({ actions, run }: { actions: MenuAction[]; run: (a: MenuAction) => void }) {
  return (
    <View className="overflow-hidden rounded-2xl border border-border bg-card">
      {actions.map((a, i) => (
        <Pressable
          key={a.label}
          accessibilityRole="menuitem"
          accessibilityState={{ disabled: !!a.disabled }}
          disabled={a.disabled}
          onPress={() => run(a)}
          className={cn("h-14 flex-row items-center gap-3.5 px-3.5 active:bg-accent", a.disabled && "opacity-50")}
        >
          <View className={cn("h-9 w-9 items-center justify-center rounded-[10px]", a.destructive ? "bg-destructive/10" : "bg-primary/10")}>
            <Icon as={a.icon} size={18} strokeWidth={2.1} className={a.destructive ? "text-destructive" : "text-primary"} />
          </View>
          <Text className={cn("flex-1 text-[16px] font-medium", a.destructive && "text-destructive")}>{a.label}</Text>
          {/* Hairline between rows, starting after the icon */}
          {i > 0 ? <View pointerEvents="none" className="absolute left-[64px] right-0 top-0 h-px bg-border" /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Exactly two actions (Edit | Delete, Rename | Delete…): two cards side by side, icon above the name. */
function Pair({ actions, run }: { actions: MenuAction[]; run: (a: MenuAction) => void }) {
  return (
    <View className="flex-row gap-3">
      {actions.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="menuitem"
          accessibilityState={{ disabled: !!a.disabled }}
          disabled={a.disabled}
          onPress={() => run(a)}
          className={cn(
            "flex-1 items-center justify-center gap-2.5 rounded-2xl border px-3 py-5",
            a.destructive ? "border-destructive/25 bg-destructive/5 active:bg-destructive/10" : "border-border bg-card active:bg-accent",
            a.disabled && "opacity-50",
          )}
        >
          <View className={cn("h-11 w-11 items-center justify-center rounded-full", a.destructive ? "bg-destructive/10" : "bg-primary/10")}>
            <Icon as={a.icon} size={20} strokeWidth={2.1} className={a.destructive ? "text-destructive" : "text-primary"} />
          </View>
          <Text numberOfLines={1} className={cn("text-[15px] font-semibold", a.destructive && "text-destructive")}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The phone's "⋯" menu: a bottom sheet with a header, the actions in a rounded
 * group (icon tiles), and destructive ones (Delete) in a group of their own.
 * With exactly two actions they sit side by side instead.
 * The sheet closes before an action runs, so the action can open its own
 * sheet or alert (two Modals at once misbehave on iOS).
 */
export function ActionSheet({ open, onOpenChange, actions, ...header }: SheetHeader & { open: boolean; onOpenChange: (o: boolean) => void; actions: MenuAction[] }) {
  const run = (a: MenuAction) => {
    onOpenChange(false);
    setTimeout(a.onPress, 320);
  };
  const normal = actions.filter((a) => !a.destructive);
  const danger = actions.filter((a) => a.destructive);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="sm" title={header.title ? <Header {...header} /> : undefined} bodyClassName="gap-3 pb-4 pt-1">
      {actions.length === 2 ? (
        <Pair actions={[...normal, ...danger]} run={run} />
      ) : (
        <>
          {normal.length ? <Group actions={normal} run={run} /> : null}
          {danger.length ? <Group actions={danger} run={run} /> : null}
        </>
      )}
    </Dialog>
  );
}

/**
 * A "⋯" button that opens an ActionSheet.
 *
 *   <ActionMenu label="Actions for Food" title="Food" subtitle="C1" leading={<CategoryIcon … />} actions={[…]} />
 */
export function ActionMenu({
  label,
  actions,
  vertical,
  variant = "ghost",
  className,
  ...header
}: SheetHeader & {
  label: string;
  actions: MenuAction[];
  vertical?: boolean;
  /** ghost: a plain icon; round: a raised white circle (on a picture or tinted header). */
  variant?: "ghost" | "round";
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={8}
        onPress={() => setOpen(true)}
        className={cn(
          "items-center justify-center",
          variant === "round" ? "h-10 w-10 rounded-full border border-border bg-card shadow-sm shadow-black/10 active:bg-accent" : "h-9 w-9 rounded-lg active:bg-accent",
          className,
        )}
      >
        <Icon as={vertical ? MoreVertical : MoreHorizontal} size={variant === "round" ? 20 : 18} className={variant === "round" ? "text-foreground" : "text-muted-foreground"} />
      </Pressable>
      <ActionSheet open={open} onOpenChange={setOpen} actions={actions} {...header} />
    </>
  );
}
