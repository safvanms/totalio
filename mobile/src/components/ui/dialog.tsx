import * as React from "react";
import { Keyboard, KeyboardAvoidingView, LayoutAnimation, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { X } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { Text } from "./text";
import { Icon } from "./icon";
import { Toaster } from "./toast";

/**
 * The website's Dialog as it looks on phones: a bottom sheet with a grab
 * handle, header (title, description, close), a scrolling body and a footer
 * bar (border-t bg-muted/30) with the actions side by side.
 *
 *   <Dialog open={open} onOpenChange={setOpen} title="Add money" footer={<>…buttons…</>}>
 *     …fields…
 *   </Dialog>
 */
/**
 * iOS: the keyboard's height while it's up. A sheet pads itself by this much, so the
 * sheet's own colour runs down behind the keyboard. Padding the outside instead left
 * a see-through gap above iOS's floating, rounded keyboard.
 */
function useIOSKeyboardHeight(active: boolean) {
  const [height, setHeight] = React.useState(0);
  React.useEffect(() => {
    if (!active || Platform.OS !== "ios") return;
    const animate = (duration: number) => LayoutAnimation.configureNext({ duration: duration || 250, update: { type: LayoutAnimation.Types.keyboard } });
    const show = Keyboard.addListener("keyboardWillShow", (e) => {
      animate(e.duration);
      setHeight(e.endCoordinates.height);
    });
    const hide = Keyboard.addListener("keyboardWillHide", (e) => {
      animate(e.duration);
      setHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
      setHeight(0);
    };
  }, [active]);
  return height;
}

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
  popup = false,
  tapToClose = true,
  titleAlign,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  hideClose?: boolean;
  /** "full" takes the most a sheet may (70% of the screen: long forms, lists); the others fit their content up to that */
  size?: "sm" | "md" | "lg" | "full";
  /** Wrap the body in a ScrollView (turn off when the body has its own list) */
  scroll?: boolean;
  /** Tapping outside / back button closes it */
  dismissable?: boolean;
  bodyClassName?: string;
  /** A centred pop-up (short forms) instead of a sheet from the bottom */
  popup?: boolean;
  /** Tapping the dim outside or the grab bar closes it. Off for forms people fill in (a stray tap would lose
   * what they typed): then only swiping the sheet down (or Android's back) closes it. */
  tapToClose?: boolean;
  /** Sheets centre their title and description; "start" keeps them on the left (a header with a photo and name). Pop-ups stay on the left. */
  titleAlign?: "center" | "start";
}) {
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  // iOS bottom sheets handle the keyboard themselves (see useIOSKeyboardHeight); Android and centred pop-ups use KeyboardAvoidingView.
  const sheetIOS = Platform.OS === "ios" && !popup;
  const keyboard = useIOSKeyboardHeight(open && sheetIOS);
  const close = () => {
    if (dismissable) onOpenChange(false);
  };
  // Sheets close by swiping down (or tapping outside), so only pop-ups and sheets that can't be swiped away keep the X.
  const showClose = !hideClose && (popup || !dismissable);
  const centred = (titleAlign ?? (popup ? "start" : "center")) === "center";

  /*
   * A sheet moves itself (the modal only appears and disappears), so the dim behind it covers the
   * whole screen and stays put while the sheet slides: it rises on a no-bounce spring like iOS's own
   * sheets, follows the finger when swiped down, and slides away on close. drag is how far below its
   * resting place the sheet is; the dim holds until the sheet is 90% of the way out, then fades.
   */
  const drag = useSharedValue(screenH);
  const sheetH = useSharedValue(600);
  // The modal stays up after open turns false, until the sheet has slid away.
  const [closing, setClosing] = React.useState(false);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setClosing(!open && !popup);
  }
  React.useEffect(() => {
    if (popup) return;
    if (open) {
      drag.set(withSpring(0, { damping: 34, stiffness: 300, mass: 1 }));
      return;
    }
    const done = () => setClosing(false);
    drag.set(
      withTiming(Math.max(sheetH.get(), 200) + 40, { duration: 260, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (!finished) return;
        drag.set(screenH);
        scheduleOnRN(done);
      }),
    );
  }, [open, popup, drag, sheetH, screenH]);
  // Swipe down on the grab bar or the title to close the sheet (as in iOS and Android's own sheets).
  const swipe = React.useMemo(() => {
    const dismiss = () => onOpenChange(false);
    return Gesture.Pan()
        .enabled(dismissable && !popup)
        .activeOffsetY(6)
        .failOffsetX([-24, 24])
        .onUpdate((e) => {
          // Down follows the finger; up gives a little, then stops.
          drag.set(e.translationY > 0 ? e.translationY : Math.max(-16, e.translationY * 0.2));
        })
        .onEnd((e) => {
          const h = sheetH.get();
          // Far enough, or flicked: close (the sheet slides on from where the finger let go).
          if (e.translationY > Math.min(140, h * 0.3) || (e.velocityY > 900 && e.translationY > 0)) scheduleOnRN(dismiss);
          else drag.set(withSpring(0, { damping: 30, stiffness: 340 }));
        });
  }, [dismissable, popup, drag, sheetH, onOpenChange]);
  const sheetMove = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  const backdropFade = useAnimatedStyle(() => {
    const h = sheetH.value;
    return { opacity: popup ? 1 : interpolate(drag.value, [0, h * 0.9, h], [1, 0.8, 0], "clamp") };
  });
  return (
    <Modal visible={open || closing} transparent animationType={popup ? "fade" : "none"} statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      {/* A modal is its own window: gestures inside it need their own root (Android). */}
      <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView enabled={!sheetIOS} behavior={Platform.OS === "ios" ? "padding" : "height"} className={cn("flex-1", popup ? "items-center justify-center px-4" : "justify-end")}>
        {/* The dim covers the whole screen, behind the sheet as well, so dragging the sheet down never uncovers a bright strip. */}
        <Animated.View style={backdropFade} className="absolute inset-0">
          <Pressable accessible={tapToClose} accessibilityLabel="Close" className="flex-1 bg-slate-950/50" onPress={tapToClose ? close : undefined} />
        </Animated.View>
        <Animated.View
          onLayout={(e) => sheetH.set(e.nativeEvent.layout.height)}
          className={cn(
            "w-full overflow-hidden border border-border bg-card",
            // Sheets never rise past 70% of the screen: "full" is exactly that tall, the rest fit their content up to it.
            popup ? "max-h-[85%] max-w-md rounded-2xl" : size === "full" ? "h-[70%]" : "max-h-[70%]",
          )}
          style={[
            sheetMove,
            // Rounded top corners on every sheet, set directly so nothing can flatten them.
            popup ? null : { borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: "continuous" },
            {
            shadowColor: "#000",
            shadowOpacity: 0.25,
            shadowRadius: 24,
            elevation: 24,
            paddingBottom: keyboard,
            // The keyboard's padding counts towards the sheet's height: let it grow up to the status bar, so the
            // fields keep their room instead of being squeezed into a sliver above the keyboard. The part above
            // the keyboard still stays under 70% of the screen.
            ...(keyboard > 0 ? { maxHeight: screenH - insets.top - 8 } : null),
            },
          ]}
        >
          <GestureDetector gesture={swipe}>
          <View>
          {popup ? (
            <View className="h-2" />
          ) : (
            // The grab bar: swipe it down to close. For screen readers it is the sheet's Close button.
            <Pressable
              accessible={dismissable}
              accessibilityRole="button"
              accessibilityLabel="Close"
              accessibilityHint="Or swipe down to close"
              onPress={tapToClose ? close : undefined}
              // Screen readers can always close it from here, even when a tap on the bar doesn't.
              accessibilityActions={[{ name: "activate" }]}
              onAccessibilityAction={(e) => e.nativeEvent.actionName === "activate" && close()}
              className="items-center pb-1 pt-2.5"
            >
              <View className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
            </Pressable>
          )}
          {title || showClose ? (
            <View className={cn("flex-row items-start gap-3 px-5 pt-3", centred ? "pb-5" : "pb-3")}>
              {/* Balances the X on the right, so a centred title sits in the middle of the sheet */}
              {centred && showClose && <View className="h-9 w-9" />}
              <View className={cn("min-w-0 flex-1 gap-1", centred && "items-center")}>
                {typeof title === "string" ? <Text className={cn("text-lg font-semibold tracking-tight", centred && "text-center")}>{title}</Text> : title}
                {typeof description === "string" ? <Text className={cn("text-sm text-muted-foreground", centred && "text-center")}>{description}</Text> : description}
              </View>
              {showClose && (
                <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => onOpenChange(false)} className="h-9 w-9 items-center justify-center rounded-lg active:bg-accent">
                  <Icon as={X} size={18} className="text-muted-foreground" />
                </Pressable>
              )}
            </View>
          ) : null}
          </View>
          </GestureDetector>
          {scroll ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              // A full-height sheet: the body fills it, so the footer sits at the bottom (not halfway up with blank space below).
              className={size === "full" ? "min-h-0 flex-1" : "shrink grow-0"}
              contentContainerClassName={cn("gap-4 px-5 py-2", bodyClassName)}>
              {children}
            </ScrollView>
          ) : (
            // Only a full-height sheet has room to flex into; in a content-sized sheet flex-1 collapses to 0 and the body vanishes.
            <View className={cn("px-5 py-2", size === "full" && "min-h-0 flex-1", bodyClassName)}>{children}</View>
          )}
          {footer ? (
            <View className="flex-row flex-wrap justify-end gap-2 border-t border-border bg-muted/30 px-5 pt-4" style={{ paddingBottom: popup ? 16 : keyboard > 0 ? 10 : Math.max(16, insets.bottom + 8) }}>
              {footer}
            </View>
          ) : (
            <View style={{ height: popup ? 16 : keyboard > 0 ? 12 : Math.max(16, insets.bottom) }} />
          )}
        </Animated.View>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
      {/* A modal covers the app's own toasts, so they're shown in it too (same place, on top). */}
      <Toaster />
    </Modal>
  );
}
