import { beforeAll, describe, expect, it } from "vitest";
import { as, makeAssignedQuiz, makeQuestion, makeSchool, prisma, resetDb, type School } from "./helpers.js";

/**
 * Two schools, A and B. Every test here is one user of school B (or the wrong role in school A)
 * reaching for something of school A. Each must be refused AND leave A's data untouched.
 * "Refused" is 403 or 404: 404 is preferred, since it does not even confirm the id exists.
 */
let a: School;
let b: School;
let quizA: Awaited<ReturnType<typeof makeAssignedQuiz>>;
let docA: { id: string };
let gameA: { id: string };
let traceA: { id: string };

const refused = (status: number) => expect([401, 403, 404]).toContain(status);

beforeAll(async () => {
  await resetDb();
  a = await makeSchool("a");
  b = await makeSchool("b");
  quizA = await makeAssignedQuiz(a);
  docA = await prisma.document.create({
    data: { schoolId: a.school.id, subjectId: a.subject.id, title: "A notes", type: "NOTES", fileKey: "documents/a/x.pdf", uploadedById: a.teacher.id, status: "READY" },
  });
  gameA = await prisma.game.create({
    data: { schoolId: a.school.id, title: "A game", board: "CBSE", grade: 7, subject: "Science", chapter: "Acids", embedUrl: "https://wordwall.net/embed/abc", createdById: a.teacher.id },
  });
  traceA = await prisma.aiTrace.create({
    data: { schoolId: a.school.id, userId: a.teacher.id, feature: "ask", input: "secret question from school A", mode: "offline", latencyMs: 5 },
  });
});

describe("school B cannot read school A", () => {
  const reads: [string, () => string][] = [
    ["questions of A's subject", () => `/api/questions?subjectId=${a.subject.id}`],
    ["documents of A's subject", () => `/api/documents?subjectId=${a.subject.id}`],
    ["A's document file", () => `/api/documents/${docA.id}/file`],
    ["A's quiz", () => `/api/quizzes/${quizA.quiz.id}`],
    ["completions of A's assignment", () => `/api/assignments/${quizA.assignment.id}/completions`],
    ["A's AI trace", () => `/api/ai/traces/${traceA.id}`],
    ["A's child summary (as B's parent)", () => `/api/parent/children/${a.student.id}/summary`],
    ["class mastery of A's subject", () => `/api/mastery/class?subjectId=${a.subject.id}`],
    ["attention list of A's subject", () => `/api/mastery/attention?subjectId=${a.subject.id}`],
    ["question analytics of A's subject", () => `/api/analytics/questions?subjectId=${a.subject.id}`],
  ];
  for (const who of ["admin", "teacher", "student", "parent"] as const) {
    for (const [what, url] of reads) {
      it(`${who} of B: ${what}`, async () => refused((await as(b[who]).get(url())).status));
    }
  }

  it("lists show only B's own rows", async () => {
    const subjects = (await as(b.admin).get("/api/subjects")).body as { id: string }[];
    expect(subjects.map((s) => s.id)).not.toContain(a.subject.id);
    const users = (await as(b.admin).get("/api/users")).body as { id: string }[];
    expect(users.map((u) => u.id)).not.toContain(a.teacher.id);
    const games = (await as(b.teacher).get("/api/games")).body as { id: string }[];
    expect(games.map((g) => g.id)).not.toContain(gameA.id);
    const traces = (await as(b.admin).get("/api/ai/traces")).body;
    expect(JSON.stringify(traces)).not.toContain("secret question from school A");
    const assignments = (await as(b.student).get("/api/assignments")).body as { id: string }[];
    expect(assignments.map((x) => x.id)).not.toContain(quizA.assignment.id);
  });
});

describe("school B cannot change school A", () => {
  it("cannot delete A's users, classes, subjects, documents, games, questions or assignments", async () => {
    const q = await makeQuestion(a, 99);
    const attempts = [
      as(b.admin).delete(`/api/users/${a.teacher.id}`),
      as(b.admin).delete(`/api/classes/${a.otherClass.id}`),
      as(b.admin).delete(`/api/subjects/${a.otherSubject.id}`),
      as(b.admin).delete(`/api/documents/${docA.id}`),
      as(b.admin).delete(`/api/games/${gameA.id}`),
      as(b.teacher).delete(`/api/questions/${q.id}`),
      as(b.teacher).delete(`/api/assignments/${quizA.assignment.id}`),
    ];
    for (const res of await Promise.all(attempts)) refused(res.status);
    expect(await prisma.user.count({ where: { id: a.teacher.id } })).toBe(1);
    expect(await prisma.class.count({ where: { id: a.otherClass.id } })).toBe(1);
    expect(await prisma.subject.count({ where: { id: a.otherSubject.id } })).toBe(1);
    expect(await prisma.document.count({ where: { id: docA.id } })).toBe(1);
    expect(await prisma.game.count({ where: { id: gameA.id } })).toBe(1);
    expect(await prisma.question.count({ where: { id: q.id } })).toBe(1);
    expect(await prisma.assignment.count({ where: { id: quizA.assignment.id } })).toBe(1);
  });

  it("cannot edit A's question", async () => {
    const q = await makeQuestion(a, 98);
    refused((await as(b.teacher).patch(`/api/questions/${q.id}`).send({ status: "REJECTED" })).status);
    expect((await prisma.question.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("APPROVED");
  });

  it("cannot write into A's subject", async () => {
    refused(
      (
        await as(b.teacher)
          .post("/api/questions")
          .send({ subjectId: a.subject.id, chapter: "X", prompt: "Injected question?", options: ["a", "b"], correctIndex: 0 })
      ).status,
    );
    refused((await as(b.teacher).post("/api/quizzes").send({ subjectId: a.subject.id, title: "Stolen", questionIds: [quizA.questions[0].id] })).status);
    refused((await as(b.teacher).post("/api/assignments").send({ classId: a.cls.id, type: "QUIZ", quizId: quizA.quiz.id })).status);
    refused((await as(b.teacher).post("/api/ai/ask").send({ subjectId: a.subject.id, question: "What is an acid?" })).status);
    expect(await prisma.question.count({ where: { prompt: "Injected question?" } })).toBe(0);
  });

  it("B's admin cannot link a parent to A's student, or assign A's teacher", async () => {
    refused(
      (
        await as(b.admin)
          .post("/api/users")
          .send({ role: "PARENT", name: "Sneaky", email: "sneaky@b.test", password: "long-enough-pw", childIds: [a.student.id] })
      ).status,
    );
    refused((await as(b.admin).post("/api/teacher-assignments").send({ teacherId: a.teacher.id, subjectId: b.subject.id })).status);
    refused((await as(b.admin).post("/api/teacher-assignments").send({ teacherId: b.teacher.id, subjectId: a.subject.id })).status);
    expect(await prisma.user.count({ where: { email: "sneaky@b.test" } })).toBe(0);
  });

  it("B's student cannot submit an attempt on A's quiz", async () => {
    const answers = quizA.questions.map((q) => ({ questionId: q.id, selectedIndex: 0 }));
    refused((await as(b.student).post(`/api/quizzes/${quizA.quiz.id}/attempts`).send({ answers })).status);
    expect(await prisma.quizAttempt.count({ where: { quizId: quizA.quiz.id } })).toBe(0);
  });
});

describe("inside one school, roles are enforced", () => {
  it("students and parents cannot use teacher or admin endpoints", async () => {
    for (const who of [a.student, a.parent]) {
      refused((await as(who).get("/api/users")).status);
      refused((await as(who).post("/api/classes").send({ name: "9-Z", grade: 9, board: "CBSE" })).status);
      refused((await as(who).get(`/api/questions?subjectId=${a.subject.id}`)).status);
      refused((await as(who).post("/api/quizzes").send({ subjectId: a.subject.id, title: "Mine", questionIds: [quizA.questions[0].id] })).status);
      refused((await as(who).get("/api/mastery/class")).status);
      refused((await as(who).get("/api/ai/traces")).status);
      refused((await as(who).post("/api/jobs/due-reminders")).status);
    }
  });

  it("teachers cannot use admin endpoints", async () => {
    refused((await as(a.teacher).get("/api/users")).status);
    refused((await as(a.teacher).post("/api/users").send({ role: "TEACHER", name: "New", email: "n@a.test", password: "long-enough-pw" })).status);
    refused((await as(a.teacher).delete(`/api/users/${a.student.id}`)).status);
    refused((await as(a.teacher).get("/api/stats")).status);
  });

  it("a teacher cannot touch a subject they do not teach", async () => {
    refused((await as(a.teacher).get(`/api/questions?subjectId=${a.otherSubject.id}`)).status);
    refused((await as(a.teacher).post("/api/assignments").send({ classId: a.otherClass.id, type: "GAME", gameId: gameA.id })).status);
  });

  it("a student cannot open another class's subject or quiz", async () => {
    refused((await as(a.otherStudent).get(`/api/quizzes/${quizA.quiz.id}`)).status);
    refused((await as(a.student).post("/api/ai/ask").send({ subjectId: a.otherSubject.id, question: "What is a number?" })).status);
  });

  it("a parent sees only their own child", async () => {
    expect((await as(a.parent).get(`/api/parent/children/${a.student.id}/summary`)).status).toBe(200);
    refused((await as(a.parent).get(`/api/parent/children/${a.student2.id}/summary`)).status);
  });

  it("a student cannot read another student's attempt", async () => {
    const answers = quizA.questions.map((q) => ({ questionId: q.id, selectedIndex: 0 }));
    const attempt = (await as(a.student).post(`/api/quizzes/${quizA.quiz.id}/attempts`).send({ answers, assignmentId: quizA.assignment.id })).body;
    expect(attempt.id ?? attempt.attemptId).toBeTruthy();
    const id = attempt.id ?? attempt.attemptId;
    expect((await as(a.student).get(`/api/quizzes/attempts/${id}`)).status).toBe(200);
    refused((await as(a.student2).get(`/api/quizzes/attempts/${id}`)).status);
    refused((await as(b.student).get(`/api/quizzes/attempts/${id}`)).status);
  });
});
