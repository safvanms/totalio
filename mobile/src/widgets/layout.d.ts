import type { WidgetEnvironment } from "expo-widgets";
import type { WidgetCard } from "./cards";

/** layout.ios.tsx / layout.android.tsx (picked by the bundler for each platform). */
export declare function cardLayout(props: WidgetCard, env: WidgetEnvironment): React.JSX.Element;
