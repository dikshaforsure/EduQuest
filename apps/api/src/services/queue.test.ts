import { describe, expect, it, vi } from "vitest";

// No REDIS_URL: jobs must run in the API process through the registered runner.
vi.mock("../env.js", () => ({ env: {} }));
const { enqueue, queueKind, registerInline } = await import("./queue.js");

describe("queue without Redis", () => {
  it("runs the job in process", async () => {
    const run = vi.fn(async () => undefined);
    registerInline({ "ingest-document": run });
    await enqueue("ingest-document", { documentId: "d1" });
    expect(queueKind).toBe("inline");
    expect(run).toHaveBeenCalledWith({ documentId: "d1" });
  });
});

describe("readiness without Redis", () => {
  it("has no queue to check", async () => {
    const { queueReachable } = await import("./queue.js");
    expect(await queueReachable()).toBeNull();
  });
});
