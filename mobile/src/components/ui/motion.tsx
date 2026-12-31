import * as React from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition } from "react-native-reanimated";

/*
 * iOS-style list motion, as in Apple's own lists: a row that's removed fades out while
 * the rows below glide up into its place, a new row fades in, and rows that change size
 * or move ease to their new place. iOS only; on Android a Motion is a plain View.
 *
 *   {items.map((e) => <Motion key={e.id}><Row … /></Motion>)}
 */

const IOS = Platform.OS === "ios";
const EASE = Easing.bezier(0.25, 0.1, 0.25, 1);
export const ENTER = FadeIn.duration(260).easing(EASE);
export const EXIT = FadeOut.duration(200).easing(EASE);
/** Rows gliding to their new place (also FlatList's itemLayoutAnimation). */
export const MOVE = LinearTransition.duration(300).easing(EASE);

export function Motion({ children, className, style }: { children: React.ReactNode; className?: string; style?: StyleProp<ViewStyle> }) {
  if (!IOS)
    return (
      <View className={className} style={style}>
        {children}
      </View>
    );
  return (
    <Animated.View entering={ENTER} exiting={EXIT} layout={MOVE} className={className} style={style}>
      {children}
    </Animated.View>
  );
}

/** Rows already there when a page opens just appear; only rows added later fade in. */
export function MotionScope({ children }: { children: React.ReactNode }) {
  return IOS ? <LayoutAnimationConfig skipEntering>{children}</LayoutAnimationConfig> : <>{children}</>;
}

export const IOS_MOTION = IOS;
