// Copies the on-device bill reader's files (Tesseract.js + pdf.js) into public/ocr,
// so they load from this site instead of a third-party CDN. Runs after npm install.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const out = "public/ocr";
const files = [
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  // Text-recognition engine: one of these is picked by what the device supports.
  ["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"],
  // English text model (the smaller "best_int" build, ~3 MB).
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz"],
  // Reads text straight out of PDF bills.
  ["node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
];

let copied = 0;
for (const [from, to] of files) {
  if (!existsSync(from)) {
    console.warn(`[ocr] missing ${from} (bill reading will not work until it is installed)`);
    continue;
  }
  const dest = join(out, to);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(from, dest);
  copied++;
}
console.log(`[ocr] copied ${copied}/${files.length} bill-reader files to ${out}`);

// Credit Book invoice PDFs draw with Geist (OFL), which has the ₹ sign the built-in PDF fonts lack.
const fonts = [
  ["node_modules/geist/dist/fonts/geist-sans/Geist-Regular.ttf", "public/fonts/Geist-Regular.ttf"],
  ["node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.ttf", "public/fonts/Geist-SemiBold.ttf"],
];
for (const [from, to] of fonts) {
  if (!existsSync(from)) {
    console.warn(`[fonts] missing ${from} (invoice PDFs fall back to "Rs.")`);
    continue;
  }
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}
