import { SpanStatusCode, metrics, trace, type Attributes } from "@opentelemetry/api";

/**
 * Hand-written spans and metrics (Phase 2.6). Everything here goes through @opentelemetry/api, which
 * does nothing until instrument.mjs starts the SDK, so tests and plain `npm run dev` pay no cost.
 */
export const tracer = trace.getTracer("eduquest");
export const meter = metrics.getMeter("eduquest");

/** Runs fn inside a child span; an error marks the span failed and is rethrown unchanged. */
export function inSpan<T>(name: string, attributes: Attributes, fn: () => Promise<T>): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await fn();
    } catch (err) {
      span.recordException(err as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
      throw err;
    } finally {
      span.end();
    }
  });
}

/** Ids of the trace the current code runs in, for logs, error reports and the AI Traces page. */
export function currentIds() {
  const ctx = trace.getActiveSpan()?.spanContext();
  return ctx && trace.isSpanContextValid(ctx) ? { traceId: ctx.traceId, spanId: ctx.spanId } : null;
}

// LLM usage as metrics, so cost and latency show on the dashboard next to everything else.
export const llmTokens = meter.createCounter("eduquest.llm.tokens", { description: "LLM tokens by provider, model and direction" });
export const llmDuration = meter.createHistogram("eduquest.llm.duration", { unit: "s", description: "LLM call latency" });

// Background jobs: how long each took and how it ended.
export const jobDuration = meter.createHistogram("eduquest.job.duration", { unit: "s", description: "Background job run time" });
export const jobRuns = meter.createCounter("eduquest.job.runs", { description: "Background job runs by name and outcome" });
