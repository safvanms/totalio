import * as React from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import Animated, { FadeOut } from "react-native-reanimated";
import { useIsFetching } from "@tanstack/react-query";
import { useTheme } from "~/lib/theme";
import { useWelcome } from "~/stores/welcome-store";
import { LOADER_SVG } from "./loader-svg";

/** Shown at least this long, so it never just flickers */
const MIN_MS = 900;
/** And never longer than this, whatever is still loading */
const MAX_MS = 6000;
const SIZE = 64;

/**
 * The website's animated logo (loader.svg) over the whole screen right after a
 * successful sign-in, until the first data has loaded. Drawn in a tiny web view,
 * because the logo's animation is CSS inside the SVG.
 */
export function WelcomeLoader() {
  const since = useWelcome((s) => s.since);
  const done = useWelcome((s) => s.done);
  const fetching = useIsFetching();
  const { colors } = useTheme();
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    if (since === null) return;
    const elapsed = Date.now() - since;
    if ((fetching === 0 && elapsed >= MIN_MS) || elapsed >= MAX_MS) {
      done();
      return;
    }
    const t = setTimeout(() => setTick((n) => n + 1), fetching === 0 ? MIN_MS - elapsed : Math.min(MAX_MS - elapsed, 500));
    return () => clearTimeout(t);
  }, [since, fetching, tick, done]);

  const html = React.useMemo(
    () =>
      `<!DOCTYPE html><html><head><meta name="viewport" content="width=${SIZE}, initial-scale=1"/><style>html,body{margin:0;background:transparent;overflow:hidden}svg{width:${SIZE}px;height:${SIZE}px;display:block}</style></head><body>${LOADER_SVG}</body></html>`,
    [],
  );

  if (since === null) return null;
  return (
    <Animated.View exiting={FadeOut.duration(200)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, alignItems: "center", justifyContent: "center", zIndex: 90 }]} accessibilityRole="progressbar" accessibilityLabel="Loading">
      <View style={{ width: SIZE, height: SIZE }} pointerEvents="none">
        <WebView source={{ html }} originWhitelist={["*"]} style={{ width: SIZE, height: SIZE, backgroundColor: "transparent" }} scrollEnabled={false} javaScriptEnabled={false} />
      </View>
    </Animated.View>
  );
}
