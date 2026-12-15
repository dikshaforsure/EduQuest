import { describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
vi.mock("@sentry/node", () => ({ init: vi.fn(), captureException, withScope: vi.fn() }));

describe("reportError without SENTRY_DSN", () => {
  it("is off and sends nothing", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    const { reportError, sentryOn } = await import("./sentry.js");
    expect(sentryOn).toBe(false);
    expect(() => reportError(new Error("x"), { request_id: "r1" })).not.toThrow();
    expect(captureException).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
