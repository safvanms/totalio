import * as React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { Text } from "./text";
import { Icon } from "./icon";

/**
 * The website's Dialog as it looks on phones: a bottom sheet with a grab
 * handle, header (title, description, close), a scrolling body and a footer
 * bar (border-t bg-muted/30) with the actions side by side.
 *
 *   <Dialog open={open} onOpenChange={setOpen} title="Add money" footer={<>…buttons…</>}>
 *     …fields…
 *   </Dialog>
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
  hideClose,
  size = "md",
  scroll = true,
  dismissable = true,
  bodyClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  hideClose?: boolean;
  /** "full" takes the whole height (long forms, lists) */
  size?: "sm" | "md" | "lg" | "full";
  /** Wrap the body in a ScrollView (turn off when the body has its own list) */
  scroll?: boolean;
  /** Tapping outside / back button closes it */
  dismissable?: boolean;
  bodyClassName?: string;
}) {
  const insets = useSafeAreaInsets();
  const close = () => {
    if (dismissable) onOpenChange(false);
  };
  return (
    <Modal visible={open} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1">
        <Pressable accessibilityLabel="Close" className="flex-1 bg-slate-950/50" onPress={close} />
        <View
          className={cn("w-full overflow-hidden rounded-t-2xl border border-border bg-card", size === "full" ? "h-[94%]" : size === "lg" ? "max-h-[92%]" : "max-h-[88%]")}
          style={{ shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 24, elevation: 24 }}
        >
          <View className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-muted" />
          {title || !hideClose ? (
            <View className="flex-row items-start gap-3 px-5 pb-3 pt-3">
              <View className="min-w-0 flex-1 gap-1">
                {typeof title === "string" ? <Text className="text-lg font-semibold tracking-tight">{title}</Text> : title}
                {typeof description === "string" ? <Text className="text-sm text-muted-foreground">{description}</Text> : description}
              </View>
              {!hideClose && (
                <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => onOpenChange(false)} className="h-9 w-9 items-center justify-center rounded-lg active:bg-accent">
                  <Icon as={X} size={18} className="text-muted-foreground" />
                </Pressable>
              )}
            </View>
          ) : null}
          {scroll ? (
            <ScrollView keyboardShouldPersistTaps="handled" className="shrink grow-0" contentContainerClassName={cn("gap-4 px-5 py-2", bodyClassName)}>
              {children}
            </ScrollView>
          ) : (
            // Only a full-height sheet has room to flex into; in a content-sized sheet flex-1 collapses to 0 and the body vanishes.
            <View className={cn("px-5 py-2", size === "full" && "min-h-0 flex-1", bodyClassName)}>{children}</View>
          )}
          {footer ? (
            <View className="flex-row flex-wrap justify-end gap-2 border-t border-border bg-muted/30 px-5 pt-4" style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}>
              {footer}
            </View>
          ) : (
            <View style={{ height: Math.max(16, insets.bottom) }} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
