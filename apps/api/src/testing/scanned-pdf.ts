import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

/**
 * Makes a "scanned" PDF: text drawn into an image, with no text layer, the way a phone scan of a
 * textbook page looks to pdf.js. Used by the OCR test and by `npm run ocr:sample`.
 */
export function scannedPdf(lines: string[], font: string): Uint8Array {
  const DPI = 200;
  const [w, h] = [Math.round(8.27 * DPI), Math.round(11.69 * DPI)]; // A4
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#111";
  ctx.font = `44px "${font}"`;
  lines.forEach((line, i) => ctx.fillText(line, 120, 200 + i * 90));
  return imagePdf(canvas.toBuffer("image/jpeg", 90), w, h, DPI);
}

export const hasFont = (font: string) => GlobalFonts.has(font);

/** A one-page PDF whose only content is a JPEG filling the page. */
function imagePdf(jpeg: Buffer, w: number, h: number, dpi: number): Uint8Array {
  const [pw, ph] = [(w * 72) / dpi, (h * 72) / dpi].map((v) => v.toFixed(2));
  const draw = Buffer.from(`q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`);
  const objects: Buffer[] = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`),
    Buffer.concat([
      Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      Buffer.from("\nendstream"),
    ]),
    Buffer.concat([Buffer.from(`<< /Length ${draw.length} >>\nstream\n`), draw, Buffer.from("\nendstream")]),
  ];
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const offsets: number[] = [];
  let pos = parts[0].length;
  objects.forEach((body, i) => {
    const obj = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from("\nendobj\n")]);
    offsets.push(pos);
    parts.push(obj);
    pos += obj.length;
  });
  const xref = ["xref", `0 ${objects.length + 1}`, "0000000000 65535 f ", ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n `)].join("\n");
  parts.push(Buffer.from(`${xref}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return new Uint8Array(Buffer.concat(parts));
}
