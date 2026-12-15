import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../env.js", () => ({ env: { ML_SERVICE_URL: "http://ml.test", ML_SERVICE_TOKEN: "tok", ML_TIMEOUT_MS: 50 } }));
vi.mock("../db.js", () => ({ prisma: {} }));
vi.mock("../logger.js", () => ({ logger: { warn: vi.fn() } }));

const { predictKnowledge, resetMlClient } = await import("./ml.js");

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("ML client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetMlClient();
  });

  it("returns predictions keyed by skill and sends the internal token", async () => {
    const fetchMock = vi.fn(async () => ok({ predictions: [{ skill: "s::Acids", p_known: 0.6, p_next_correct: 0.62, mastered: false, model: "bkt" }] }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await predictKnowledge([{ skill: "s::Acids", answers: [true] }]);
    expect(r?.get("s::Acids")?.p_next_correct).toBe(0.62);
    const init = (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1];
    expect((init.headers as Record<string, string>)["x-internal-token"]).toBe("tok");
  });

  it("returns null on failure and then stops calling for a while", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await predictKnowledge([{ skill: "x", answers: [true] }])).toBeNull();
    expect(await predictKnowledge([{ skill: "x", answers: [true] }])).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats a malformed response as a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ok({ predictions: [{ skill: "x", p_known: 7 }] })));
    expect(await predictKnowledge([{ skill: "x", answers: [true] }])).toBeNull();
  });

  it("does not call the service with nothing to predict", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await predictKnowledge([])).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
