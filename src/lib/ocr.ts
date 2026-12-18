"use client";

/*
 * On-device bill reading: nothing is uploaded. Photos are read with
 * Tesseract.js (text recognition in WebAssembly); PDFs use their own text
 * layer via pdf.js, and scanned PDFs are rendered and read like a photo.
 * The engine files are served from /ocr on this site (see scripts/copy-ocr-assets.mjs)
 * and are downloaded once (~6 MB), then cached by the browser.
 */

import type { Worker as TesseractWorker } from "tesseract.js";

export type OcrProgress = { stage: "loading" | "reading"; progress: number };
type OnProgress = (p: OcrProgress) => void;

let workerPromise: Promise<TesseractWorker> | null = null;
let progressListener: OnProgress | null = null;

function getWorker(): Promise<TesseractWorker> {
  workerPromise ??= (async () => {
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    const worker = await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr/",
      langPath: "/ocr/lang",
      gzip: true,
      logger: (m: { status: string; progress: number }) => {
        if (!progressListener) return;
        const reading = m.status === "recognizing text";
        progressListener({ stage: reading ? "reading" : "loading", progress: reading ? m.progress : 0 });
      },
    });
    // Bills are blocks of text in columns: let it find them, and keep spacing between columns.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: "1", user_defined_dpi: "300" });
    return worker;
  })().catch((e) => {
    workerPromise = null; // try again next time (e.g. after a network blip)
    throw e;
  });
  return workerPromise;
}

/**
 * Load a picture, fix its rotation, scale it to a size OCR reads well, and make it grey with a little more contrast.
 * With `clean`, it is also turned into sharp black text on white, judged against each small area's own
 * brightness: shadows and faded thermal print stop hiding small marks like the decimal point.
 */
async function prepareImage(source: Blob | HTMLCanvasElement, clean: boolean): Promise<HTMLCanvasElement> {
  let width: number, height: number;
  let draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  if (source instanceof HTMLCanvasElement) {
    ({ width, height } = source);
    draw = (ctx, w, h) => ctx.drawImage(source, 0, 0, w, h);
  } else {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
    } catch {
      throw new Error("This picture format can't be opened here. Please use a JPG or PNG photo, or a PDF.");
    }
    ({ width, height } = bitmap);
    draw = (ctx, w, h) => {
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
    };
  }
  // Small screenshots are enlarged (OCR wants letters ~20-30 px tall); huge photos are shrunk to keep it fast.
  const longest = Math.max(width, height);
  const scale = longest < 1800 ? Math.min(3, 2200 / longest) : Math.min(1, 2600 / longest);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Couldn't prepare the picture.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  draw(ctx, w, h);

  // Greyscale + stretch the contrast (faded thermal receipts).
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let min = 255,
    max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = g;
    if (g < min) min = g;
    if (g > max) max = g;
  }
  const range = Math.max(1, max - min);
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.min(255, Math.max(0, ((d[i] - min) / range) * 255));
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  if (clean) binarize(d, w, h);
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Adaptive black and white (each pixel against the average around it), on greyscale RGBA data. */
function binarize(d: Uint8ClampedArray, w: number, h: number) {
  const n = w * h;
  const grey = new Uint8Array(n);
  let sum = 0;
  for (let p = 0; p < n; p++) sum += grey[p] = d[p * 4];
  // Light text on a dark background (dark mode screenshots): flip it first, OCR wants dark on light.
  if (sum / n < 110) for (let p = 0; p < n; p++) grey[p] = 255 - grey[p];
  // Running sums, so the average of any box is four lookups.
  const integral = new Uint32Array((w + 1) * (h + 1));
  for (let y = 1; y <= h; y++) {
    let row = 0;
    for (let x = 1; x <= w; x++) {
      row += grey[(y - 1) * w + x - 1];
      integral[y * (w + 1) + x] = integral[(y - 1) * (w + 1) + x] + row;
    }
  }
  const half = Math.max(8, Math.round(Math.max(w, h) / 48));
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half), y1 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1);
      const area = (y1 - y0) * (x1 - x0);
      const total = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const v = grey[y * w + x] * area < total * 0.85 ? 0 : 255;
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }
}

async function ocr(source: Blob | HTMLCanvasElement, onProgress: OnProgress, signal: AbortSignal, clean: boolean): Promise<string> {
  onProgress({ stage: "loading", progress: 0 });
  const [worker, canvas] = await Promise.all([getWorker(), prepareImage(source, clean)]);
  if (signal.aborted) throw new DOMException("Stopped", "AbortError");
  progressListener = onProgress;
  try {
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    progressListener = null;
  }
}

async function readPdf(file: File, onProgress: OnProgress, signal: AbortSignal, clean: boolean): Promise<string> {
  onProgress({ stage: "loading", progress: 0 });
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    // E-bills and invoices: the text is in the PDF already (first 3 pages are plenty).
    const pages = Math.min(doc.numPages, 3);
    const lines: string[] = [];
    for (let p = 1; p <= pages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      // Group text pieces into lines by their vertical position, left to right.
      const rows = new Map<number, { x: number; s: string }[]>();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 3);
        const row = rows.get(y) ?? [];
        row.push({ x: item.transform[4], s: item.str });
        rows.set(y, row);
      }
      [...rows.entries()]
        .sort((a, b) => b[0] - a[0])
        .forEach(([, row]) => lines.push(row.sort((a, b) => a.x - b.x).map((r) => r.s).join("  ")));
    }
    const text = lines.join("\n");
    if ((text.match(/\p{L}/gu) ?? []).length > 20) return text;

    // Scanned PDF (just a picture inside): render the first page and read it like a photo.
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 3 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn't open the PDF.");
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    return ocr(canvas, onProgress, signal, clean);
  } finally {
    void task.destroy(); // frees the PDF worker
  }
}

/**
 * Read all the text on a bill photo or PDF, on this device. `clean` (the default) sharpens the picture into
 * black and white first; pass false for a second look at the plain picture when that reading was unsure.
 */
export async function readBillText(file: File, onProgress: OnProgress, signal: AbortSignal, clean = true): Promise<string> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (isPdf) return readPdf(file, onProgress, signal, clean);
  if (file.type && !file.type.startsWith("image/")) throw new Error("Please choose a photo (JPG, PNG) or a PDF of the bill.");
  return ocr(file, onProgress, signal, clean);
}

/** Whether the file is read as a picture (so a second, plain reading can differ). PDFs with text are not. */
export const isPicture = (file: File) => !(file.type === "application/pdf" || /\.pdf$/i.test(file.name));
