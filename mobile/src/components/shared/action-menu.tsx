import * as React from "react";
import { Pressable, View } from "react-native";
import { MoreHorizontal, MoreVertical, type LucideIcon } from "lucide-react-native";
import { Dialog, Icon, Text } from "~/components/ui";
import { cn } from "~/lib/utils";

export type MenuAction = { icon: LucideIcon; label: string; onPress: () => void; destructive?: boolean; disabled?: boolean; separated?: boolean };

export function ActionRow({ icon, label, onPress, destructive, disabled }: Omit<MenuAction, "separated">) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      disabled={disabled}
      onPress={onPress}
      className={cn("h-12 flex-row items-center gap-3 rounded-lg px-3 active:bg-accent", disabled && "opacity-50")}
    >
      <Icon as={icon} size={18} className={destructive ? "text-destructive" : "text-foreground"} />
      <Text className={cn("text-[15px] font-medium", destructive && "text-destructive")}>{label}</Text>
    </Pressable>
  );
}

/**
 * A "⋯" button that opens a small bottom sheet of actions (Edit, Delete…).
 * The sheet closes before an action runs, so the action can open its own
 * sheet or alert (two Modals at once misbehave on iOS).
 *
 *   <ActionMenu label="Actions for Food" title={<CategoryLabel … />} actions={[…]} />
 */
export function ActionMenu({
  label,
  title,
  actions,
  vertical,
  variant = "ghost",
  className,
}: {
  label: string;
  title: React.ReactNode;
  actions: MenuAction[];
  vertical?: boolean;
  /** ghost: a plain icon; round: a raised white circle (on a picture or tinted header). */
  variant?: "ghost" | "round";
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const run = (fn: () => void) => () => {
    setOpen(false);
    setTimeout(fn, 250);
  };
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
      <Dialog open={open} onOpenChange={setOpen} size="sm" title={title}>
        <View className="gap-0.5 pb-2">
          {actions.map(({ separated, onPress, ...a }) => (
            <React.Fragment key={a.label}>
              {separated ? <View className="my-1 h-px bg-border" /> : null}
              <ActionRow {...a} onPress={run(onPress)} />
            </React.Fragment>
          ))}
        </View>
      </Dialog>
    </>
  );
}
