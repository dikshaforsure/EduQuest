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
  UPLOAD_DIR: z.string().default("./uploads"),
  NODE_ENV: z.string().default("development"),
});

export const env = schema.parse(process.env);
export const isProd = env.NODE_ENV === "production";
