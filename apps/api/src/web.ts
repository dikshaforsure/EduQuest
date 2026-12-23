import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, gzip } from "node:zlib";
import type { RequestHandler } from "express";

/**
 * Azure App Service writes "ip:port" into X-Forwarded-For. The port changes with every connection,
 * so req.ip did too, and the per-visitor sign-in limit never counted past one. Keep the address only.
 */
export const stripForwardedPorts: RequestHandler = (req, _res, next) => {
  const given = req.headers["x-forwarded-for"];
  if (given) {
    req.headers["x-forwarded-for"] = String(given)
      .split(",")
      .map((a) => a.trim().replace(/^\[(.+)\](?::\d+)?$/, "$1").replace(/^(\d+(?:\.\d+){3}):\d+$/, "$1"))
      .join(", ");
  }
  next();
};

const compress = { br: promisify<Buffer, Buffer>(brotliCompress), gzip: promisify<Buffer, Buffer>(gzip) };

/**
 * Serves the built scripts and styles compressed. Each file is compressed once, on first request,
 * and kept in memory: there are only a few, and their names change with every build. API responses
 * are deliberately not compressed (compressing secrets next to user input can leak them).
 */
export function compressedAssets(webDist: string): RequestHandler {
  const cache = new Map<string, Promise<Buffer>>();
  return async (req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method) || !/^\/assets\/[\w.-]+\.(js|css)$/.test(req.path)) return next();
    res.vary("Accept-Encoding");
    // Asked one at a time: given both, Express follows the browser's order, which puts gzip first.
    const encoding = req.acceptsEncodings("br") ? "br" : req.acceptsEncodings("gzip") ? "gzip" : null;
    if (!encoding) return next();
    const key = `${encoding}:${req.path}`;
    let body = cache.get(key);
    if (!body) {
      body = readFile(path.join(webDist, req.path)).then((file) => compress[encoding](file));
      cache.set(key, body);
    }
    try {
      const data = await body;
      res.set({ "Content-Encoding": encoding, "Cache-Control": "public, max-age=3600" }).type(path.extname(req.path)).send(data);
    } catch {
      cache.delete(key); // no such file: let express.static and the page fallback answer
      next();
    }
  };
}
