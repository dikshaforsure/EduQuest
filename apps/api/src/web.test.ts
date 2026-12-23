import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compressedAssets, stripForwardedPorts } from "./web.js";

const script = "console.log('EduQuest');\n".repeat(500);
let dir: string;
let server: Server;

// node:http rather than fetch, which decompresses by itself and would hide what was sent.
function get(url: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    request({ port: (server.address() as AddressInfo).port, path: url, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    }).on("error", reject).end();
  });
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "eduquest-web-"));
  mkdirSync(path.join(dir, "assets"));
  writeFileSync(path.join(dir, "assets", "index-abc.js"), script);
  const app = express();
  app.set("trust proxy", 1);
  app.use(stripForwardedPorts);
  app.get("/ip", (req, res) => res.send(req.ip));
  app.get("/limited", rateLimit({ windowMs: 60_000, limit: 2 }), (_req, res) => res.send("ok"));
  app.use(compressedAssets(dir));
  app.use(express.static(dir, { index: false, maxAge: "1h" }));
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("stripForwardedPorts", () => {
  it.each([
    ["203.0.113.7:51234", "203.0.113.7"],
    ["203.0.113.7", "203.0.113.7"],
    ["[2001:db8::1]:51234", "2001:db8::1"],
    ["2001:db8::1", "2001:db8::1"],
    ["1.2.3.4, 203.0.113.7:51234", "203.0.113.7"], // the sender's own entry is not trusted
  ])("%s is seen as %s", async (given, seen) => {
    expect((await get("/ip", { "x-forwarded-for": given })).body.toString()).toBe(seen);
  });

  it("counts one visitor's connections together, and another visitor's apart", async () => {
    const from = async (address: string) => (await get("/limited", { "x-forwarded-for": address })).status;
    expect([await from("198.51.100.1:1001"), await from("198.51.100.1:1002"), await from("198.51.100.1:1003")]).toEqual([200, 200, 429]);
    expect(await from("198.51.100.2:1001")).toBe(200);
  });
});

describe("compressedAssets", () => {
  it.each([
    ["gzip, deflate, br", "br", brotliDecompressSync],
    ["gzip", "gzip", gunzipSync],
  ])("answers %s with %s", async (accepts, encoding, unpack) => {
    const r = await get("/assets/index-abc.js", { "accept-encoding": accepts });
    expect(r.headers).toMatchObject({ "content-encoding": encoding, vary: "Accept-Encoding", "cache-control": "public, max-age=3600" });
    expect(r.headers["content-type"]).toMatch(/javascript/);
    expect(r.body.length).toBeLessThan(script.length / 5);
    expect(unpack(r.body).toString()).toBe(script);
  });

  it("sends the plain file to a client that cannot unpack it", async () => {
    const r = await get("/assets/index-abc.js");
    expect(r.headers["content-encoding"]).toBeUndefined();
    expect(r.headers.vary).toBe("Accept-Encoding");
    expect(r.body.toString()).toBe(script);
  });

  it("leaves missing files to the next handler", async () => {
    expect((await get("/assets/gone.js", { "accept-encoding": "br" })).status).toBe(404);
  });
});
