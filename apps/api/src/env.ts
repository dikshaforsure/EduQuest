import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default("http://localhost:5173"),
  ANTHROPIC_API_KEY: z.string().optional(),
  CLAUDE_MODEL: z.string().default("claude-sonnet-5-5"),
  // Cheaper model for short, simple calls (intent checks, grounded answers). Routing is in llm.ts.
  CLAUDE_FAST_MODEL: z.string().default("claude-haiku-5-5"),
  // Secondary provider, used when Claude is not configured or fails.
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_FAST_MODEL: z.string().default("gemini-3.5-flash-lite"),
  // Per-school daily LLM token budget (input + output). Past it, AI features fall back to offline mode.
  AI_DAILY_TOKENS_PER_SCHOOL: z.coerce.number().int().positive().default(200_000),
  // Sign-ins (and password changes) per IP per 15 minutes. The browser tests sign in more often
  // than that from one machine, so they raise it; production refuses more than 50.
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  // Optional: export traces to Langfuse (OTLP). Leave empty to keep traces in Postgres only.
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_HOST: z.string().default("https://cloud.langfuse.com"),
  // Python ML service (apps/ml). Unset = the API uses its own TypeScript BKT only.
  ML_SERVICE_URL: z.string().url().optional(),
  ML_SERVICE_TOKEN: z.string().optional(),
  // Predictions are a nice-to-have on a page load, so the API waits briefly and then falls back.
  ML_TIMEOUT_MS: z.coerce.number().int().positive().default(800),
  // Files: with S3_BUCKET set they go to any S3-compatible store (MinIO locally, R2/S3 in production);
  // without it, to UPLOAD_DIR on local disk as in Phase 0.
  UPLOAD_DIR: z.string().default("./uploads"),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  // Background jobs (document ingestion, reports) go through BullMQ on this Redis. Unset = run in the API process.
  REDIS_URL: z.string().url().optional(),
  // Tesseract languages for scanned pages, and the most pages OCR'd per document (OCR is slow).
  OCR_LANGS: z.string().default("eng+tam"),
  OCR_MAX_PAGES: z.coerce.number().int().nonnegative().default(40),
  // Email (Phase 2.5). Locally Mailpit catches everything (smtp://127.0.0.1:1025). Unset = emails are skipped.
  SMTP_URL: z.string().url().optional(),
  MAIL_FROM: z.string().default("EduQuest <no-reply@eduquest.local>"),
  // Public address of the web app, for links in emails.
  APP_URL: z.string().url().default("http://localhost:5173"),
  // Virus scanning of uploads with ClamAV (Phase 3.3), e.g. `docker compose --profile scan up -d clamav`.
  // Unset = only the structural PDF check runs. Set but unreachable = uploads are refused.
  CLAMAV_HOST: z.string().optional(),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  NODE_ENV: z.string().default("development"),
});

export type Env = z.infer<typeof schema>;

/**
 * Secrets management (Phase 3.3): settings that are fine on a laptop but must never reach
 * production. Each problem is a sentence an operator can act on.
 */
export function productionProblems(e: Env & { APP_DATABASE_URL?: string }): string[] {
  const p: string[] = [];
  if (/change|example|secret|dev|test/i.test(e.JWT_SECRET)) p.push("JWT_SECRET looks like an example value; generate one with `openssl rand -base64 48`");
  if (!e.APP_DATABASE_URL) p.push("APP_DATABASE_URL is not set; the API must use the eduquest_app role so row-level security applies");
  for (const k of ["WEB_ORIGIN", "APP_URL"] as const) if (!e[k].startsWith("https://")) p.push(`${k} must be an https:// address`);
  if (e.S3_BUCKET && (!e.S3_SECRET_KEY || /^eduquest/i.test(e.S3_SECRET_KEY))) p.push("S3_SECRET_KEY is missing or the local default");
  if (e.ML_SERVICE_URL && !e.ML_SERVICE_TOKEN) p.push("ML_SERVICE_TOKEN must be set when ML_SERVICE_URL is");
  if (e.LOGIN_RATE_LIMIT > 50) p.push("LOGIN_RATE_LIMIT above 50 weakens the protection against password guessing");
  return p;
}

// An empty value (`REDIS_URL=` in a .env file) means "not set", not "set to an empty string".
export const env = schema.parse(Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v])));
export const isProd = env.NODE_ENV === "production";

if (isProd) {
  const problems = productionProblems({ ...env, APP_DATABASE_URL: process.env.APP_DATABASE_URL });
  if (problems.length) {
    // Printed without any values, so a log never shows a secret.
    console.error(`Refusing to start in production:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
}
