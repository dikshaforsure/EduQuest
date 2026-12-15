import { createCanvas } from "@napi-rs/canvas";
import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api.js";
import { createWorker, OEM } from "tesseract.js";
import { env } from "../env.js";
import type { PageText } from "./chunk.js";
import { inSpan } from "./otel.js";

const require = createRequire(import.meta.url);
// @napi-rs/canvas is pinned to the exact version pdfjs-dist depends on: with two copies installed,
// pdf.js draws with one and this file with the other, and the native code crashes the process.
const SCALE = 3; // 216 dpi; Tesseract is accurate from about 200 dpi

/**
 * tesseract.js loads every language from one folder, but each npm data package (@tesseract.js-data/eng,
 * /tam) has its own. Copy them into one temp folder. The data ships with npm, so nothing is downloaded at runtime.
 */
async function languageFolder(langs: string[]) {
  const dir = path.join(os.tmpdir(), "eduquest-tessdata");
  await mkdir(dir, { recursive: true });
  for (const l of langs) {
    const pkg = path.dirname(require.resolve(`@tesseract.js-data/${l}/package.json`));
    await copyFile(path.join(pkg, "4.0.0_best_int", `${l}.traineddata.gz`), path.join(dir, `${l}.traineddata.gz`));
  }
  return dir;
}

/** Renders each page to an image and reads it with Tesseract (OCR_LANGS, default English + Tamil). */
export function ocrPages(pdf: PDFDocumentProxy, pageNumbers: number[]): Promise<(PageText & { confidence: number })[]> {
  return inSpan("ocr", { "eduquest.ocr.pages": pageNumbers.length, "eduquest.ocr.langs": env.OCR_LANGS }, () => ocrNow(pdf, pageNumbers));
}

async function ocrNow(pdf: PDFDocumentProxy, pageNumbers: number[]): Promise<(PageText & { confidence: number })[]> {
  const langs = env.OCR_LANGS.split("+");
  const worker = await createWorker(langs, OEM.LSTM_ONLY, { langPath: await languageFolder(langs), cacheMethod: "none", gzip: true });
  const out: (PageText & { confidence: number })[] = [];
  try {
    for (const n of pageNumbers) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: SCALE });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // pdfjs types expect a DOM canvas context; @napi-rs/canvas implements the same drawing API.
      await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport }).promise;
      const { data } = await worker.recognize(canvas.toBuffer("image/png"));
      // Tesseract's Tamil model puts an invisible zero-width non-joiner (U+200C) after every pulli (்).
      // Typed text never has it, so left in, "லிட்மஸ்" would not match the scanned word in search.
      out.push({ page: n, text: data.text.normalize("NFC").replace(/\u200c/g, ""), confidence: data.confidence });
      page.cleanup();
    }
  } finally {
    await worker.terminate();
  }
  return out;
}
