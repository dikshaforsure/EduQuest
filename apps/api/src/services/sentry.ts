import * as Sentry from "@sentry/node";
import { logger } from "../logger.js";
import { currentIds } from "./otel.js";

/**
 * Error reports (Phase 2.6). Off unless SENTRY_DSN is set. Sentry only collects errors here: tracing
 * stays with OpenTelemetry. Each report carries the request id and the OpenTelemetry trace id, so
 * from a Sentry issue you can find the same request in the logs and in Grafana.
 *
 * Read from process.env rather than env.ts, so this can load in the worker and in tests without
 * the full API configuration.
 */
const dsn = process.env.SENTRY_DSN;
export const sentryOn = !!dsn;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    release: process.env.APP_VERSION,
    // Collect nothing about the person or the request: no user fields, cookies, headers, bodies or query strings.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    // Only what error reporting needs: no tracing, no module patching.
    defaultIntegrations: false,
    integrations: [
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.contextLinesIntegration(),
      Sentry.nodeContextIntegration(),
    ],
    tracesSampleRate: 0,
  });
}

/** Sends an unexpected error to Sentry with ids that tie it to logs and traces. Never throws. */
export function reportError(err: unknown, tags: Record<string, string | undefined> = {}) {
  if (!sentryOn) return;
  try {
    const ids = currentIds();
    Sentry.withScope((scope) => {
      for (const [k, v] of Object.entries({ ...tags, trace_id: ids?.traceId })) if (v) scope.setTag(k, v);
      Sentry.captureException(err);
    });
  } catch (e) {
    logger.warn({ err: (e as Error).message }, "sentry report failed");
  }
}
