import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { inject } from "vitest";

// Like the integration tests (real Postgres, jobs inline, files on a temp disk), except that in
// EVAL_MODE=llm the LLM keys are kept, read from apps/api/.env if they are not already set.
const mode = process.env.EVAL_MODE ?? "offline";
if (mode === "llm" && !process.env.ANTHROPIC_API_KEY && !process.env.GEMINI_API_KEY) {
  try {
    process.loadEnvFile(path.resolve(import.meta.dirname, "../../.env"));
  } catch {
    // no .env: the run will say it has no provider
  }
}
Object.assign(process.env, {
  DATABASE_URL: inject("databaseUrl"),
  JWT_SECRET: "eval-secret-that-is-long-enough-for-the-check",
  NODE_ENV: "test",
  UPLOAD_DIR: mkdtempSync(path.join(os.tmpdir(), "eduquest-eval-")),
  LOG_LEVEL: process.env.EVAL_LOG_LEVEL ?? "silent",
  // The eval checks quality, not cost limits.
  AI_DAILY_TOKENS_PER_SCHOOL: "10000000",
});
const drop = ["REDIS_URL", "S3_BUCKET", "S3_ENDPOINT", "ML_SERVICE_URL", "SMTP_URL", "OTEL_EXPORTER_OTLP_ENDPOINT", "SENTRY_DSN", "LANGFUSE_PUBLIC_KEY", "LANGFUSE_SECRET_KEY"];
if (mode === "offline") drop.push("ANTHROPIC_API_KEY", "GEMINI_API_KEY");
for (const k of drop) delete process.env[k];
