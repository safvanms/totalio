"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Skeleton } from "@/components/ui/primitives";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { formatMoneyFixed } from "@/lib/money";
import { downloadBlob } from "@/lib/party-invoice-pdf";
import type { InvoicePage } from "@/lib/tax-invoice";

/**
 * Shows an invoice exactly as its PDF prints: the same PDF the download makes, drawn page by page.
 * `download` adds a Download button that saves that very PDF (no second build).
 */
export function InvoicePreviewDialog({ page, onClose, download = false }: { page: InvoicePage | null; onClose: () => void; download?: boolean }) {
  const { date, currency } = useFormat();
  // The result belongs to the invoice it was made for: a new invoice shows the loader until its own is ready.
  const [built, setBuilt] = useState<{ for: InvoicePage; pdf?: { blob: Blob; images: string[] }; failed?: string } | null>(null);
  const pdf = built?.for === page ? (built.pdf ?? null) : null;
  const failed = built?.for === page ? (built.failed ?? null) : null;

  useEffect(() => {
    if (!page) return;
    let live = true;
    void (async () => {
      try {
        const [{ taxInvoicePdf }, { pdfPageImages }] = await Promise.all([import("@/lib/tax-invoice-pdf"), import("@/lib/pdf-pages")]);
        const blob = await taxInvoicePdf(page, (n) => formatMoneyFixed(n, currency.code), date);
        const images = await pdfPageImages(blob);
        if (live) setBuilt({ for: page, pdf: { blob, images } });
      } catch (e) {
        if (live) setBuilt({ for: page, failed: `Couldn't make the preview. ${errorMessage(e)}` });
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only for a new invoice
  }, [page]);

  return (
    <Dialog open={!!page} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg" popup>
        <DialogHeader>
          <DialogTitle>{page ? `${page.title} ${page.number}` : "Preview"}</DialogTitle>
          <DialogDescription>Exactly how the PDF looks.</DialogDescription>
        </DialogHeader>
        <DialogBody className="pb-5">
          <div className="space-y-3 rounded-2xl bg-muted/60 p-2 sm:p-3">
            {failed ? (
              <p role="alert" className="px-3 py-10 text-center text-sm text-destructive">
                {failed}
              </p>
            ) : pdf ? (
              pdf.images.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- a page drawn on this device
                <img key={i} src={src} alt={`Page ${i + 1} of the ${page?.kind === "bill" ? "bill" : "invoice"}`} className="w-full rounded-md border bg-white shadow-sm" />
              ))
            ) : (
              <div className="relative">
                <Skeleton className="aspect-[595/842] w-full rounded-md" />
                {/* Centred by the wrapper: a translate on the icon itself would be overridden by the spin and make it circle. */}
                <span className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Making the preview" />
                </span>
              </div>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          {download && (
            <Button
              type="button"
              disabled={!pdf}
              onClick={() => {
                if (!pdf || !page) return;
                try {
                  downloadBlob(pdf.blob, `${page.fileName}.pdf`);
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
            >
              <Download /> Download PDF
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
