import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION } from "@eduquest/shared";

/**
 * Phase 3.5: privacy and the pilot. The privacy notice gate, the school's AI settings, deleting and
 * exporting a person's data, feedback and the retention clean-up, over HTTP against a real database.
 *
 * A Gemini key is set and every call to Google is counted (and fails), so the tests can show that
 * with outside AI off nothing is even attempted.
 */
vi.hoisted(() => {
  process.env.GEMINI_API_KEY = "privacy-test-key";
});
// Word-count vectors, so a question made of a chunk's words finds that chunk (see degradation.test.ts).
vi.mock("../../src/services/embeddings.js", () => {
  const vec = (t: string) => {
    const v = new Array<number>(384).fill(0);
    for (const w of t.toLowerCase().match(/[a-z]{3,}/g) ?? []) v[[...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 384, 7)] += 1;
    const n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  };
  return { EMBEDDING_MODEL: "test-words", embed: async (texts: string[]) => texts.map(vec), toVectorLiteral: (v: number[]) => `[${v.join(",")}]` };
});

const { app, as, makeAssignedQuiz, makeSchool, owner, prisma, resetDb } = await import("./helpers.js");
const { default: request } = await import("supertest");
const { hashPassword } = await import("../../src/auth.js");
type School = Awaited<ReturnType<typeof makeSchool>>;

const PDF = readFileSync(path.resolve(__dirname, "../../../../samples/acids-bases-notes.pdf"));
const realFetch = globalThis.fetch;
let llmCalls = 0;
let a: School;
let b: School;

beforeAll(async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      llmCalls++;
      throw new TypeError("fetch failed");
    }
    return realFetch(url, init);
  });
  await resetDb();
  a = await makeSchool("priv-a");
  b = await makeSchool("priv-b");
});
afterAll(() => vi.restoreAllMocks());

describe("the privacy notice", () => {
  it("a new user can use nothing until they accept the current notice", async () => {
    await prisma.user.update({ where: { id: a.student2.id }, data: { privacyVersion: null } });
    const me = await as(a.student2).get("/api/auth/me");
    expect(me.body).toMatchObject({ privacyAccepted: false });
    const refused = await as(a.student2).get("/api/assignments");
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("PRIVACY_NOT_ACCEPTED");
  });

  it("accepting an old version does not count; the current one does, with the time recorded", async () => {
    expect((await as(a.student2).post("/api/auth/privacy").send({ version: "2020-01-01" })).status).toBe(400);
    expect((await as(a.student2).post("/api/auth/privacy").send({ version: PRIVACY_VERSION })).status).toBe(200);
    expect((await as(a.student2).get("/api/auth/me")).body.privacyAccepted).toBe(true);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: a.student2.id } });
    expect(row.privacyVersion).toBe(PRIVACY_VERSION);
    expect(row.privacyAcceptedAt).toBeInstanceOf(Date);
    expect((await as(a.student2).get("/api/assignments")).status).toBe(200);
  });

  it("a notice from before a change has to be accepted again", async () => {
    await prisma.user.update({ where: { id: a.student2.id }, data: { privacyVersion: "2026-01-01" } });
    expect((await as(a.student2).get("/api/auth/me")).body.privacyAccepted).toBe(false);
    await prisma.user.update({ where: { id: a.student2.id }, data: { privacyVersion: PRIVACY_VERSION } });
  });
});

describe("school AI settings", () => {
  it("the admin reads the defaults, with the server's token budget", async () => {
    const res = await as(a.admin).get("/api/school/settings");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ llmEnabled: true, studentAiEnabled: true, aiDailyTokens: null, aiLogDays: 90 });
    expect(res.body.defaultDailyTokens).toBeGreaterThan(0);
  });

  it("only the admin can change them, within limits, and only for their own school", async () => {
    expect((await as(a.teacher).patch("/api/school/settings").send({ llmEnabled: false })).status).toBe(403);
    expect((await as(a.admin).patch("/api/school/settings").send({ aiLogDays: 3 })).status).toBe(400);
    expect((await as(a.admin).patch("/api/school/settings").send({ aiDailyTokens: -1 })).status).toBe(400);
    const ok = await as(a.admin).patch("/api/school/settings").send({ aiLogDays: 30, aiDailyTokens: 20000 });
    expect(ok.body).toMatchObject({ aiLogDays: 30, aiDailyTokens: 20000 });
    expect((await prisma.school.findUniqueOrThrow({ where: { id: b.school.id } })).aiLogDays).toBe(90);
    await as(a.admin).patch("/api/school/settings").send({ aiLogDays: 90, aiDailyTokens: null });
  });

  it("the database itself refuses an out-of-range setting", async () => {
    await expect(owner.$executeRaw`UPDATE "School" SET "aiLogDays" = 1000 WHERE id = ${a.school.id}`).rejects.toThrow(/aiLogDays_range/);
  });
});

describe("outside AI and student AI switches", () => {
  let question = "";
  beforeAll(async () => {
    const up = await as(a.teacher)
      .post("/api/documents")
      .field("subjectId", a.subject.id)
      .field("title", "Acids notes")
      .field("type", "NOTES")
      .attach("file", PDF, { filename: "acids.pdf", contentType: "application/pdf" });
    expect(up.status).toBe(201);
    const end = Date.now() + 20_000;
    while ((await prisma.document.findUniqueOrThrow({ where: { id: up.body.id } })).status === "PROCESSING" && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 150));
    }
    const chunk = await prisma.chunk.findFirstOrThrow({ where: { documentId: up.body.id }, orderBy: { page: "asc" } });
    question = chunk.text.replace(/\s+/g, " ").slice(0, 480);
  });

  it("with outside AI on, Ask tries the provider first", async () => {
    const before = llmCalls;
    const res = await as(a.student).post("/api/ai/ask").send({ subjectId: a.subject.id, question });
    expect(res.status).toBe(200);
    expect(llmCalls).toBeGreaterThan(before);
  });

  it("with outside AI off, Ask still answers, offline, and nothing is sent", async () => {
    await as(a.admin).patch("/api/school/settings").send({ llmEnabled: false });
    await prisma.answerCache.deleteMany({}); // a cached answer would skip the provider anyway
    const before = llmCalls;
    const res = await as(a.student).post("/api/ai/ask").send({ subjectId: a.subject.id, question });
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe("offline");
    expect(llmCalls).toBe(before);
    expect((await as(a.admin).get("/api/ai/usage")).body.mode).toBe("offline");
    await as(a.admin).patch("/api/school/settings").send({ llmEnabled: true });
  });

  it("with student AI off, students lose Ask and the coach; teachers keep Ask", async () => {
    await as(a.admin).patch("/api/school/settings").send({ studentAiEnabled: false });
    expect((await as(a.student).get("/api/auth/me")).body.studentAi).toBe(false);
    const ask = await as(a.student).post("/api/ai/ask").send({ subjectId: a.subject.id, question: "What is an acid?" });
    expect(ask.status).toBe(403);
    expect(ask.body.error.code).toBe("AI_OFF_FOR_STUDENTS");
    expect((await as(a.student).post("/api/coach").send({ message: "Help me revise acids" })).status).toBe(403);
    expect((await as(a.teacher).post("/api/ai/ask").send({ subjectId: a.subject.id, question: "What is an acid?" })).status).toBe(200);
    // School B is unaffected.
    expect((await as(b.student).get("/api/auth/me")).body.studentAi).toBe(true);
    await as(a.admin).patch("/api/school/settings").send({ studentAiEnabled: true });
  });
});

describe("deleting and exporting a person's data", () => {
  let gone: School["student"];
  beforeAll(async () => {
    // A student with a full record: an attempt with answers, mastery, a completion, an AI question, feedback.
    gone = await prisma.user.create({
      data: { schoolId: a.school.id, role: "STUDENT", name: "Leaving Student", email: "leaving@priv-a.test", passwordHash: "x", classId: a.cls.id, privacyVersion: PRIVACY_VERSION },
    });
    const { quiz, questions, assignment } = await makeAssignedQuiz(a);
    const answers = questions.map((q) => ({ questionId: q.id, selectedIndex: 0 }));
    expect((await as(gone).post(`/api/quizzes/${quiz.id}/attempts`).send({ answers, assignmentId: assignment.id })).status).toBe(201);
    expect((await as(gone).post("/api/ai/ask").send({ subjectId: a.subject.id, question: "What turns litmus red?" })).status).toBe(200);
    expect((await as(gone).post("/api/feedback").send({ kind: "idea", page: "/student", message: "More games please" })).status).toBe(201);
  });

  const record = async (id: string) => ({
    attempts: await prisma.quizAttempt.count({ where: { studentId: id } }),
    answers: await prisma.answerEvent.count({ where: { studentId: id } }),
    mastery: await prisma.mastery.count({ where: { studentId: id } }),
    completions: await prisma.assignmentCompletion.count({ where: { studentId: id } }),
    aiTraces: await prisma.aiTrace.count({ where: { userId: id } }),
    feedback: await prisma.feedback.count({ where: { userId: id } }),
  });

  it("the admin exports everything held about the student, without the password hash", async () => {
    const res = await as(a.admin).get(`/api/users/${gone.id}/export`);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain(`eduquest-data-${gone.id}.json`);
    const data = JSON.parse(res.text);
    expect(data).toMatchObject({ id: gone.id, email: "leaving@priv-a.test", role: "STUDENT" });
    expect(data.attempts.length).toBe(1);
    expect(data.answers.length).toBe(2);
    expect(data.mastery.length).toBeGreaterThan(0);
    expect(data.aiTraces[0].input).toBe("What turns litmus red?");
    expect(data.feedback[0].message).toBe("More games please");
    expect(res.text).not.toMatch(/passwordHash|tokenVersion/);
  });

  it("nobody else can export it", async () => {
    expect((await as(b.admin).get(`/api/users/${gone.id}/export`)).status).toBe(404);
    expect((await as(a.teacher).get(`/api/users/${gone.id}/export`)).status).toBe(403);
    expect((await as(a.parent).get(`/api/users/${gone.id}/export`)).status).toBe(403);
  });

  it("the admin corrects a name, email or class on request; nobody else can", async () => {
    const ok = await as(a.admin).patch(`/api/users/${gone.id}`).send({ name: "Leaving Student-Kumar", email: "LEAVING2@priv-a.test", classId: a.otherClass.id });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ name: "Leaving Student-Kumar", email: "leaving2@priv-a.test", classId: a.otherClass.id });
    expect((await as(a.admin).patch(`/api/users/${gone.id}`).send({ email: a.teacher.email })).status).toBe(409);
    expect((await as(a.admin).patch(`/api/users/${a.teacher.id}`).send({ classId: a.cls.id })).status).toBe(400);
    expect((await as(a.admin).patch(`/api/users/${gone.id}`).send({ classId: b.cls.id })).status).toBe(404);
    expect((await as(b.admin).patch(`/api/users/${gone.id}`).send({ name: "Hijack" })).status).toBe(404);
    expect((await as(a.teacher).patch(`/api/users/${gone.id}`).send({ name: "Hijack" })).status).toBe(403);
    await as(a.admin).patch(`/api/users/${gone.id}`).send({ classId: a.cls.id });
  });

  it("deleting the student deletes their whole record", async () => {
    const before = await record(gone.id);
    expect(Object.values(before).every((n) => n > 0)).toBe(true);
    expect((await as(a.admin).delete(`/api/users/${gone.id}`)).status).toBe(200);
    expect(await record(gone.id)).toEqual({ attempts: 0, answers: 0, mastery: 0, completions: 0, aiTraces: 0, feedback: 0 });
  });
});

describe("pilot feedback", () => {
  it("anyone can send a note, parents included; the page keeps only its path", async () => {
    const t = await as(a.teacher).post("/api/feedback").send({ kind: "problem", page: "/teacher/questions?subjectId=x#top", message: "The save button is hard to find" });
    expect(t.status).toBe(201);
    expect((await prisma.feedback.findUniqueOrThrow({ where: { id: t.body.id } })).page).toBe("/teacher/questions");
    expect((await as(a.parent).post("/api/feedback").send({ kind: "praise", page: "/parent", message: "The weekly summary is useful" })).status).toBe(201);
    expect((await as(b.student).post("/api/feedback").send({ kind: "idea", page: "/student", message: "Dark mode please" })).status).toBe(201);
  });

  it("rejects an unknown kind and a note that is too short", async () => {
    expect((await as(a.teacher).post("/api/feedback").send({ kind: "rant", page: "/", message: "Something long enough" })).status).toBe(400);
    expect((await as(a.teacher).post("/api/feedback").send({ kind: "idea", page: "/", message: "ok" })).status).toBe(400);
  });

  it("each admin sees and triages only their own school's notes", async () => {
    const list = (await as(a.admin).get("/api/feedback")).body as { id: string; message: string; userName: string; status: string }[];
    expect(list.map((f) => f.message).sort()).toEqual(["The save button is hard to find", "The weekly summary is useful"]);
    expect(list.every((f) => f.userName && f.status === "new")).toBe(true);
    const id = list[0].id;
    expect((await as(b.admin).patch(`/api/feedback/${id}`).send({ status: "done" })).status).toBe(404);
    expect((await as(a.teacher).get("/api/feedback")).status).toBe(403);
    expect((await as(a.admin).patch(`/api/feedback/${id}`).send({ status: "seen" })).status).toBe(200);
    const seen = (await as(a.admin).get("/api/feedback?status=seen")).body as { id: string }[];
    expect(seen.map((f) => f.id)).toEqual([id]);
  });
});

describe("retention", () => {
  const old = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  it("deletes what is past its period, by each school's setting, and keeps the rest", async () => {
    await as(a.admin).patch("/api/school/settings").send({ aiLogDays: 30 });
    const trace = (s: School, days: number) =>
      prisma.aiTrace.create({ data: { schoolId: s.school.id, userId: s.student.id, feature: "ask", mode: "offline", input: `q ${days}`, latencyMs: 1, createdAt: old(days) } });
    await trace(a, 45); // past A's 30 days
    await trace(a, 10);
    await trace(b, 45); // within B's default 90
    await prisma.notification.create({ data: { userId: a.student.id, kind: "ASSIGNMENT_NEW", dedupeKey: "old-one", createdAt: old(200) } });
    await prisma.aiUsage.create({ data: { schoolId: a.school.id, userId: a.student.id, feature: "ask", model: "m", inputTokens: 1, outputTokens: 1, costUsd: 0, createdAt: old(500) } });
    await prisma.feedback.create({ data: { schoolId: a.school.id, userId: a.teacher.id, role: "TEACHER", kind: "idea", page: "/", message: "old and done", status: "done", createdAt: old(400) } });

    const res = await as(a.admin).post("/api/jobs/retention");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ schools: 1, aiTraces: 1, notifications: 1, aiUsage: 1, feedback: 1 });

    const inputs = (await prisma.aiTrace.findMany({ where: { input: { startsWith: "q " } }, select: { input: true, schoolId: true } }))
      .map((t) => `${t.schoolId === a.school.id ? "A" : "B"} ${t.input}`)
      .sort();
    expect(inputs).toEqual(["A q 10", "B q 45"]);
  });

  it("an admin's run touches only their own school", async () => {
    await prisma.aiTrace.create({ data: { schoolId: b.school.id, userId: b.student.id, feature: "ask", mode: "offline", input: "b ancient", latencyMs: 1, createdAt: old(300) } });
    await as(a.admin).post("/api/jobs/retention");
    expect(await prisma.aiTrace.count({ where: { input: "b ancient" } })).toBe(1);
  });
});

describe("passwords for a pilot (initial ones are handed out on paper)", () => {
  const fresh = async (email: string) =>
    prisma.user.create({
      data: { schoolId: a.school.id, role: "TEACHER", name: "Pw Teacher", email, passwordHash: await hashPassword("initial-pass-1"), privacyVersion: PRIVACY_VERSION },
    });
  const signIn = (email: string, password: string) => request(app).post("/api/auth/login").send({ email, password });

  it("a user changes their own password; other sessions end, this one carries on", async () => {
    const u = await fresh("pw-self@priv-a.test");
    const old = as(u); // a cookie from before the change
    expect((await old.post("/api/auth/password").send({ current: "wrong-pass-1", next: "brand-new-pass-1" })).status).toBe(400);
    expect((await old.post("/api/auth/password").send({ current: "initial-pass-1", next: "short" })).status).toBe(400);
    expect((await old.post("/api/auth/password").send({ current: "initial-pass-1", next: "initial-pass-1" })).status).toBe(400);
    const ok = await old.post("/api/auth/password").send({ current: "initial-pass-1", next: "brand-new-pass-1" });
    expect(ok.status).toBe(200);
    const cookie = ok.headers["set-cookie"];
    expect(cookie).toBeDefined();
    expect((await old.get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie)).status).toBe(200);
    expect((await signIn(u.email, "initial-pass-1")).status).toBe(401);
    expect((await signIn(u.email, "brand-new-pass-1")).status).toBe(200);
  });

  it("the admin resets a forgotten password, which signs that person out everywhere", async () => {
    const u = await fresh("pw-reset@priv-a.test");
    expect((await as(a.admin).patch(`/api/users/${u.id}`).send({ password: "short" })).status).toBe(400);
    expect((await as(b.admin).patch(`/api/users/${u.id}`).send({ password: "taken-over-pass-1" })).status).toBe(404);
    expect((await as(a.admin).patch(`/api/users/${u.id}`).send({ password: "reset-by-admin-1" })).status).toBe(200);
    expect((await as(u).get("/api/auth/me")).status).toBe(401);
    expect((await signIn(u.email, "reset-by-admin-1")).status).toBe(200);
  });
});
