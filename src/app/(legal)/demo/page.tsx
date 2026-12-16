import type { Metadata } from "next";
import { DemoView } from "@/components/marketing/demo-view";

export const metadata: Metadata = {
  title: "Live demo: see Totalio with sample data",
  description:
    "Try Totalio without signing up: a sample dashboard, cash and bank balances, a monthly spending report and a 30-second bank statement import. No bank login, no SMS permission.",
  alternates: { canonical: "/demo" },
};

/** Public sample dashboard and report: no account, nothing stored. */
export default function DemoPage() {
  return (
    <>
      <DemoView />
    </>
  );
}
