import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PageText } from "./chunk.js";

/** Extracts text per page. Scanned PDFs (no text layer) return empty pages; OCR comes in Phase 2. */
export async function extractPdfText(data: Uint8Array): Promise<PageText[]> {
  const doc = await getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise;
  const pages: PageText[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join("");
    pages.push({ page: i, text: markHeadings(text) });
  }
  await doc.destroy();
  return pages;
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
