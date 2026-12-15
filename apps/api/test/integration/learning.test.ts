import { beforeAll, describe, expect, it } from "vitest";
import { as, makeSchool, prisma, resetDb, type School } from "./helpers.js";

/**
 * The core teaching loop over HTTP, as each role does it in the app:
 * teacher writes questions → builds a quiz → assigns it → student sees and answers it →
 * mastery and completion update → teacher and parent see the result.
 */
let s: School;
const ids: { questions: string[]; quiz?: string; assignment?: string; attempt?: string } = { questions: [] };

/** Waits for work that runs after the response (inline jobs, alignment). */
async function eventually<T>(fn: () => Promise<T | null | undefined | false>, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((r) => setTimeout(r, 100));
  }
}

beforeAll(async () => {
  await resetDb();
  s = await makeSchool("l");
});

describe("question bank", () => {
  it("a teacher adds questions to their subject", async () => {
    for (const [i, prompt] of ["Which of these turns blue litmus red?", "What is the pH of pure water?"].entries()) {
      const res = await as(s.teacher)
        .post("/api/questions")
        .send({ subjectId: s.subject.id, chapter: "Acids and bases", prompt, options: ["Lemon juice", "Soap", "7", "14"], correctIndex: i === 0 ? 0 : 2, explanation: "Because." });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: "APPROVED", origin: "MANUAL", schoolId: s.school.id });
      ids.questions.push(res.body.id);
    }
    const list = (await as(s.teacher).get(`/api/questions?subjectId=${s.subject.id}`)).body;
    expect(list).toHaveLength(2);
  });

  it("validates questions: answer must point at an option, options must differ", async () => {
    const base = { subjectId: s.subject.id, chapter: "Acids", prompt: "A valid prompt here?" };
    expect((await as(s.teacher).post("/api/questions").send({ ...base, options: ["a", "b"], correctIndex: 2 })).status).toBe(400);
    expect((await as(s.teacher).post("/api/questions").send({ ...base, options: ["Same", "same"], correctIndex: 0 })).status).toBe(400);
    expect((await as(s.teacher).post("/api/questions").send({ ...base, options: ["only one"], correctIndex: 0 })).status).toBe(400);
  });

  it("a teacher can reject a question and approve it again", async () => {
    const id = ids.questions[1];
    expect((await as(s.teacher).patch(`/api/questions/${id}`).send({ status: "REJECTED" })).body.status).toBe("REJECTED");
    expect((await as(s.teacher).patch(`/api/questions/${id}`).send({ status: "APPROVED" })).body.status).toBe("APPROVED");
    expect((await as(s.teacher).patch(`/api/questions/${id}`).send({})).status).toBe(400);
  });
});

describe("quiz and assignment", () => {
  it("only approved questions from the subject can go into a quiz", async () => {
    const draft = await prisma.question.create({
      data: { schoolId: s.school.id, subjectId: s.subject.id, chapter: "Acids", prompt: "Draft question?", options: ["a", "b"], correctIndex: 0, status: "DRAFT", origin: "AI", createdById: s.teacher.id },
    });
    const res = await as(s.teacher).post("/api/quizzes").send({ subjectId: s.subject.id, title: "Bad quiz", questionIds: [draft.id] });
    expect(res.status).toBe(400);
  });

  it("a teacher builds a quiz and assigns it to the class with a due date", async () => {
    const quiz = await as(s.teacher).post("/api/quizzes").send({ subjectId: s.subject.id, title: "Acids check", questionIds: ids.questions });
    expect(quiz.status).toBe(201);
    ids.quiz = quiz.body.id;
    const dueAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const a = await as(s.teacher).post("/api/assignments").send({ classId: s.cls.id, type: "QUIZ", quizId: ids.quiz, dueAt });
    expect(a.status).toBe(201);
    ids.assignment = a.body.id;
  });

  it("assigning notifies every student in the class (job runs inline without Redis)", async () => {
    const n = await eventually(async () => {
      const body = (await as(s.student).get("/api/notifications")).body;
      return body.unread > 0 && body;
    });
    expect(n.items[0]).toMatchObject({ kind: "ASSIGNMENT_NEW" });
    expect((await as(s.student).post("/api/notifications/read").send({})).status).toBe(200);
    expect((await as(s.student).get("/api/notifications")).body.unread).toBe(0);
    // Students of another class were not told.
    expect((await as(s.otherStudent).get("/api/notifications")).body.unread).toBe(0);
  });

  it("the student sees it, without the answer key", async () => {
    const list = (await as(s.student).get("/api/assignments")).body as { id: string }[];
    expect(list.map((x) => x.id)).toContain(ids.assignment);
    const quiz = (await as(s.student).get(`/api/quizzes/${ids.quiz}`)).body;
    expect(quiz.questions).toHaveLength(2);
    for (const q of quiz.questions) {
      expect(q).not.toHaveProperty("correctIndex");
      expect(q).not.toHaveProperty("explanation");
    }
  });
});

describe("attempt, grading and mastery", () => {
  it("rejects incomplete or invalid answer sets", async () => {
    const url = `/api/quizzes/${ids.quiz}/attempts`;
    expect((await as(s.student).post(url).send({ answers: [{ questionId: ids.questions[0], selectedIndex: 0 }] })).status).toBe(400);
    const dup = ids.questions.map(() => ({ questionId: ids.questions[0], selectedIndex: 0 }));
    expect((await as(s.student).post(url).send({ answers: dup })).status).toBe(400);
    const outOfRange = ids.questions.map((q) => ({ questionId: q, selectedIndex: 5 }));
    expect((await as(s.student).post(url).send({ answers: outOfRange })).status).toBe(400);
    expect(await prisma.quizAttempt.count()).toBe(0);
  });

  it("grades on the server and updates mastery on the first attempt", async () => {
    const answers = [
      { questionId: ids.questions[0], selectedIndex: 0 }, // right
      { questionId: ids.questions[1], selectedIndex: 0 }, // wrong (right is 2)
    ];
    const res = await as(s.student).post(`/api/quizzes/${ids.quiz}/attempts`).send({ answers, assignmentId: ids.assignment });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ score: 1, total: 2, countedForMastery: true });
    ids.attempt = res.body.attemptId;
    const m = await prisma.mastery.findFirstOrThrow({ where: { studentId: s.student.id, chapter: "Acids and bases" } });
    expect(m.attempts).toBe(2);
    expect(m.pKnown).toBeGreaterThan(0);
    expect(m.pKnown).toBeLessThan(1);
  });

  it("a retake is graded but does not count towards mastery", async () => {
    const before = await prisma.mastery.findFirstOrThrow({ where: { studentId: s.student.id } });
    const answers = ids.questions.map((q, i) => ({ questionId: q, selectedIndex: i === 0 ? 0 : 2 }));
    const res = await as(s.student).post(`/api/quizzes/${ids.quiz}/attempts`).send({ answers, assignmentId: ids.assignment });
    expect(res.body).toMatchObject({ score: 2, countedForMastery: false });
    const after = await prisma.mastery.findFirstOrThrow({ where: { studentId: s.student.id } });
    expect(after.pKnown).toBe(before.pKnown);
  });

  it("after submitting, the student sees answers and explanations", async () => {
    const res = await as(s.student).get(`/api/quizzes/attempts/${ids.attempt}`);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain("Because.");
  });

  it("the student's mastery page shows the chapter", async () => {
    const res = await as(s.student).get("/api/mastery/me");
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain("Acids and bases");
  });
});

describe("what the teacher, admin and parent see", () => {
  it("the teacher sees who completed the assignment", async () => {
    const rows = (await as(s.teacher).get(`/api/assignments/${ids.assignment}/completions`)).body as { id: string; completedAt: string | null; score: string | null }[];
    const me = rows.find((r) => r.id === s.student.id)!;
    expect(me.completedAt).toBeTruthy();
    expect(me.score).toBe("2/2"); // the latest attempt
    expect(rows.find((r) => r.id === s.student2.id)!.completedAt).toBeNull();
  });

  it("class mastery and the attention list load", async () => {
    expect((await as(s.teacher).get(`/api/mastery/class?subjectId=${s.subject.id}`)).status).toBe(200);
    expect((await as(s.teacher).get(`/api/mastery/attention?subjectId=${s.subject.id}`)).status).toBe(200);
  });

  it("question analytics are computed from real answers", async () => {
    const res = await as(s.teacher).get(`/api/analytics/questions?subjectId=${s.subject.id}`);
    expect(res.status).toBe(200);
  });

  it("the admin's stats count the school's rows", async () => {
    const res = await as(s.admin).get("/api/stats");
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toMatch(/\d/);
  });

  it("the parent sees their child's week, with no risk label", async () => {
    const kids = (await as(s.parent).get("/api/parent/children")).body;
    expect(kids).toEqual([{ id: s.student.id, name: s.student.name, className: "7-A" }]);
    const sum = await as(s.parent).get(`/api/parent/children/${s.student.id}/summary`);
    expect(sum.status).toBe(200);
    expect(JSON.stringify(sum.body).toLowerCase()).not.toMatch(/risk|shap/);
  });

  it("an assignment with attempts can be deleted by the teacher who set it", async () => {
    expect((await as(s.teacher).delete(`/api/assignments/${ids.assignment}`)).status).toBe(200);
    expect(await prisma.assignment.count({ where: { id: ids.assignment } })).toBe(0);
  });

  it("a question students have answered cannot be edited, only rejected", async () => {
    const res = await as(s.teacher).patch(`/api/questions/${ids.questions[0]}`).send({ prompt: "A changed prompt?" });
    expect(res.status).toBe(409);
    expect((await as(s.teacher).patch(`/api/questions/${ids.questions[0]}`).send({ status: "REJECTED" })).status).toBe(200);
  });
});
