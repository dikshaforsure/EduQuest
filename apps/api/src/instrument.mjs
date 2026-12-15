/**
 * Loaded before the app with `--import ./src/instrument.mjs` (Phase 2.6), so OpenTelemetry can patch
 * http, express, undici (fetch), Prisma and pino before anything uses them. Static imports run first
 * in ESM, which is why this can't simply be the first line of index.ts.
 *
 * Plain JavaScript on purpose: Node passes --import on to worker threads (pino-pretty and OCR use
 * them), where tsx is not loaded, so a .ts file here would crash them. Telemetry runs on the main
 * thread only, and only when OTEL_EXPORTER_OTLP_ENDPOINT is set; tests and a bare `npm run dev`
 * load nothing.
 */
import { register } from "node:module";
import { isMainThread } from "node:worker_threads";

if (isMainThread && process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  // ESM modules can only be patched through a loader hook (import-in-the-middle).
  register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);
  const { startTelemetry } = await import("./telemetry.ts");
  startTelemetry(process.argv.some((a) => a.includes("worker")) ? "eduquest-worker" : "eduquest-api");
}
