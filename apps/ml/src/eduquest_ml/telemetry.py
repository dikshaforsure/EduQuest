"""OpenTelemetry for the ML service (Phase 2.6).

Off unless OTEL_EXPORTER_OTLP_ENDPOINT is set. When on, every request becomes a span and continues the
trace the Node API started: the API's fetch sends a `traceparent` header and the FastAPI instrumentation
reads it. Model inference gets its own child span, so the trace shows how long the model itself took.
"""

import os

from fastapi import FastAPI
from opentelemetry import metrics, trace

tracer = trace.get_tracer("eduquest_ml")
meter = metrics.get_meter("eduquest_ml")
predictions = meter.create_counter("eduquest.ml.predictions", description="Predictions served, by endpoint and model")


def setup(app: FastAPI) -> None:
    if not os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT"):
        return
    # Imported only when used, so a plain test run doesn't load the exporters.
    from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
    from opentelemetry.sdk.metrics import MeterProvider
    from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor

    resource = Resource.create({"service.name": os.environ.get("OTEL_SERVICE_NAME", "eduquest-ml")})
    provider = TracerProvider(resource=resource)
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    metrics.set_meter_provider(
        MeterProvider(resource=resource, metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter(), export_interval_millis=15_000)])
    )
    FastAPIInstrumentor.instrument_app(app, excluded_urls="health")
