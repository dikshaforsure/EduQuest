import { describe, expect, it, vi } from "vitest";

vi.mock("../env.js", () => ({ env: { OCR_LANGS: "eng+tam", OCR_MAX_PAGES: 40 } }));
import { hasFont, scannedPdf } from "../testing/scanned-pdf.js";
import { extractPdfText } from "./pdf.js";

// Needs a system font to draw the test page; CI images without fonts skip it.
const font = ["Arial", "DejaVu Sans", "Liberation Sans"].find(hasFont);

describe.skipIf(!font)("OCR for scanned PDFs", () => {
  const pdf = () => scannedPdf(["Photosynthesis happens in the chloroplasts", "of green leaves using sunlight."], font!);

  it("reads a page with no text layer", async () => {
    const r = await extractPdfText(pdf());
    expect(r.ocrPages).toEqual([1]);
    expect(r.pages[0].text.toLowerCase()).toContain("chloroplasts");
    expect(r.pages[0].text.toLowerCase()).toContain("sunlight");
  }, 120_000);

  it("leaves pages over the limit unread and reports them", async () => {
    const r = await extractPdfText(pdf(), 0);
    expect(r).toMatchObject({ ocrPages: [], skippedPages: [1] });
  });
});

describe.skipIf(!hasFont("Nirmala UI"))("OCR for scanned Tamil pages", () => {
  it("reads Tamil and drops the zero-width non-joiners Tesseract adds", async () => {
    const r = await extractPdfText(scannedPdf(["லிட்மஸ் ஒரு இயற்கை நிறங்காட்டி ஆகும்."], "Nirmala UI"));
    expect(r.pages[0].text).toContain("லிட்மஸ் ஒரு இயற்கை நிறங்காட்டி");
    expect(r.pages[0].text).not.toContain("\u200c");
  }, 120_000);
});
