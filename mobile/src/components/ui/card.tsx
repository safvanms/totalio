import * as React from "react";
import { View, type ViewProps } from "react-native";
import { cn } from "~/lib/utils";
import { Text } from "./text";

type P = ViewProps & { className?: string };

/** Card, as on the website: rounded-xl, border, card background, soft elevation. */
export function Card({ className, style, ...props }: P) {
  return (
    <View
      className={cn("rounded-xl border border-border bg-card", className)}
      style={[{ shadowColor: "#0f172a", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }, style]}
      {...props}
    />
  );
}
export const CardHeader = ({ className, ...p }: P) => <View className={cn("gap-1 p-4", className)} {...p} />;
export const CardContent = ({ className, ...p }: P) => <View className={cn("p-4 pt-0", className)} {...p} />;
export const CardFooter = ({ className, ...p }: P) => <View className={cn("flex-row items-center p-4 pt-0", className)} {...p} />;
export const CardTitle = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <Text className={cn("text-[15px] font-semibold leading-tight tracking-tight", className)}>{children}</Text>
);
export const CardDescription = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <Text className={cn("text-[13px] text-muted-foreground", className)}>{children}</Text>
);
