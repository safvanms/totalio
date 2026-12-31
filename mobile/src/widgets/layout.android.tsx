import { Column, LinearProgressIndicator, Row, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, paddingAll } from "@expo/ui/jetpack-compose/modifiers";
import type { WidgetEnvironment } from "expo-widgets";
import type { WidgetCard } from "./cards";

/*
 * Android layout shared by the Total balance, Total savings and Budget widgets (see layout.ios.tsx).
 * Android widgets support a smaller set of components and modifiers: Column/Row/Text/progress,
 * background, corner radius, size, padding and openURL.
 */
export function cardLayout(props: WidgetCard, env: WidgetEnvironment) {
  "widget";
  const dark = env.colorScheme === "dark";
  const toneColor =
    props.tone === "bad" ? (dark ? "#fb7185" : "#e11d48") : props.tone === "warn" ? (dark ? "#fbbf24" : "#d97706") : props.tone === "good" ? (dark ? "#4ade80" : "#16a34a") : dark ? "#a5b4fc" : "#4f46e5";
  const brand = dark ? "#a5b4fc" : "#4f46e5";
  const muted = dark ? "#9ca3af" : "#6b7280";
  const ink = dark ? "#f9fafb" : "#111827";
  const figure = props.state === "ok" || props.state === "hidden";

  return (
    <Column
      verticalArrangement="spaceBetween"
      modifiers={[fillMaxSize(), background(dark ? "#151827" : "#ffffff"), cornerRadius(20), paddingAll(14), openURL(props.url)]}
    >
      <Row horizontalArrangement="spaceBetween" modifiers={[fillMaxWidth()]}>
        <Text color={brand} maxLines={1} style={{ fontSize: 13, fontWeight: "600" }}>
          {props.title}
        </Text>
        <Text color={muted} maxLines={1} style={{ fontSize: 11, fontWeight: "700" }}>
          Totalio
        </Text>
      </Row>
      <Column>
        <Text color={props.state === "ok" ? ink : muted} maxLines={1} style={{ fontSize: figure ? 26 : 18, fontWeight: "700" }}>
          {props.amount}
        </Text>
        <Text color={props.state === "ok" ? toneColor : muted} maxLines={2} style={{ fontSize: 12 }}>
          {props.detail}
        </Text>
        {props.extra ? (
          <Text color={muted} maxLines={1} style={{ fontSize: 12 }}>
            {props.extra}
          </Text>
        ) : null}
      </Column>
      {props.progress >= 0 ? (
        <LinearProgressIndicator progress={props.progress} color={toneColor} trackColor={dark ? "#2a2f45" : "#e5e7eb"} modifiers={[fillMaxWidth(), height(6)]} />
      ) : (
        <Text style={{ fontSize: 1 }}> </Text>
      )}
    </Column>
  );
}
