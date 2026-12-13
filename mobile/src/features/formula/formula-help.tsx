import * as React from "react";
import { Pressable, View } from "react-native";
import { AlertTriangle, CalendarRange, Info, Layers, MousePointerClick, RefreshCw, Sigma, type LucideIcon } from "lucide-react-native";
import { Button, Dialog, Icon, Text } from "~/components/ui";
import { useTerms } from "~/hooks/use-terms";
import { cn } from "~/lib/utils";

function Chip({ children, tone = "cat" }: { children: string; tone?: "cat" | "op" | "num" | "calc" }) {
  return (
    <View
      className={cn(
        "h-6 items-center justify-center rounded-md border px-1.5",
        tone === "cat" && "border-sky-500/30 bg-sky-500/10",
        tone === "calc" && "border-primary/30 bg-primary/10",
        tone === "op" && "border-border bg-muted",
        tone === "num" && "border-amber-500/30 bg-amber-500/10",
      )}
    >
      <Text
        className={cn(
          "font-mono text-[12px] font-semibold",
          tone === "cat" && "text-sky-700 dark:text-sky-300",
          tone === "calc" && "text-primary",
          tone === "num" && "text-amber-700 dark:text-amber-300",
        )}
      >
        {children}
      </Text>
    </View>
  );
}

function Section({ icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <View className="flex-row gap-3">
      <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
        <Icon as={icon} size={16} className="text-primary" />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-sm font-semibold">{title}</Text>
        {children}
      </View>
    </View>
  );
}

const P = ({ children }: { children: React.ReactNode }) => <Text className="text-sm text-muted-foreground">{children}</Text>;

/** ⓘ next to the builder's title: the website's "How the formula builder works" guide. */
export function FormulaHelpButton() {
  const [open, setOpen] = React.useState(false);
  const t = useTerms();
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="How the formula builder works" hitSlop={8} onPress={() => setOpen(true)} className="h-8 w-8 items-center justify-center rounded-full active:bg-muted">
        <Icon as={Info} size={18} className="text-muted-foreground" />
      </Pressable>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="lg"
        title={
          <View className="flex-row items-center gap-2">
            <Icon as={Sigma} size={20} className="text-primary" />
            <Text className="text-lg font-semibold tracking-tight">How the {t.builder.toLowerCase()} works</Text>
          </View>
        }
        description={`Combine your ${t.categories} into a ${t.calculated} that totals itself.`}
        bodyClassName="gap-5 pb-5"
        footer={<Button onPress={() => setOpen(false)}>Got it</Button>}
      >
        <View className="rounded-xl border border-border bg-muted/40 p-4">
          <Text className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Example</Text>
          <Text className="mt-2 text-sm">
            <Text className="text-sm font-semibold">All Tickets</Text> = Train Tickets + Bus Tickets + Flight Tickets
          </Text>
          <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
            <Chip tone="calc">C8</Chip>
            <Text className="text-muted-foreground">=</Text>
            <Chip>C1</Chip>
            <Chip tone="op">+</Chip>
            <Chip>C2</Chip>
            <Chip tone="op">+</Chip>
            <Chip>C3</Chip>
          </View>
          <Text className="mt-2 text-xs text-muted-foreground">
            If Train is ₹4,090, Bus ₹1,980 and Flight ₹7,040 this month, All Tickets shows ₹13,110. Add one more train ticket and it updates by itself.
          </Text>
        </View>
        <Section icon={MousePointerClick} title="Building a formula">
          <P>1. Pick “New {t.calculated}” at the top, or choose an existing one to edit.</P>
          <P>2. Tap a {t.category} in the {t.Categories} list to add it at the blinking bar.</P>
          <P>3. Put operators between them, and brackets where needed.</P>
          <P>4. Give it a name, icon and colour, check the live result, then save.</P>
          <P>Tap a block in the workspace to select it, then move, change or remove it. Tap a gap between blocks to insert there.</P>
        </Section>
        <Section icon={Layers} title="Building blocks">
          <View className="flex-row items-start gap-2">
            <Chip>C1</Chip>
            <View className="flex-1">
              <P>An expense {t.category}: its total for the period.</P>
            </View>
          </View>
          <View className="flex-row items-start gap-2">
            <Chip tone="calc">C8</Chip>
            <View className="flex-1">
              <P>Another {t.calculated}. Formulas can build on each other.</P>
            </View>
          </View>
          <View className="flex-row items-start gap-2">
            <View className="flex-row gap-1">
              <Chip tone="op">+</Chip>
              <Chip tone="op">−</Chip>
              <Chip tone="op">×</Chip>
              <Chip tone="op">÷</Chip>
            </View>
            <View className="flex-1">
              <P>Add, subtract, multiply, divide. × and ÷ are worked out before + and −.</P>
            </View>
          </View>
          <View className="flex-row items-start gap-2">
            <View className="flex-row gap-1">
              <Chip tone="op">(</Chip>
              <Chip tone="op">)</Chip>
            </View>
            <View className="flex-1">
              <P>Brackets group parts so they're worked out first.</P>
            </View>
          </View>
          <View className="flex-row items-start gap-2">
            <Chip tone="num">1.18</Chip>
            <View className="flex-1">
              <P>A fixed number, via the # button. For example, (C1 + C2) × 1.18 adds 18% tax, and C7 ÷ 12 gives a monthly share.</P>
            </View>
          </View>
        </Section>
        <Section icon={CalendarRange} title="Totals follow the period you pick">
          <P>The result uses only the expenses in the selected period. Each {t.category} is totalled first, then the formula is applied.</P>
        </Section>
        <Section icon={RefreshCw} title="Always up to date">
          <P>Formulas are saved, not their results. Whenever you add, edit or delete an expense, every {t.calculated} that uses it is worked out again.</P>
        </Section>
        <Section icon={AlertTriangle} title="Checks that keep it correct">
          <P>• The formula must be complete. A missing bracket, or two operators in a row, is highlighted with a hint.</P>
          <P>• A formula can't refer to itself, directly or through another {t.calculated}. The builder blocks these loops.</P>
          <P>• Dividing by a {t.category} that is 0 in the period shows a warning instead of a wrong number.</P>
          <P>• A {t.category} used in a formula can't be deleted until you remove it from the formula.</P>
        </Section>
      </Dialog>
    </>
  );
}
