import { NodeSDK } from "@opentelemetry/sdk-node";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { BatchLogRecordProcessor } from "@opentelemetry/sdk-logs";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-proto";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-proto";
import { PrismaInstrumentation } from "@prisma/instrumentation";

/**
 * OpenTelemetry for the API and the worker (Phase 2.6). Traces, metrics and logs go over OTLP/HTTP to
 * OTEL_EXPORTER_OTLP_ENDPOINT: locally the grafana/otel-lgtm container (Tempo, Prometheus, Loki,
 * Grafana), in production any OTLP backend. Standard OTEL_* variables (sampler, headers) still apply.
 */
export function startTelemetry(serviceName: string) {
  // Stable HTTP metric names (http.server.request.duration, in seconds) instead of the old ones.
  process.env.OTEL_SEMCONV_STABILITY_OPT_IN ??= "http";

  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? serviceName,
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter(), exportIntervalMillis: 15_000 })],
    logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
    instrumentations: [
      getNodeAutoInstrumentations({
        // Noise without insight: every file read, socket and DNS lookup.
        "@opentelemetry/instrumentation-fs": { enabled: false },
        "@opentelemetry/instrumentation-net": { enabled: false },
        "@opentelemetry/instrumentation-dns": { enabled: false },
        // BullMQ polls Redis all the time; bullmq-otel gives one span per job instead (services/queue.ts).
        "@opentelemetry/instrumentation-ioredis": { enabled: false },
        "@opentelemetry/instrumentation-http": {
          ignoreIncomingRequestHook: (req) => req.url === "/api/health",
        },
      }),
      new PrismaInstrumentation(),
    ],
  });
  sdk.start();

  // Flush what is buffered on shutdown, so the last requests before a deploy are not lost. The worker
  // has its own handler (it closes the queue first), so exit here only if nothing else is listening.
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.once(sig, async () => {
      await sdk.shutdown().catch(() => undefined);
      if (process.listenerCount(sig) === 0) process.exit(0);
    });
  }
}
