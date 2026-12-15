export interface PageText {
  page: number;
  text: string;
}

export interface TextChunk {
  page: number;
  text: string;
}

/**
 * Splits page text into ~maxWords-word chunks with overlap, keeping the page number for citations.
 * Words approximate tokens well enough here (about 1.3 tokens per English word).
 */
export function chunkPages(pages: PageText[], maxWords = 300, overlap = 40): TextChunk[] {
  const chunks: TextChunk[] = [];
  for (const { page, text } of pages) {
    const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    if (words.length < 8) continue; // skip near-empty pages (covers, blank pages)
    for (let start = 0; start < words.length; start += maxWords - overlap) {
      chunks.push({ page, text: words.slice(start, start + maxWords).join(" ") });
      if (start + maxWords >= words.length) break;
    }
  }
  return chunks;
}
