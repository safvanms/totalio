import { Stack } from "expo-router";

/**
 * The Expenses tab: "By category" and "History" switch in place (ExpensesNav),
 * under the tab header, so the tab bar and the + stay on screen for both.
 */
export default function ExpensesLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: "none", contentStyle: { backgroundColor: "transparent" } }} />;
}
