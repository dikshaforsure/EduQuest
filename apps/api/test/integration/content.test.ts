import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION } from "@eduquest/shared";
import { as, makeSchool, prisma, resetDb, type School } from "./helpers.js";

/**
 * Admin setup, games, documents and the AI features, over HTTP.
 * The embedding model is replaced by a hash of the text: same text, same vector, no 120 MB download.
 * With no LLM key set, AI features run on the offline engine, which is what we test here.
 * The AI quality itself is measured by the eval suite (Phase 3.2), not by these tests.
 */
vi.mock("../../src/services/embeddings.js", () => {
  const vec = (t: string) => {
    const h = createHash("sha256").update(t.toLowerCase()).digest();
    const v = Array.from({ length: 384 }, (_, i) => h[i % 32] / 255 - 0.5);
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  };
  return {
    EMBEDDING_MODEL: "test-hash",
    embed: async (texts: string[]) => texts.map(vec),
    toVectorLiteral: (v: number[]) => `[${v.join(",")}]`,
  };
});

let s: School;
const PDF = readFileSync(path.resolve(__dirname, "../../../../samples/acids-bases-notes.pdf"));

async function eventually<T>(fn: () => Promise<T | null | undefined | false>, ms = 20_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((r) => setTimeout(r, 150));
  }
}

beforeAll(async () => {
  await resetDb();
  s = await makeSchool("c");
});

describe("admin: classes, subjects, people", () => {
  let classId = "";
  let subjectId = "";
  let teacherId = "";

  it("creates a class and a subject in it", async () => {
    const c = await as(s.admin).post("/api/classes").send({ name: "9-C", grade: 9, board: "TN" });
    expect(c.status).toBe(201);
    classId = c.body.id;
    expect((await as(s.admin).post("/api/classes").send({ name: "9-C", grade: 9, board: "TN" })).status).toBe(409);
    const sub = await as(s.admin).post("/api/subjects").send({ classId, name: "History" });
    expect(sub.status).toBe(201);
    subjectId = sub.body.id;
  });

  it("adds a teacher, links them to the subject, and lists people by role", async () => {
    const t = await as(s.admin).post("/api/users").send({ role: "TEACHER", name: "New Teacher", email: "NEW.teacher@c.test", password: "long-enough-pw" });
    expect(t.status).toBe(201);
    expect(t.body.email).toBe("new.teacher@c.test");
    expect(t.body).not.toHaveProperty("passwordHash");
    teacherId = t.body.id;
    expect((await as(s.admin).post("/api/teacher-assignments").send({ teacherId, subjectId })).status).toBe(201);
    const users = (await as(s.admin).get("/api/users")).body;
    expect(JSON.stringify(users)).not.toContain("passwordHash");
    expect(JSON.stringify(users)).toContain("new.teacher@c.test");
  });

  it("students need a class; parents need at least one child", async () => {
    expect((await as(s.admin).post("/api/users").send({ role: "STUDENT", name: "No Class", email: "nc@c.test", password: "long-enough-pw" })).status).toBe(400);
    expect((await as(s.admin).post("/api/users").send({ role: "PARENT", name: "No Kid", email: "nk@c.test", password: "long-enough-pw", childIds: [] })).status).toBe(400);
    const p = await as(s.admin)
      .post("/api/users")
      .send({ role: "PARENT", name: "Two Kids", email: "tk@c.test", password: "long-enough-pw", childIds: [s.student.id, s.student2.id] });
    expect(p.status).toBe(201);
    expect(await prisma.parentLink.count({ where: { parentId: p.body.id } })).toBe(2);
  });

  it("will not delete a class or subject that is still in use, or the admin themself", async () => {
    expect((await as(s.admin).delete(`/api/classes/${classId}`)).status).toBe(409);
    expect((await as(s.admin).delete(`/api/users/${s.admin.id}`)).status).toBe(400);
  });

  it("removes the link, then the subject, then the class, then the teacher", async () => {
    const link = await prisma.teacherAssignment.findFirstOrThrow({ where: { teacherId } });
    expect((await as(s.admin).delete(`/api/teacher-assignments/${link.id}`)).status).toBe(200);
    expect((await as(s.admin).delete(`/api/subjects/${subjectId}`)).status).toBe(200);
    expect((await as(s.admin).delete(`/api/classes/${classId}`)).status).toBe(200);
    expect((await as(s.admin).delete(`/api/users/${teacherId}`)).status).toBe(200);
  });

  it("subjects are filtered by role", async () => {
    expect(((await as(s.teacher).get("/api/subjects")).body as { id: string }[]).map((x) => x.id)).toEqual([s.subject.id]);
    expect(((await as(s.otherStudent).get("/api/subjects")).body as { id: string }[]).map((x) => x.id)).toEqual([s.otherSubject.id]);
    expect((await as(s.admin).get("/api/subjects")).body).toHaveLength(2);
  });
});

describe("games", () => {
  it("accepts only Wordwall embeds, from a link or from iframe code", async () => {
    const base = { title: "Acid or base?", board: "CBSE", grade: 7, subject: "Science", chapter: "Acids, bases and salts" };
    expect((await as(s.teacher).post("/api/games").send({ ...base, embed: "https://evil.example/embed/x" })).status).toBe(400);
    expect((await as(s.teacher).post("/api/games").send({ ...base, embed: '<iframe src="javascript:alert(1)"></iframe>' })).status).toBe(400);
    const ok = await as(s.teacher).post("/api/games").send({ ...base, embed: '<iframe src="https://wordwall.net/embed/0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d"></iframe>' });
    expect(ok.status).toBe(201);
    expect(ok.body.embedUrl).toMatch(/^https:\/\/wordwall\.net\/embed\//);
    const list = (await as(s.student).get("/api/games?grade=7")).body as { id: string }[];
    expect(list.map((g) => g.id)).toContain(ok.body.id);
  });

  it("a teacher can delete only their own game", async () => {
    const mine = (await as(s.teacher).post("/api/games").send({ title: "Mine", board: "CBSE", grade: 7, subject: "Science", chapter: "X", embed: "https://wordwall.net/embed/mine0000000000000000000000000001" })).body;
    const t2 = await prisma.user.create({ data: { schoolId: s.school.id, role: "TEACHER", name: "T2", email: "t2@c.test", passwordHash: "x", privacyVersion: PRIVACY_VERSION } });
    expect((await as(t2).delete(`/api/games/${mine.id}`)).status).toBe(404);
    expect((await as(s.teacher).delete(`/api/games/${mine.id}`)).status).toBe(200);
  });

  it("a student can mark an assigned game as played", async () => {
    const game = (await as(s.teacher).post("/api/games").send({ title: "Played", board: "CBSE", grade: 7, subject: "Science", chapter: "Y", embed: "https://wordwall.net/embed/played00000000000000000000000001" })).body;
    const a = (await as(s.teacher).post("/api/assignments").send({ classId: s.cls.id, type: "GAME", gameId: game.id })).body;
    expect((await as(s.student).post(`/api/assignments/${a.id}/complete`)).status).toBe(200);
    expect(await prisma.assignmentCompletion.count({ where: { assignmentId: a.id, studentId: s.student.id } })).toBe(1);
    expect([403, 404]).toContain((await as(s.otherStudent).post(`/api/assignments/${a.id}/complete`)).status);
  });
});

describe("documents", () => {
  let docId = "";

  it("refuses files that are not PDFs, whatever their name says", async () => {
    const res = await as(s.teacher)
      .post("/api/documents")
      .field("subjectId", s.subject.id)
      .field("title", "Fake")
      .field("type", "NOTES")
      .attach("file", Buffer.from("MZ this is an exe"), { filename: "notes.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(400);
  });

  it("uploads a PDF, which is split, embedded and marked READY", async () => {
    const res = await as(s.teacher)
      .post("/api/documents")
      .field("subjectId", s.subject.id)
      .field("title", "Acids notes")
      .field("type", "NOTES")
      .attach("file", PDF, { filename: "acids.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(201);
    docId = res.body.id;
    const doc = await eventually(async () => {
      const list = (await as(s.teacher).get(`/api/documents?subjectId=${s.subject.id}`)).body as { id: string; status: string; _count: { chunks: number } }[];
      const d = list.find((x) => x.id === docId);
      return d && d.status !== "PROCESSING" && d;
    });
    expect(doc.status).toBe("READY");
    expect(doc._count.chunks).toBeGreaterThan(0);
  });

  it("serves the file back to someone allowed to see it", async () => {
    const res = await as(s.student).get(`/api/documents/${docId}/file`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/pdf/);
  });

  it("students cannot upload or delete", async () => {
    expect((await as(s.student).delete(`/api/documents/${docId}`)).status).toBe(403);
    const up = await as(s.student).post("/api/documents").field("subjectId", s.subject.id).field("title", "X").field("type", "NOTES").attach("file", PDF, "a.pdf");
    expect(up.status).toBe(403);
  });

  it("answers a question from the document (offline engine), with a trace", async () => {
    const res = await as(s.student).post("/api/ai/ask").send({ subjectId: s.subject.id, question: "What colour does litmus turn in an acid?" });
    expect(res.status).toBe(200);
    expect(typeof res.body.answer).toBe("string");
    expect(res.body.traceId).toBeTruthy();
    const trace = await prisma.aiTrace.findUniqueOrThrow({ where: { id: res.body.traceId } });
    expect(trace).toMatchObject({ feature: "ask", schoolId: s.school.id, userId: s.student.id });
  });

  it("rejects an empty or oversized question", async () => {
    expect((await as(s.student).post("/api/ai/ask").send({ subjectId: s.subject.id, question: "  " })).status).toBe(400);
    expect((await as(s.student).post("/api/ai/ask").send({ subjectId: s.subject.id, question: "x".repeat(501) })).status).toBe(400);
  });

  it("the user who asked can rate the answer; nobody else can", async () => {
    const ask = (await as(s.student).post("/api/ai/ask").send({ subjectId: s.subject.id, question: "What is a base?" })).body;
    expect((await as(s.student2).post("/api/ai/feedback").send({ traceId: ask.traceId, rating: 1 })).status).not.toBe(200);
    expect((await as(s.student).post("/api/ai/feedback").send({ traceId: ask.traceId, rating: -1, comment: "Too short" })).status).toBe(200);
    expect((await prisma.aiTrace.findUniqueOrThrow({ where: { id: ask.traceId } })).rating).toBe(-1);
  });

  it("the admin sees traces and usage", async () => {
    expect(((await as(s.admin).get("/api/ai/traces")).body as unknown[]).length).toBeGreaterThan(0);
    expect((await as(s.admin).get("/api/ai/usage")).status).toBe(200);
  });

  it("a teacher drafts questions from the document; they land as DRAFT", async () => {
    const res = await as(s.teacher)
      .post("/api/ai/generate-questions")
      .send({ subjectId: s.subject.id, documentId: docId, chapter: "Acids and bases", count: 3 });
    expect(res.status).toBe(201);
    const drafts = await prisma.question.findMany({ where: { subjectId: s.subject.id, status: "DRAFT" } });
    expect(drafts.length).toBeGreaterThan(0);
    for (const q of drafts) expect(q.correctIndex).toBeLessThan(q.options.length);
  });

  it("the study coach answers a student", async () => {
    const res = await as(s.student).post("/api/coach").send({ message: "What should I practise next?" });
    expect(res.status).toBe(200);
    expect(res.body.traceId).toBeTruthy();
  });

  it("deleting the document removes its chunks", async () => {
    expect((await as(s.teacher).delete(`/api/documents/${docId}`)).status).toBe(200);
    expect(await prisma.chunk.count({ where: { documentId: docId } })).toBe(0);
  });
});
