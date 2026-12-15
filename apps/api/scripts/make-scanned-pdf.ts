import { writeFile } from "node:fs/promises";
import { hasFont, scannedPdf } from "../src/testing/scanned-pdf.js";

/** Writes sample scanned PDFs (no text layer) to try OCR by uploading them. Tamil needs a Tamil font (Windows: Nirmala UI). */
const english = [
  "Acids, bases and indicators",
  "Litmus is a natural indicator extracted from lichens.",
  "Acids turn blue litmus red, and bases turn red litmus blue.",
  "Turmeric turns red when a base such as soap solution is added.",
];
const tamil = [
  "அமிலங்கள், காரங்கள் மற்றும் நிறங்காட்டிகள்",
  "லிட்மஸ் ஒரு இயற்கை நிறங்காட்டி ஆகும்.",
  "அமிலம் நீல லிட்மஸ் தாளை சிவப்பாக மாற்றும்.",
  "காரம் சிவப்பு லிட்மஸ் தாளை நீலமாக மாற்றும்.",
];
await writeFile("scanned-english.pdf", scannedPdf(english, "Arial"));
console.log("wrote scanned-english.pdf");
if (hasFont("Nirmala UI")) {
  await writeFile("scanned-tamil.pdf", scannedPdf(tamil, "Nirmala UI"));
  console.log("wrote scanned-tamil.pdf");
} else console.log("no Tamil font found; skipped scanned-tamil.pdf");
