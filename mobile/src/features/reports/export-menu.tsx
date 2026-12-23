import * as React from "react";
import { Platform, Pressable, View } from "react-native";
import { Download, FileSpreadsheet, FileText, Sheet, type LucideIcon } from "lucide-react-native";
import { Button, Dialog, Icon, Text, toast, type ButtonSize, type ButtonVariant } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { errorMessage } from "~/lib/api";
import { runExport, type ExportFormat, type ExportTable } from "./export";

const FORMATS: { value: ExportFormat; label: string; hint: string; icon: LucideIcon }[] = [
  { value: "csv", label: "CSV (.csv)", hint: "Plain text, opens anywhere", icon: FileText },
  { value: "xlsx", label: "Excel (.xlsx)", hint: "One sheet per table", icon: FileSpreadsheet },
  { value: "pdf", label: "PDF (.pdf)", hint: "Ready to print or send", icon: Sheet },
];

/** The website's ExportMenu: pick a format, then the share sheet opens with the file. */
export function ExportMenu({
  getTables,
  filename,
  heading,
  period,
  business,
  label = "Export",
  disabled,
  variant = "outline",
  size = "sm",
  className,
}: {
  getTables: () => ExportTable[] | Promise<ExportTable[]>;
  filename: string;
  heading?: string;
  /** The period at the top right of the PDF; today's date when left out. */
  period?: string;
  /** The Business statement PDF look (Income & Expense), like the tax invoice. */
  business?: boolean;
  label?: string;
  disabled?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  const { money, currency } = useFormat();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<ExportFormat | null>(null);

  const run = async (format: ExportFormat) => {
    setBusy(format);
    try {
      const tables = await getTables();
      if (!tables.length || tables.every((t) => !t.rows.length)) {
        toast.info("Nothing to export for the current filters.");
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      setOpen(false);
      // iOS can't present the share sheet while this sheet is still sliding away.
      await new Promise((r) => setTimeout(r, Platform.OS === "ios" ? 450 : 50));
      await runExport(format, tables, `${filename}-${stamp}`, { formatMoney: (n) => money(n), currencySymbol: currency.symbol, heading, period, business });
    } catch (e) {
      toast.error(`Export failed: ${errorMessage(e)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button variant={variant} size={size} icon={Download} loading={!!busy} disabled={disabled} onPress={() => setOpen(true)} className={className}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="Download as" description={heading} size="sm">
        <View className="gap-1">
          {FORMATS.map((f) => (
            <Pressable
              key={f.value}
              disabled={!!busy}
              onPress={() => run(f.value)}
              accessibilityRole="button"
              className="h-14 flex-row items-center gap-3 rounded-lg px-2 active:bg-accent"
            >
              <View className="h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                <Icon as={f.icon} size={18} className="text-primary" />
              </View>
              <View className="flex-1">
                <Text className="text-[15px] font-medium">{f.label}</Text>
                <Text className="text-xs text-muted-foreground">{f.hint}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </Dialog>
    </>
  );
}
