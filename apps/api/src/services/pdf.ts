import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { env } from "../env.js";
import type { PageText } from "./chunk.js";
import { ocrPages } from "./ocr.js";

// A page with less text than this is treated as scanned (an image with no text layer).
const MIN_TEXT_CHARS = 25;

export interface PdfText {
  pages: PageText[];
  /** Pages read with OCR, and scanned pages left unread because of OCR_MAX_PAGES. */
  ocrPages: number[];
  skippedPages: number[];
}

/** Extracts text per page. Scanned pages go through Tesseract OCR (Phase 2.4), up to OCR_MAX_PAGES. */
export async function extractPdfText(data: Uint8Array, maxOcrPages = env.OCR_MAX_PAGES): Promise<PdfText> {
  const doc = await getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise;
  try {
    const pages: PageText[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join("");
      pages.push({ page: i, text: markHeadings(text) });
    }
    const scanned = pages.filter((p) => p.text.replace(/\s/g, "").length < MIN_TEXT_CHARS).map((p) => p.page);
    const toOcr = scanned.slice(0, maxOcrPages);
    if (toOcr.length) {
      for (const r of await ocrPages(doc, toOcr)) pages[r.page - 1] = { page: r.page, text: markHeadings(r.text) };
    }
    return { pages, ocrPages: toOcr, skippedPages: scanned.slice(maxOcrPages) };
  } finally {
    await doc.destroy();
  }
}

/** Short lines without end punctuation are headings; end them so they don't merge into the next sentence. */
export function markHeadings(text: string): string {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (/[.!?:;]$/.test(l) || l.split(/\s+/).length > 12 ? l : `${l}.`))
    .join("\n");
}
