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
  NODE_ENV: z.string().default("development"),
});

export const env = schema.parse(process.env);
export const isProd = env.NODE_ENV === "production";
