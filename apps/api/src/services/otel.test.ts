import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { currentIds, inSpan } from "./otel.js";

// A real tracer that keeps finished spans in memory, so the tests can look at them.
const spans = new InMemorySpanExporter();
const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] });
trace.setGlobalTracerProvider(provider);
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());

beforeEach(() => spans.reset());
afterAll(async () => {
  await provider.shutdown();
  trace.disable();
  context.disable();
});

describe("inSpan", () => {
  it("returns the result and records one span with its attributes", async () => {
    const out = await inSpan("embed", { "eduquest.embed.texts": 3 }, async () => 42);
    expect(out).toBe(42);
    const [span] = spans.getFinishedSpans();
    expect(span.name).toBe("embed");
    expect(span.attributes["eduquest.embed.texts"]).toBe(3);
    expect(span.status.code).toBe(SpanStatusCode.UNSET);
  });

  it("marks the span failed and rethrows the same error", async () => {
    const boom = new Error("model missing");
    await expect(inSpan("ocr", {}, async () => Promise.reject(boom))).rejects.toBe(boom);
    const [span] = spans.getFinishedSpans();
    expect(span.status).toEqual({ code: SpanStatusCode.ERROR, message: "model missing" });
    expect(span.events.map((e) => e.name)).toContain("exception");
  });

  it("nests: a span started inside another shares its trace and names it as parent", async () => {
    let inner: ReturnType<typeof currentIds> = null;
    await inSpan("ai ask", {}, () => inSpan("chat", {}, async () => void (inner = currentIds())));
    const [child, parent] = spans.getFinishedSpans(); // children finish first
    expect(child.spanContext().traceId).toBe(parent.spanContext().traceId);
    expect(child.parentSpanContext?.spanId).toBe(parent.spanContext().spanId);
    expect(inner).toEqual({ traceId: child.spanContext().traceId, spanId: child.spanContext().spanId });
  });
});

describe("currentIds", () => {
  it("is null outside any span", () => {
    expect(currentIds()).toBeNull();
  });
});
