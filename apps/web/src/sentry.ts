import * as Sentry from "@sentry/react";

/**
 * Browser error reports (Phase 2.6). Off unless VITE_SENTRY_DSN is set at build time. Errors only:
 * no performance tracing and no session replay, and nothing about the person or their requests.
 */
const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;

if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
  });
}

/**
 * Tags the next reports with the id of the API request that failed, so a browser error can be matched
 * to the API's log line and trace. Called by api.ts on a 5xx.
 */
export function noteFailedRequest(requestId: string) {
  if (dsn) Sentry.getCurrentScope().setTag("last_failed_request_id", requestId);
}
