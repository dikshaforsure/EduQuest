import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { prisma } from "../db.js";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { HttpError } from "../http.js";
import { currentIds, inSpan } from "./otel.js";

/**
 * Observability for AI features.
 *
 * A trace is one user-facing AI request: an answer, a batch of questions, a coach run.
 * Every LLM call made inside it (logUsage in llm.ts) is linked to it automatically through
 * AsyncLocalStorage, so no trace id has to be passed down through the code.
 *
 * Traces are stored in Postgres (AiTrace) and shown on the admin AI Traces page. If Langfuse
 * keys are set, each finished trace is also exported to Langfuse over OTLP/HTTP.
 */

export interface Generation {
  name: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  start: number;
  end: number;
}

interface TraceState {
  id: string;
  promptVersion: string;
  generations: Generation[];
}

const store = new AsyncLocalStorage<TraceState>();

/** The trace the current code runs in, if any. Used by logUsage. */
export const currentTrace = () => store.getStore();

const clip = (s: string, n = 2000) => (s.length > n ? `${s.slice(0, n)}…` : s);

export async function withTrace<T>(
  ctx: { schoolId: string; userId: string },
  meta: { feature: string; input: string },
  fn: () => Promise<T>,
  summarize: (r: T) => { mode: string; output: string },
): Promise<{ result: T; traceId: string }> {
  // Phase 2.6: the AI request is also an OpenTelemetry span, so it sits inside the HTTP request's trace
  // with the database, ML and LLM calls under it. The two ids are stored together on the AiTrace row.
  return inSpan(`ai ${meta.feature}`, { "eduquest.feature": meta.feature }, () => runTrace(ctx, meta, fn, summarize));
}

async function runTrace<T>(
  ctx: { schoolId: string; userId: string },
  meta: { feature: string; input: string },
  fn: () => Promise<T>,
  summarize: (r: T) => { mode: string; output: string },
): Promise<{ result: T; traceId: string }> {
  const state: TraceState = { id: randomBytes(12).toString("hex"), promptVersion: "", generations: [] };
  const start = Date.now();
  let result: T | undefined;
  let status = "ok";
  let summary = { mode: "error", output: "" };
  try {
    result = await store.run(state, fn);
    summary = summarize(result);
    return { result, traceId: state.id };
  } catch (err) {
    status = err instanceof HttpError ? err.code : "INTERNAL";
    throw err;
  } finally {
    const g = state.generations;
    const row = {
      id: state.id,
      otelTraceId: currentIds()?.traceId ?? null,
      ...ctx,
      feature: meta.feature,
      mode: summary.mode,
      promptVersion: state.promptVersion,
      input: clip(meta.input),
      output: clip(summary.output),
      status,
      latencyMs: Date.now() - start,
      inputTokens: g.reduce((s, x) => s + x.inputTokens, 0),
      outputTokens: g.reduce((s, x) => s + x.outputTokens, 0),
      costUsd: g.reduce((s, x) => s + x.costUsd, 0),
    };
    // Tracing must never break the request it observes.
    await prisma.aiTrace.create({ data: row }).catch((e) => logger.error({ err: e.message }, "trace write failed"));
    if (env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY) {
      void exportToLangfuse(row, start, g).catch((e) => logger.warn({ err: e.message }, "langfuse export failed"));
    }
  }
}

// ---- Langfuse (OTLP/HTTP JSON). Langfuse retired its legacy /ingestion API on 2026-11-16. ----

const attr = (key: string, v: string | number) =>
  typeof v === "number"
    ? { key, value: Number.isInteger(v) ? { intValue: String(v) } : { doubleValue: v } }
    : { key, value: { stringValue: v } };
const nanos = (ms: number) => `${BigInt(ms) * 1_000_000n}`;
const spanId = () => randomBytes(8).toString("hex");

async function exportToLangfuse(
  t: { id: string; userId: string; schoolId: string; feature: string; mode: string; promptVersion: string; input: string; output: string; status: string; latencyMs: number },
  start: number,
  gens: Generation[],
) {
  const traceId = t.id.padEnd(32, "0").slice(0, 32);
  const root = spanId();
  const spans = [
    {
      traceId,
      spanId: root,
      name: t.feature,
      kind: 2,
      startTimeUnixNano: nanos(start),
      endTimeUnixNano: nanos(start + t.latencyMs),
      attributes: [
        attr("langfuse.trace.name", t.feature),
        attr("langfuse.user.id", t.userId),
        attr("langfuse.trace.input", t.input),
        attr("langfuse.trace.output", t.output),
        attr("langfuse.trace.metadata.school_id", t.schoolId),
        attr("langfuse.trace.metadata.mode", t.mode),
        attr("langfuse.trace.metadata.prompt_version", t.promptVersion),
        attr("langfuse.observation.level", t.status === "ok" ? "DEFAULT" : "ERROR"),
      ],
      status: { code: t.status === "ok" ? 1 : 2 },
    },
    ...gens.map((g) => ({
      traceId,
      spanId: spanId(),
      parentSpanId: root,
      name: g.name,
      kind: 3,
      startTimeUnixNano: nanos(g.start),
      endTimeUnixNano: nanos(g.end),
      attributes: [
        attr("langfuse.observation.type", "generation"),
        attr("gen_ai.request.model", g.model),
        attr("gen_ai.usage.input_tokens", g.inputTokens),
        attr("gen_ai.usage.output_tokens", g.outputTokens),
        attr("gen_ai.usage.cost", g.costUsd),
      ],
    })),
  ];
  const res = await fetch(`${env.LANGFUSE_HOST}/api/public/otel/v1/traces`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Basic ${Buffer.from(`${env.LANGFUSE_PUBLIC_KEY}:${env.LANGFUSE_SECRET_KEY}`).toString("base64")}`,
      "x-langfuse-ingestion-version": "4",
    },
    body: JSON.stringify({
      resourceSpans: [
        {
          resource: { attributes: [attr("service.name", "eduquest-api")] },
          scopeSpans: [{ scope: { name: "eduquest" }, spans }],
        },
      ],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
