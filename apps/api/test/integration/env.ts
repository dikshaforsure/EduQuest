import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { inject } from "vitest";

// Runs before each test file imports the app, so env.ts sees these values.
// Everything optional is left unset: no Redis (jobs run inline), no S3 (files on a temp disk),
// no LLM keys (offline engine), no ML service (TypeScript BKT), no SMTP (emails skipped).
Object.assign(process.env, {
  DATABASE_URL: inject("databaseUrl"),
  APP_DATABASE_URL: inject("appDatabaseUrl"),
  JWT_SECRET: "integration-test-secret-that-is-long-enough",
  NODE_ENV: "test",
  UPLOAD_DIR: mkdtempSync(path.join(os.tmpdir(), "eduquest-it-")),
  LOG_LEVEL: "silent",
});
for (const k of ["REDIS_URL", "S3_BUCKET", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "ML_SERVICE_URL", "SMTP_URL", "OTEL_EXPORTER_OTLP_ENDPOINT", "SENTRY_DSN"]) {
  // Empty, not deleted: Prisma would reload a deleted one from apps/api/.env. env.ts reads empty as unset.
  process.env[k] = "";
}
