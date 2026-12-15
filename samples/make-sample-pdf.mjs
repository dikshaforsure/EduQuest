// Writes a small text PDF (no dependencies) with original Class 7 notes, for demos and tests.
import { writeFileSync } from "node:fs";

const pages = [
  [
    "Class 7 Science - Acids, Bases and Neutral Substances (Teacher Notes)",
    "",
    "Substances around us can be grouped as acidic, basic or neutral.",
    "Acids usually taste sour. Lemon juice and vinegar contain acids.",
    "Vinegar contains acetic acid, and citrus fruits contain citric acid.",
    "Bases usually taste bitter and feel soapy when touched.",
    "Baking soda and soap solution are examples of basic substances.",
    "Pure water and sugar solution are neutral: neither acidic nor basic.",
    "We must never taste or touch unknown chemicals to test them.",
    "Instead, scientists use special substances called indicators.",
  ],
  [
    "Indicators",
    "",
    "An indicator is a substance that changes colour in an acid or a base.",
    "Litmus is a natural indicator obtained from lichens.",
    "Blue litmus paper turns red when dipped in an acidic solution.",
    "Red litmus paper turns blue when dipped in a basic solution.",
    "In a neutral solution, litmus paper does not change its colour.",
    "Turmeric is another natural indicator found in our kitchens.",
    "Turmeric paper turns red when it is put in a basic solution like soap water.",
    "The China rose flower also acts as an indicator.",
    "China rose solution turns acidic solutions dark pink and basic solutions green.",
  ],
  [
    "Neutralisation",
    "",
    "When an acid is mixed with a base, they cancel each other's effect.",
    "This reaction is called neutralisation.",
    "In neutralisation, a salt and water are formed, and heat is given out.",
    "An ant bite injects formic acid into the skin.",
    "Applying a mild base such as baking soda paste can give relief from an ant bite.",
    "Farmers add slaked lime to soil that is too acidic.",
    "Factory wastes that are acidic are neutralised before being released into water bodies.",
    "Antacids such as milk of magnesia neutralise extra acid in the stomach during indigestion.",
  ],
];

const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const objs = [];
const add = (s) => objs.push(s) && objs.length;
const catalog = add("<< /Type /Catalog /Pages 2 0 R >>");
add("PAGES");
const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
const kids = [];
for (const lines of pages) {
  const body = ["BT", "/F1 13 Tf", "16 TL", "60 780 Td", ...lines.map((l) => `(${esc(l)}) Tj T*`), "ET"].join("\n");
  const content = add(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`);
  kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
}
objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

let out = "%PDF-1.4\n";
const offsets = [];
objs.forEach((o, i) => {
  offsets.push(Buffer.byteLength(out));
  out += `${i + 1} 0 obj\n${o}\nendobj\n`;
});
const xref = Buffer.byteLength(out);
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync(new URL("./acids-bases-notes.pdf", import.meta.url), out, "latin1");
console.log("wrote samples/acids-bases-notes.pdf");
