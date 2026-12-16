import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Gemini-only chain, no database: usage logging is mocked.
const usedToday = { tokens: 0 };
// The school's AI settings (Phase 3.5); null means a school row with the defaults.
const school: { current: { llmEnabled: boolean; studentAiEnabled: boolean; aiDailyTokens: number | null } | null } = { current: null };
vi.mock("../db.js", () => ({
  prisma: {
    school: { findUnique: vi.fn(async () => school.current) },
    // Names in the school, for PII redaction.
    user: { findMany: vi.fn(async () => [{ name: "Arjun Kumar" }, { name: "Priya Sharma" }]) },
    aiUsage: {
      create: vi.fn(),
      aggregate: vi.fn(async () => ({ _sum: { inputTokens: usedToday.tokens, outputTokens: 0 } })),
    },
  },
}));
vi.mock("../env.js", () => ({
  env: {
    GEMINI_API_KEY: "test-key",
    GEMINI_MODEL: "gemini-test",
    GEMINI_FAST_MODEL: "gemini-fast",
    CLAUDE_MODEL: "claude-sonnet-5-5",
    AI_DAILY_TOKENS_PER_SCHOOL: 1000,
  },
  isProd: false,
}));

const chunks = [
  { id: "c1", text: "Blue litmus turns red in acid.", page: 2, documentId: "d", documentTitle: "Notes", score: 0.9 },
];
const ctx = { schoolId: "s", userId: "u" };
let llm: typeof import("./llm.js");

const reply = (body: unknown, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
const gemini = (obj: unknown, finishReason = "STOP") => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason }],
  usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 },
});

beforeAll(async () => {
  llm = await import("./llm.js");
});
afterEach(() => vi.restoreAllMocks());

describe("PII redaction", () => {
  it("removes school names, emails and phone numbers before the provider sees the question", async () => {
    const f = reply(gemini({ answerable: true, answer: "It turns red.", sourceIds: [1] }));
    await llm.llmAnswer(ctx, "Arjun Kumar asks: mail priya@x.in or call 9876543210, what colour?", chunks);
    const sent = String((f.mock.calls[0][1] as RequestInit).body);
    expect(sent).not.toMatch(/Arjun|Kumar|priya@x\.in|9876543210/);
    expect(sent).toContain("[name] asks: mail [email] or call [phone], what colour?");
  });

  it("also cleans numbers that came from uploaded material", async () => {
    const f = reply(gemini({ answerable: true, answer: "It turns red.", sourceIds: [1] }));
    await llm.llmAnswer(ctx, "What colour?", [{ ...chunks[0], text: "Office phone 9876543210. Blue litmus turns red in acid." }]);
    expect(String((f.mock.calls[0][1] as RequestInit).body)).not.toContain("9876543210");
  });
});

describe("Gemini provider", () => {
  it("is the chain when only a Gemini key is set", () => {
    expect(llm.providers()).toEqual(["gemini"]);
    expect(llm.aiMode()).toBe("gemini");
  });

  it("returns a validated answer and keeps only real citations", async () => {
    const f = reply(gemini({ answerable: true, answer: "It turns red.", sourceIds: [1, 1, 9] }));
    const r = await llm.llmAnswer(ctx, "What colour?", chunks);
    expect(r).toEqual({ answerable: true, answer: "It turns red.", used: [0], provider: "gemini" });
    const [url, init] = f.mock.calls[0];
    // Short grounded answers are routed to the fast model.
    expect(String(url)).toContain("/models/gemini-fast:generateContent");
    expect((init as RequestInit).headers).toMatchObject({ "x-goog-api-key": "test-key" });
    const body = JSON.parse(String((init as RequestInit).body));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema.properties.answerable).toBeDefined();
  });

  it("treats an answer with no valid citation as not answerable", async () => {
    reply(gemini({ answerable: true, answer: "Made up.", sourceIds: [7] }));
    expect((await llm.llmAnswer(ctx, "q", chunks)).answerable).toBe(false);
  });

  it("rejects output that does not match the schema", async () => {
    reply(gemini({ answer: 42 }));
    await expect(llm.llmAnswer(ctx, "q", chunks)).rejects.toMatchObject({ code: "AI_BAD_OUTPUT" });
  });

  it("maps truncation, safety blocks, rate limits and server errors", async () => {
    reply(gemini({}, "MAX_TOKENS"));
    await expect(llm.llmAnswer(ctx, "q", chunks)).rejects.toMatchObject({ code: "AI_TRUNCATED" });
    reply(gemini({}, "SAFETY"));
    await expect(llm.llmAnswer(ctx, "q", chunks)).rejects.toMatchObject({ code: "AI_REFUSED" });
    reply({ error: "quota" }, 429);
    await expect(llm.llmAnswer(ctx, "q", chunks)).rejects.toMatchObject({ code: "AI_RATE_LIMIT" });
    reply({ error: "boom" }, 500);
    const err = await llm.llmAnswer(ctx, "q", chunks).catch((e) => e);
    expect(err.code).toBe("AI_UNAVAILABLE");
    expect(llm.isFallbackError(err)).toBe(true);
  });

  it("maps generated questions to 0-based source indexes", async () => {
    reply(gemini({ questions: [{ prompt: "P?", options: ["a", "b", "c", "d"], correctIndex: 1, explanation: "e", sourceId: 1 }] }));
    const r = await llm.llmQuestions(ctx, chunks, { chapter: "Acids", count: 1, difficulty: "easy", grade: 7, board: "CBSE" });
    expect(r.provider).toBe("gemini");
    expect(r.questions[0].sourceIndex).toBe(0);
  });

  it("routes question generation to the main model", async () => {
    const spy = reply(gemini({ questions: [] }));
    await llm.llmQuestions(ctx, chunks, { chapter: "Acids", count: 1, difficulty: "easy", grade: 7, board: "CBSE" });
    expect(String(spy.mock.calls[0][0])).toContain("/models/gemini-test:generateContent");
  });

  it("stops calling the LLM once the school's daily budget is used", async () => {
    usedToday.tokens = 1000;
    const spy = reply(gemini({ answerable: true, answer: "x", sourceIds: [1] }));
    const err = await llm.llmAnswer(ctx, "q", chunks).catch((e) => e);
    usedToday.tokens = 0;
    expect(err.code).toBe("AI_BUDGET");
    expect(llm.isFallbackError(err)).toBe(true); // the route falls back to offline answers
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("AI health for the readiness check", () => {
  it("is degraded after the provider fails and ok again after it answers", async () => {
    reply(gemini({ answerable: true, answer: "It turns red.", sourceIds: [1] }));
    await llm.llmAnswer(ctx, "What colour?", chunks);
    expect(llm.aiHealth()).toEqual({ providers: ["gemini"], failing: [], status: "ok" });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    await expect(llm.llmAnswer(ctx, "What colour?", chunks)).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
    expect(llm.aiHealth()).toMatchObject({ failing: ["gemini"], status: "degraded" });
    reply(gemini({ answerable: true, answer: "It turns red.", sourceIds: [1] }));
    await llm.llmAnswer(ctx, "What colour?", chunks);
    expect(llm.aiHealth().status).toBe("ok");
  });
});

describe("the school's AI settings (Phase 3.5)", () => {
  afterEach(() => {
    school.current = null;
    usedToday.tokens = 0;
  });

  it("with outside AI turned off, nothing is sent and the caller falls back", async () => {
    school.current = { llmEnabled: false, studentAiEnabled: true, aiDailyTokens: null };
    const f = reply(gemini({ answerable: true, answer: "It turns red.", sourceIds: [1] }));
    const err = await llm.llmAnswer(ctx, "What colour?", chunks).catch((e) => e);
    expect(err).toMatchObject({ code: "AI_OFF", status: 403 });
    expect(llm.isFallbackError(err)).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("uses the school's own daily budget instead of the server default", async () => {
    school.current = { llmEnabled: true, studentAiEnabled: true, aiDailyTokens: 50 };
    usedToday.tokens = 60; // under the server default of 1000, over this school's 50
    const f = reply(gemini({ answerable: true, answer: "It turns red.", sourceIds: [1] }));
    await expect(llm.llmAnswer(ctx, "What colour?", chunks)).rejects.toMatchObject({ code: "AI_BUDGET" });
    expect(f).not.toHaveBeenCalled();
  });

  it("a school turning AI off does not count as a provider outage", async () => {
    school.current = { llmEnabled: false, studentAiEnabled: true, aiDailyTokens: null };
    await llm.llmAnswer(ctx, "What colour?", chunks).catch(() => undefined);
    expect(llm.aiHealth().failing).toEqual([]);
  });

  it("reads the defaults when the school has set nothing", async () => {
    expect(await llm.schoolAi("s")).toEqual({ llmEnabled: true, studentAiEnabled: true, dailyLimit: 1000 });
  });
});
