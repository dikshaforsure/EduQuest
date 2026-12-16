import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Phase 3.4: the app keeps working, minus AI, when its helpers are down. This file starts the API
 * with all three configured but broken:
 *  - an LLM key whose provider always fails (the network call is refused),
 *  - an ML service URL with nothing listening,
 *  - a Redis URL with nothing listening.
 * Students and teachers should still log in, upload, ask, take quizzes and get mastery updates,
 * and the readiness check should say "degraded", not "down".
 */
vi.hoisted(() => {
  // Runs after test/integration/env.ts and before the app is imported, so env.ts sees these.
  Object.assign(process.env, {
    GEMINI_API_KEY: "outage-test-key",
    ML_SERVICE_URL: "http://127.0.0.1:9",
    ML_SERVICE_TOKEN: "outage-test-token",
    REDIS_URL: "redis://127.0.0.1:1",
  });
});

// Word-count vectors: a question shares words with the chunk that answers it, so retrieval finds it
// as relevant and the LLM path is really tried (a hash of the whole text would never match).
vi.mock("../../src/services/embeddings.js", () => {
  const vec = (t: string) => {
    const v = new Array<number>(384).fill(0);
    for (const w of t.toLowerCase().match(/[a-z]{3,}/g) ?? []) v[[...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 384, 7)] += 1;
    const n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  };
  return { EMBEDDING_MODEL: "test-words", embed: async (texts: string[]) => texts.map(vec), toVectorLiteral: (v: number[]) => `[${v.join(",")}]` };
});

const { as, makeAssignedQuiz, makeSchool, prisma, resetDb } = await import("./helpers.js");
const { base } = await import("../../src/db.js");

const PDF = readFileSync(path.resolve(__dirname, "../../../../samples/acids-bases-notes.pdf"));
const realFetch = globalThis.fetch;
let llmCalls = 0;
let s: Awaited<ReturnType<typeof makeSchool>>;

beforeAll(async () => {
  // The LLM provider is "down": every call to it fails like a dropped connection.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      llmCalls++;
      throw new TypeError("fetch failed");
    }
    return realFetch(url, init);
  });
  await resetDb();
  s = await makeSchool("down");
});
afterAll(() => vi.restoreAllMocks());

describe("with the LLM, ML service and Redis all down", () => {
  let docId = "";

  it("a teacher's upload is still processed, in the API process", async () => {
    const res = await as(s.teacher)
      .post("/api/documents")
      .field("subjectId", s.subject.id)
      .field("title", "Acids notes")
      .field("type", "NOTES")
      .attach("file", PDF, { filename: "acids.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(201);
    docId = res.body.id;
    const end = Date.now() + 20_000;
    let status = "PROCESSING";
    while (status === "PROCESSING" && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 150));
      status = (await prisma.document.findUniqueOrThrow({ where: { id: docId } })).status;
    }
    expect(status).toBe("READY");
  });

  it("a student's question is answered from the notes by the offline engine", async () => {
    // Asking with a chunk's own words makes retrieval certain, so the answer has to come from somewhere.
    const chunk = await prisma.chunk.findFirstOrThrow({ where: { documentId: docId }, orderBy: { page: "asc" } });
    const question = chunk.text.replace(/\s+/g, " ").slice(0, 480);
    const res = await as(s.student).post("/api/ai/ask").send({ subjectId: s.subject.id, question });
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe("offline");
    expect(res.body.answer).toBeTruthy();
    expect(llmCalls).toBeGreaterThan(0); // it did try the provider first
  });

  it("a teacher still gets question drafts, from the offline generator", async () => {
    const res = await as(s.teacher).post("/api/ai/generate-questions").send({ subjectId: s.subject.id, documentId: docId, chapter: "Acids and bases", count: 2 });
    expect(res.status).toBe(201);
    expect(res.body.mode).toBe("offline");
  });

  it("a quiz is graded and mastery updated with the local model", async () => {
    const { quiz, questions, assignment } = await makeAssignedQuiz(s);
    const answers = questions.map((q) => ({ questionId: q.id, selectedIndex: 0 }));
    const res = await as(s.student).post(`/api/quizzes/${quiz.id}/attempts`).send({ answers, assignmentId: assignment.id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ total: 2, countedForMastery: true });
    expect(await prisma.mastery.count({ where: { studentId: s.student.id } })).toBeGreaterThan(0);
  });

  it("the student's mastery page uses the local model when the ML service is down", async () => {
    const res = await as(s.student).get("/api/mastery/me");
    expect(res.status).toBe(200);
    expect(res.body.engine).toBe("local");
  });

  it("the readiness check reports degraded, with a 200", async () => {
    const res = await as(null).get("/api/health/ready");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "degraded", checks: { database: "ok", queue: "degraded", ml: "degraded", ai: "degraded" } });
  });

  it("the readiness check fails with 503 only when the database is unreachable", async () => {
    const spy = vi.spyOn(base, "$queryRaw").mockRejectedValueOnce(new Error("connection refused"));
    const res = await as(null).get("/api/health/ready");
    spy.mockRestore();
    expect(res.status).toBe(503);
    expect(res.body.status).toBe("down");
    expect(res.body.checks.database).toBe("down");
  });
});
