import * as React from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";
import * as Haptics from "expo-haptics";
import { AlertCircle, CheckCircle2, Info } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { Text } from "./text";
import { Icon } from "./icon";

/* The website uses sonner; this is the same API (toast.success / error / info / message). */
type Kind = "success" | "error" | "info";
interface Toast {
  id: number;
  kind: Kind;
  title: string;
  description?: string;
  action?: { label: string; onPress: () => void };
}
const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }));
let seq = 0;

function push(kind: Kind, title: string, opts: { description?: string; action?: Toast["action"]; duration?: number } = {}) {
  const id = ++seq;
  useToasts.setState((s) => ({ list: [...s.list.slice(-2), { id, kind, title, description: opts.description, action: opts.action }] }));
  if (kind === "error") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  if (kind === "success") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  setTimeout(() => dismiss(id), opts.duration ?? (kind === "error" ? 5000 : 3000));
  return id;
}
const dismiss = (id: number) => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) }));

export const toast = Object.assign((title: string, opts?: Parameters<typeof push>[2]) => push("info", title, opts), {
  success: (title: string, opts?: Parameters<typeof push>[2]) => push("success", title, opts),
  error: (title: string, opts?: Parameters<typeof push>[2]) => push("error", title, opts),
  info: (title: string, opts?: Parameters<typeof push>[2]) => push("info", title, opts),
  message: (title: string, opts?: Parameters<typeof push>[2]) => push("info", title, opts),
  dismiss,
});

const ICON = { success: [CheckCircle2, "text-success"], error: [AlertCircle, "text-destructive"], info: [Info, "text-primary"] } as const;

export function Toaster() {
  const list = useToasts((s) => s.list);
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 top-0 z-50 items-center gap-2 px-4" style={{ paddingTop: insets.top + 8 }}>
      {list.map((t) => {
        const [I, color] = ICON[t.kind];
        return (
          <Animated.View key={t.id} entering={FadeInUp.duration(180)} exiting={FadeOutUp.duration(160)} className="w-full max-w-md">
            <Pressable
              accessibilityRole="alert"
              onPress={() => dismiss(t.id)}
              className="flex-row items-start gap-3 rounded-xl border border-border bg-popover px-4 py-3"
              style={{ shadowColor: "#0f172a", shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}
            >
              <Icon as={I} size={18} className={cn("mt-0.5", color)} />
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-medium">{t.title}</Text>
                {t.description ? <Text className="mt-0.5 text-[13px] text-muted-foreground">{t.description}</Text> : null}
              </View>
              {t.action ? (
                <Pressable onPress={() => { t.action!.onPress(); dismiss(t.id); }} className="rounded-md bg-primary px-2.5 py-1">
                  <Text className="text-xs font-semibold text-primary-foreground">{t.action.label}</Text>
                </Pressable>
              ) : null}
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}
