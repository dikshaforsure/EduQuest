import { describe, expect, it, vi } from "vitest";

// REDIS_URL set, but nothing listens there: the queue must give up quickly and run the job here.
vi.mock("../env.js", () => ({ env: { REDIS_URL: "redis://127.0.0.1:1" } }));
vi.mock("../logger.js", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
const { enqueue, queueKind, queueReachable, registerInline } = await import("./queue.js");

describe("queue with Redis down", () => {
  it("falls back to running the job in process, within a few seconds", async () => {
    const run = vi.fn(async () => undefined);
    registerInline({ "assignment-created": run });
    expect(queueKind).toBe("bullmq");
    const start = Date.now();
    expect(await enqueue("assignment-created", { assignmentId: "a1" })).toBe("inline");
    expect(Date.now() - start).toBeLessThan(4_000);
    expect(run).toHaveBeenCalledWith({ assignmentId: "a1" });
  });

  it("reports Redis as unreachable for the readiness check", async () => {
    expect(await queueReachable()).toBe(false);
  });
});
