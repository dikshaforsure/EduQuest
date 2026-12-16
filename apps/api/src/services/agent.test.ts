import { describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";

vi.mock("../db.js", () => ({ prisma: { school: { findUnique: vi.fn(async () => null) }, aiUsage: { create: vi.fn(), aggregate: vi.fn(async () => ({ _sum: { inputTokens: 0, outputTokens: 0 } })) } } }));
vi.mock("../env.js", () => ({ env: { AI_DAILY_TOKENS_PER_SCHOOL: 1000 }, isProd: false }));

const { runAgent } = await import("./agent.js");
const { HttpError } = await import("../http.js");
type Adapter = import("./agent.js").Adapter;

const ctx = { schoolId: "s", userId: "u" };
const finish = { name: "submit", description: "done", schema: z.object({ answer: z.string() }) };

/** A fake model that replays a script of tool calls, one entry per turn. */
function scripted(turns: { name: string; args: unknown }[][], provider: "claude" | "gemini" = "gemini") {
  const seen: unknown[] = [];
  let i = 0;
  const adapter: Adapter = {
    provider,
    turn: async ({ mustFinish }) => {
      const calls = (turns[i++] ?? []).map((c, k) => ({ id: `t${i}_${k}`, ...c }));
      seen.push({ mustFinish, calls: calls.map((c) => c.name) });
      return { calls, raw: null };
    },
    addToolResults: (r) => void seen.push({ results: r.map((x) => x.output) }),
    nudge: (t) => void seen.push({ nudge: t }),
  };
  return { adapter, seen };
}

const echo = { name: "echo", description: "echo", schema: z.object({ x: z.number() }), run: vi.fn(async ({ x }: { x: number }) => ({ x })) };

describe("runAgent", () => {
  it("runs tools, then returns the validated finish input", async () => {
    const { adapter } = scripted([[{ name: "echo", args: { x: 1 } }], [{ name: "submit", args: { answer: "ok" } }]]);
    const r = await runAgent(ctx, { system: "", user: "", tools: [echo], finish, maxSteps: 5 }, () => [adapter]);
    expect(r.result).toEqual({ answer: "ok" });
    expect(r.steps).toEqual([{ tool: "echo", args: { x: 1 }, ok: true }]);
  });

  it("stops after maxSteps and tells the model to finish on the last step", async () => {
    const loop = Array.from({ length: 10 }, () => [{ name: "echo", args: { x: 1 } }]);
    const { adapter, seen } = scripted(loop);
    const err = await runAgent(ctx, { system: "", user: "", tools: [echo], finish, maxSteps: 3 }, () => [adapter]).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.code).toBe("AI_BAD_OUTPUT"); // a fallback code: the route switches to the offline planner
    expect(seen.filter((s) => (s as { calls?: unknown }).calls).length).toBe(3);
    expect((seen.at(-2) as { mustFinish: boolean }).mustFinish).toBe(true);
  });

  it("returns tool errors and bad arguments to the model instead of crashing", async () => {
    const boom = { name: "boom", description: "", schema: z.object({}), run: async () => { throw new HttpError(403, "You do not teach this subject", "FORBIDDEN"); } };
    const { adapter, seen } = scripted([
      [{ name: "echo", args: { x: "not a number" } }, { name: "boom", args: {} }, { name: "nope", args: {} }],
      [{ name: "submit", args: { answer: "ok" } }],
    ]);
    const r = await runAgent(ctx, { system: "", user: "", tools: [echo, boom], finish, maxSteps: 5 }, () => [adapter]);
    const results = (seen.find((s) => (s as { results?: unknown }).results) as { results: { error: string }[] }).results;
    expect(results.map((x) => x.error)).toEqual(["Invalid arguments", "You do not teach this subject", "Unknown tool nope"]);
    expect(r.steps.every((s) => !s.ok)).toBe(true);
  });

  it("asks again when the finish input is invalid", async () => {
    const { adapter } = scripted([[{ name: "submit", args: { wrong: 1 } }], [{ name: "submit", args: { answer: "fixed" } }]]);
    const r = await runAgent(ctx, { system: "", user: "", tools: [], finish, maxSteps: 5 }, () => [adapter]);
    expect(r.result.answer).toBe("fixed");
  });

  it("falls back to the next provider when one fails", async () => {
    const down: Adapter = { provider: "claude", turn: async () => { throw new HttpError(502, "down", "AI_UNAVAILABLE"); }, addToolResults: () => {}, nudge: () => {} };
    const { adapter } = scripted([[{ name: "submit", args: { answer: "from gemini" } }]]);
    const r = await runAgent(ctx, { system: "", user: "", tools: [], finish, maxSteps: 5 }, () => [down, adapter]);
    expect(r.provider).toBe("gemini");
  });

  it("does not fall back on a refusal", async () => {
    const refusing: Adapter = { provider: "claude", turn: async () => { throw new HttpError(422, "no", "AI_REFUSED"); }, addToolResults: () => {}, nudge: () => {} };
    const { adapter } = scripted([[{ name: "submit", args: { answer: "x" } }]]);
    await expect(runAgent(ctx, { system: "", user: "", tools: [], finish, maxSteps: 5 }, () => [refusing, adapter])).rejects.toMatchObject({ code: "AI_REFUSED" });
  });
});
