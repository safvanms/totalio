import * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { WebView } from "react-native-webview";
import { Download } from "lucide-react-native";
import { Button, Dialog, Text, toast } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { errorMessage } from "~/lib/api";
import { formatMoneyFixed } from "@/lib/money";
import type { InvoicePage } from "@/lib/tax-invoice";
import { invoicePreviewHtml, shareTaxInvoice } from "./pdf";

/**
 * Shows an invoice exactly as its PDF prints (the same page the PDF is made from), without saving anything.
 * `save` adds a Save PDF button.
 */
export function InvoicePreviewDialog({ page, onClose, save = false }: { page: InvoicePage | null; onClose: () => void; save?: boolean }) {
  const { date, currency } = useFormat();
  // The result belongs to the invoice it was made for: a new invoice shows the loader until its own is ready.
  const [built, setBuilt] = React.useState<{ for: InvoicePage; html?: string; failed?: string } | null>(null);
  const html = built?.for === page ? (built.html ?? null) : null;
  const failed = built?.for === page ? (built.failed ?? null) : null;
  const [saving, setSaving] = React.useState(false);
  const money = React.useCallback((n: number) => formatMoneyFixed(n, currency.code), [currency.code]);

  React.useEffect(() => {
    if (!page) return;
    let live = true;
    invoicePreviewHtml(page, money, date)
      .then((h) => live && setBuilt({ for: page, html: h }))
      .catch((e: unknown) => live && setBuilt({ for: page, failed: `Couldn't make the preview. ${errorMessage(e)}` }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only for a new invoice
  }, [page]);

  const savePdf = async () => {
    if (!page) return;
    setSaving(true);
    try {
      await shareTaxInvoice(page, money, date);
    } catch (e) {
      toast.error(`Couldn't make the PDF. ${errorMessage(e)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={!!page}
      onOpenChange={(o) => !o && onClose()}
      size="full"
      scroll={false}
      title={page ? `${page.title} ${page.number}` : "Preview"}
      description="Exactly how the PDF looks. Pinch to zoom."
      footer={
        <>
          <Button variant="outline" size="lg" onPress={onClose}>
            Close
          </Button>
          {save ? (
            <Button size="lg" icon={Download} loading={saving} disabled={!html} onPress={() => void savePdf()}>
              Save PDF
            </Button>
          ) : null}
        </>
      }
    >
      <View className="min-h-0 flex-1 overflow-hidden rounded-2xl bg-muted">
        {failed ? (
          <View className="flex-1 items-center justify-center px-6">
            <Text className="text-center text-sm text-destructive">{failed}</Text>
          </View>
        ) : html ? (
          <WebView
            source={{ html }}
            originWhitelist={["*"]}
            scalesPageToFit
            setBuiltInZoomControls
            setDisplayZoomControls={false}
            javaScriptEnabled={false}
            showsVerticalScrollIndicator={false}
            style={{ flex: 1, backgroundColor: "#e4e4e8" }}
          />
        ) : (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator accessibilityLabel="Making the preview" />
          </View>
        )}
      </View>
    </Dialog>
  );
}
