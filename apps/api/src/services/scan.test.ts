import net from "node:net";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const clam = { host: undefined as string | undefined, port: 3310 };
vi.mock("../env.js", () => ({
  env: {
    get CLAMAV_HOST() {
      return clam.host;
    },
    get CLAMAV_PORT() {
      return clam.port;
    },
  },
}));
vi.mock("../logger.js", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
const { checkPdfStructure, scanUpload } = await import("./scan.js");

const sample = readFileSync(new URL("../../../../samples/acids-bases-notes.pdf", import.meta.url));
const pdf = (body: string) => Buffer.from(`%PDF-1.4\n${body}\n%%EOF\n`, "latin1");

describe("checkPdfStructure", () => {
  it("accepts the plain sample notes", () => {
    expect(checkPdfStructure(sample)).toEqual({ ok: true });
  });

  it.each([
    ["1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj", "JavaScript"],
    ["1 0 obj << /S /Launch /F (cmd.exe) >> endobj", "launch"],
    ["1 0 obj << /Names << /EmbeddedFiles 2 0 R >> >> endobj", "embedded"],
    ["1 0 obj << /AcroForm << /XFA 3 0 R >> >> endobj", "XFA"],
    ["trailer << /Encrypt 5 0 R >>", "encrypted"],
  ])("refuses %j", (body, why) => {
    const r = checkPdfStructure(pdf(body));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason.toLowerCase()).toContain(why.toLowerCase());
  });

  it("sees through #xx escapes in names", () => {
    expect(checkPdfStructure(pdf("1 0 obj << /S /Java#53cript /JS (x) >> endobj")).ok).toBe(false);
  });

  it("looks inside compressed object streams", () => {
    const hidden = deflateSync(Buffer.from("<< /S /JavaScript /JS (app.alert(1)) >>"));
    const body = Buffer.concat([
      Buffer.from("%PDF-1.5\n4 0 obj << /Type /ObjStm /N 1 /First 0 /Filter /FlateDecode /Length " + hidden.length + " >> stream\n", "latin1"),
      hidden,
      Buffer.from("\nendstream endobj\n%%EOF\n", "latin1"),
    ]);
    expect(checkPdfStructure(body).ok).toBe(false);
  });

  it("does not mistake the word JavaScript in the notes' text for code", () => {
    expect(checkPdfStructure(pdf("BT (Learn JavaScript and Launch your career) Tj ET")).ok).toBe(true);
  });
});

describe("ClamAV", () => {
  // A stand-in for clamd: reads the INSTREAM upload and answers like ClamAV does.
  let server: net.Server;
  let received = Buffer.alloc(0);
  beforeAll(async () => {
    server = net.createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        if (buf.subarray(-4).equals(Buffer.alloc(4))) {
          received = buf;
          const infected = buf.includes(Buffer.from("EICAR"));
          sock.end(infected ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    clam.host = "127.0.0.1";
    clam.port = (server.address() as net.AddressInfo).port;
  });
  afterAll(() => {
    clam.host = undefined;
    server.close();
  });

  it("passes a clean file, sent with the INSTREAM protocol", async () => {
    expect(await scanUpload(sample)).toEqual({ ok: true });
    expect(received.subarray(0, 10).toString()).toBe("zINSTREAM\0");
  });

  it("refuses a file the scanner flags", async () => {
    const r = await scanUpload(pdf("BT (EICAR test) Tj ET"));
    expect(r).toEqual({ ok: false, reason: "the virus scanner flagged it" });
  });

  it("fails closed when the scanner is configured but down", async () => {
    const port = clam.port;
    clam.port = 1; // nothing listens there
    const r = await scanUpload(sample);
    clam.port = port;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/not available/);
  });
});
