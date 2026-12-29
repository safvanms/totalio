import * as React from "react";
import { ScrollView, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Check, Lock } from "lucide-react-native";
import type { BillingStatus } from "@/lib/billing";
import { Card, CardContent, Icon, Text } from "~/components/ui";
import { AppRefreshControl } from "~/components/layout/screen";
import { DataExportMenu } from "~/features/data/data-transfer";
import { PAYMENTS } from "~/lib/config";
import { fmtDate } from "./checkout";
import { ChoosePlanAndPay, PaymentFinePrint } from "./billing-ui";

const PERKS = ["Unlimited expenses and categories", "Cash in hand, formulas and reports", "13 months of history, export any time", "Every device, one account"];

/** Payment screen: replaces every page while the plan is locked (the website's Paywall). */
export function Paywall({ plan }: { plan: BillingStatus }) {
  return (
    // grow + justify-center: a short page sits in the middle of the screen; a long one still scrolls from the top.
    <ScrollView className="flex-1" contentContainerClassName="grow items-center justify-center px-4 py-10" refreshControl={<AppRefreshControl />}>
      <LinearGradient colors={["#6366f1", "#8b5cf6", "#7c3aed"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center" }}>
        <Icon as={Lock} size={24} className="text-white" />
      </LinearGradient>
      <Text accessibilityRole="header" className="mt-5 text-center text-2xl font-semibold tracking-tight">
        {plan.expired ? "Your Totalio plan has ended" : "Your free plan has ended"}
      </Text>
      <Text className="mt-2 max-w-md text-center text-sm text-muted-foreground">
        {!PAYMENTS
          ? plan.expired
            ? `Your access ended on ${fmtDate(plan.paidUntil)}. Your data is safe and synced to your account.`
            : `You've added ${plan.entries} entries over ${plan.daysUsed} days. Your data is safe and synced to your account.`
          : plan.expired
            ? `Your access ended on ${fmtDate(plan.paidUntil)}. Renew to pick up right where you left off.`
            : `You've added ${plan.entries} entries over ${plan.daysUsed} days. Upgrade to keep going. Your data is safe and waiting.`}
      </Text>
      {!PAYMENTS ? <Text className="mt-2 max-w-md text-center text-xs text-muted-foreground">Already active on your account? Pull down to refresh.</Text> : null}

      <Card className="mt-6 w-full max-w-xl">
        <CardContent className="p-5">
          <View className="gap-2.5">
            {PERKS.map((p) => (
              <View key={p} className="flex-row items-center gap-2.5">
                <Icon as={Check} size={16} className="text-success" />
                <Text className="flex-1 text-sm">{p}</Text>
              </View>
            ))}
          </View>
          {plan.canPay ? <ChoosePlanAndPay plan={plan} className="mt-6" /> : null}
          <PaymentFinePrint />
        </CardContent>
      </Card>

      <View className="mt-4">
        <DataExportMenu label="Download my data" variant="ghost" />
      </View>
    </ScrollView>
  );
}
