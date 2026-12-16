import net from "node:net";
import { inflateSync } from "node:zlib";
import { env } from "../env.js";
import { logger } from "../logger.js";

/**
 * Upload scanning (Phase 3.3). Every uploaded PDF goes through two checks before it is stored:
 *
 * 1. Structure: we only need the text of class notes, so a PDF that can run code or carry other
 *    files is refused: JavaScript, launch actions, embedded files, XFA forms, rich media. Encrypted
 *    PDFs are refused too, because they cannot be inspected. Names may be hidden with #xx escapes
 *    ("/Java#53cript") or inside compressed object streams; both are decoded before checking.
 * 2. Virus scan with ClamAV, when CLAMAV_HOST is set. If the scanner is set but cannot be reached,
 *    the upload is refused (fail closed): a scanner nobody notices is down is worse than none.
 */
export type ScanResult = { ok: true } | { ok: false; reason: string };

const ACTIVE: [RegExp, string][] = [
  [/\/JavaScript\b|\/JS\b/, "it contains JavaScript"],
  [/\/Launch\b/, "it can launch programs"],
  [/\/EmbeddedFiles?\b/, "it carries embedded files"],
  [/\/XFA\b/, "it uses XFA forms"],
  [/\/RichMedia\b/, "it contains rich media"],
  [/\/Encrypt\b/, "it is encrypted"],
];

// "/Java#53cript" is the same name as "/JavaScript" to a PDF reader.
const decodeNames = (s: string) => s.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

/** The text of every compressed object stream (where a PDF can hide whole objects). */
function objectStreams(pdf: Buffer): string[] {
  const out: string[] = [];
  const text = pdf.toString("latin1");
  const re = /<<((?:(?!>>\s*stream)[\s\S]){0,2000})>>\s*stream\r?\n/g;
  let m: RegExpExecArray | null;
  let budget = 50 * 1024 * 1024; // stop decompressing after 50 MB, so a zip bomb can't stall us
  while ((m = re.exec(text))) {
    const dict = decodeNames(m[1]);
    if (!/\/Type\s*\/ObjStm/.test(dict) || !/\/FlateDecode/.test(dict)) continue;
    const start = m.index + m[0].length;
    const end = text.indexOf("endstream", start);
    if (end < 0) break;
    try {
      const data = inflateSync(pdf.subarray(start, end), { maxOutputLength: Math.max(1, budget) });
      budget -= data.length;
      out.push(data.toString("latin1"));
    } catch {
      // A broken stream is the PDF reader's problem; text extraction will report it.
    }
    if (budget <= 0) break;
  }
  return out;
}

export function checkPdfStructure(pdf: Buffer): ScanResult {
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, reason: "it is not a PDF" };
  const parts = [decodeNames(pdf.toString("latin1")), ...objectStreams(pdf).map(decodeNames)];
  for (const [re, reason] of ACTIVE) if (parts.some((p) => re.test(p))) return { ok: false, reason };
  return { ok: true };
}

/** Sends the file to clamd with the INSTREAM command. Resolves with ClamAV's one-line verdict. */
export function clamdScan(data: Buffer, host: string, port: number, timeoutMs = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let reply = "";
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error("ClamAV timed out")));
    socket.on("error", reject);
    socket.on("data", (d) => (reply += d.toString()));
    socket.on("end", () => resolve(reply.replace(/\0/g, "").trim()));
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < data.length; i += 64 * 1024) {
        const chunk = data.subarray(i, i + 64 * 1024);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(chunk.length);
        socket.write(len);
        socket.write(chunk);
      }
      socket.end(Buffer.alloc(4)); // a zero-length chunk ends the stream
    });
  });
}

export async function scanUpload(pdf: Buffer): Promise<ScanResult> {
  const structure = checkPdfStructure(pdf);
  if (!structure.ok) return structure;
  if (!env.CLAMAV_HOST) return { ok: true };
  try {
    const verdict = await clamdScan(pdf, env.CLAMAV_HOST, env.CLAMAV_PORT);
    if (/\bOK$/.test(verdict)) return { ok: true };
    if (/FOUND$/.test(verdict)) {
      logger.warn({ verdict }, "upload refused by virus scan");
      return { ok: false, reason: "the virus scanner flagged it" };
    }
    throw new Error(`unexpected ClamAV reply: ${verdict.slice(0, 100)}`);
  } catch (err) {
    logger.error({ err: (err as Error).message }, "virus scanner unavailable; upload refused");
    return { ok: false, reason: "the virus scanner is not available right now. Please try again later" };
  }
}
