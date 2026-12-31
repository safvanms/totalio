import { HStack, ProgressView, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, monospacedDigit, padding, tint, widgetURL } from "@expo/ui/swift-ui/modifiers";
import type { WidgetEnvironment } from "expo-widgets";
import type { WidgetCard } from "./cards";

/*
 * iOS (SwiftUI) layout shared by the Total balance, Total savings and Budget widgets.
 * The 'widget' directive turns this function into source that runs inside the widget: it can
 * only use its props, the environment and @expo/ui components (imported under their own names),
 * so everything, colours included, is written inline.
 */
export function cardLayout(props: WidgetCard, env: WidgetEnvironment) {
  "widget";
  const dark = env.colorScheme === "dark";
  const toneColor =
    props.tone === "bad" ? (dark ? "#fb7185" : "#e11d48") : props.tone === "warn" ? (dark ? "#fbbf24" : "#d97706") : props.tone === "good" ? (dark ? "#4ade80" : "#16a34a") : dark ? "#a5b4fc" : "#4f46e5";
  const brand = dark ? "#a5b4fc" : "#4f46e5";
  const muted = dark ? "#9ca3af" : "#6b7280";
  const ink = dark ? "#f9fafb" : "#111827";
  const medium = env.widgetFamily === "systemMedium" || env.widgetFamily === "systemLarge";
  const figure = props.state === "ok" || props.state === "hidden";

  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        containerBackground(dark ? "#151827" : "#ffffff", "widget"),
        widgetURL(props.url),
        frame({ maxWidth: 10000, maxHeight: 10000, alignment: "topLeading" }),
      ]}
    >
      <HStack spacing={6}>
        <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(brand), lineLimit(1)]}>{props.title}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 11, weight: "bold", design: "rounded" }), foregroundStyle(muted)]}>Totalio</Text>
      </HStack>
      <Spacer />
      <Text
        modifiers={[
          font({ size: figure ? (medium ? 34 : 28) : 20, weight: "bold", design: "rounded" }),
          foregroundStyle(props.state === "ok" ? ink : muted),
          monospacedDigit(),
          lineLimit(1),
          minimumScaleFactor(0.5),
        ]}
      >
        {props.amount}
      </Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle(props.state === "ok" ? toneColor : muted), lineLimit(2), minimumScaleFactor(0.8)]}>{props.detail}</Text>
      {medium && props.extra ? <Text modifiers={[font({ size: 12 }), foregroundStyle(muted), lineLimit(1), minimumScaleFactor(0.8)]}>{props.extra}</Text> : null}
      {props.progress >= 0 ? <ProgressView value={props.progress} modifiers={[tint(toneColor), padding({ top: 4 })]} /> : null}
    </VStack>
  );
}
