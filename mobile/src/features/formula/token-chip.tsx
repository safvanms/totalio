import * as React from "react";
import { Pressable, View } from "react-native";
import { AlertCircle, Calculator, HelpCircle, type LucideIcon } from "lucide-react-native";
import { getCategoryIcon } from "@/lib/constants";
import { OPERATOR_GLYPHS, type FormulaToken } from "@/lib/formula/tokens";
import type { Category } from "@/lib/types";
import { Icon, Text } from "~/components/ui";
import { cn } from "~/lib/utils";

export interface ChipProps {
  token: FormulaToken;
  category?: Category;
  value?: number | null;
  formatValue: (n: number | null | undefined) => string;
  selected?: boolean;
  invalid?: boolean;
  onPress?: () => void;
  className?: string;
}

/** One formula token (category block, operator, bracket or number), as the website draws it. */
export function TokenChip({ token, category, value, formatValue, selected, invalid, onPress, className }: ChipProps) {
  const ring = cn(selected && "border-2 border-primary", invalid && "border-2 border-destructive");
  let body: React.ReactNode;
  let label = "";

  if (token.kind === "category") {
    if (!category) {
      label = "Missing category";
      body = (
        <View className={cn("h-12 flex-row items-center gap-2 rounded-xl border border-dashed border-destructive/60 bg-destructive/5 px-3", ring, className)}>
          <Icon as={HelpCircle} size={16} className="text-destructive" />
          <Text className="text-sm text-destructive">Missing category</Text>
        </View>
      );
    } else {
      label = category.name;
      const I = getCategoryIcon(category.icon) as unknown as LucideIcon;
      body = (
        <View
          className={cn("h-12 max-w-[15rem] flex-row items-center gap-2.5 rounded-xl border bg-card py-1.5 pl-1.5 pr-3", ring, className)}
          style={selected || invalid ? undefined : { borderColor: `${category.color}55`, backgroundColor: `${category.color}0f` }}
        >
          <View className="h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: category.color }}>
            <I color="#fff" size={16} strokeWidth={2.4} />
          </View>
          <View className="min-w-0 shrink">
            <View className="min-w-0 flex-row items-center gap-1">
              <Text numberOfLines={1} className="shrink text-[13px] font-semibold">
                {category.name}
              </Text>
              {category.type === "CALCULATED" && <Icon as={Calculator} size={12} className="text-primary" />}
            </View>
            <View className="flex-row items-center gap-1.5">
              <Text className="font-mono text-[11px] text-muted-foreground">{category.code}</Text>
              <Text className="text-[11px] text-muted-foreground">·</Text>
              {value === null ? (
                <View className="flex-row items-center gap-0.5">
                  <Icon as={AlertCircle} size={12} className="text-destructive" />
                  <Text className="text-[11px] text-destructive">error</Text>
                </View>
              ) : (
                <Text numberOfLines={1} className="shrink text-[11px] font-medium text-foreground/80">
                  {formatValue(value)}
                </Text>
              )}
            </View>
          </View>
        </View>
      );
    }
  } else if (token.kind === "operator") {
    label = `operator ${token.op}`;
    body = (
      <View className={cn("h-10 w-10 items-center justify-center rounded-full border-2 border-primary/30 bg-primary/10", ring, className)}>
        <Text className="text-lg font-semibold text-primary">{OPERATOR_GLYPHS[token.op]}</Text>
      </View>
    );
  } else if (token.kind === "lparen" || token.kind === "rparen") {
    label = token.kind === "lparen" ? "open parenthesis" : "close parenthesis";
    body = (
      <View className={cn("h-12 w-7 items-center justify-center rounded-lg bg-muted", ring, className)}>
        <Text className="text-2xl font-light text-muted-foreground">{token.kind === "lparen" ? "(" : ")"}</Text>
      </View>
    );
  } else {
    label = `number ${token.value}`;
    body = (
      <View className={cn("h-10 min-w-10 max-w-[10rem] items-center justify-center rounded-lg border border-dashed border-foreground/25 bg-muted/60 px-3", ring, className)}>
        <Text numberOfLines={1} className="font-mono text-sm font-semibold">
          {String(token.value)}
        </Text>
      </View>
    );
  }

  if (!onPress) return <View accessibilityLabel={label}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!selected }} onPress={onPress} className="active:opacity-80">
      {body}
    </Pressable>
  );
}
