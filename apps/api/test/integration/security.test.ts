import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { asSystem, prisma as scoped, rlsBypassedByRole, transaction, withSchool } from "../../src/db.js";
import { app, as, makeQuestion, makeAssignedQuiz, makeSchool, owner, PASSWORD, prisma, resetDb, type School } from "./helpers.js";

/**
 * Phase 3.3. The route-level tenancy tests (tenancy.test.ts) prove each endpoint filters by
 * school. These prove the database refuses on its own, through row-level security, even when the
 * code forgets the filter, and that the session and request hardening works.
 */
let a: School;
let b: School;
// How many questions each school really has, counted as the system.
let nA = 0;
let nB = 0;
beforeAll(async () => {
  await resetDb();
  a = await makeSchool("rls-a");
  b = await makeSchool("rls-b");
  await makeQuestion(a, 1);
  await makeQuestion(b, 1);
  await makeQuestion(b, 2);
  await makeAssignedQuiz(a);
  await makeAssignedQuiz(b);
  nA = await prisma.question.count({ where: { schoolId: a.school.id } });
  nB = await prisma.question.count({ where: { schoolId: b.school.id } });
  expect(nA).not.toBe(nB);
});

describe("row-level security", () => {
  it("the app's database role cannot skip RLS", async () => {
    expect(await rlsBypassedByRole()).toBe(false);
  });

  it("every school-owned table has RLS enabled", async () => {
    // Any table with a schoolId column, plus those that belong to a school through a parent row.
    const rows = await owner.$queryRaw<{ table: string; rls: boolean }[]>`
      SELECT c.relname AS table, c.relrowsecurity AS rls
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
        AND (c.relname IN ('School','TeacherAssignment','QuizQuestion','AssignmentCompletion','QuizAttempt','AnswerEvent','Mastery','Notification','ParentLink')
             OR EXISTS (SELECT 1 FROM information_schema.columns col WHERE col.table_name = c.relname AND col.column_name = 'schoolId'))`;
    expect(rows.length).toBe(22); // 21 in Phase 3.3, plus Feedback (Phase 3.5)
    expect(rows.filter((r) => !r.rls).map((r) => r.table)).toEqual([]);
  });

  it("fails closed: with no school set, the app sees nothing and can write nothing", async () => {
    expect(await scoped.user.count()).toBe(0);
    expect(await scoped.question.count()).toBe(0);
    expect(await scoped.quizAttempt.count()).toBe(0);
    await expect(scoped.class.create({ data: { schoolId: a.school.id, name: "Ghost", grade: 7, board: "CBSE" } })).rejects.toThrow();
  });

  it("scoped to school A, a query with no schoolId filter still returns only A's rows", async () => {
    const qs = await withSchool(a.school.id, () => scoped.question.findMany({ select: { schoolId: true } }));
    expect(qs.length).toBe(nA);
    expect(new Set(qs.map((q) => q.schoolId))).toEqual(new Set([a.school.id]));
    const users = await withSchool(a.school.id, () => scoped.user.findMany({ select: { schoolId: true } }));
    expect(users.every((u) => u.schoolId === a.school.id)).toBe(true);
  });

  it("school A cannot read, change or delete B's rows, even by id", async () => {
    const bq = await prisma.question.findFirstOrThrow({ where: { schoolId: b.school.id } });
    await withSchool(a.school.id, async () => {
      expect(await scoped.question.findUnique({ where: { id: bq.id } })).toBeNull();
      expect((await scoped.question.updateMany({ where: { id: bq.id }, data: { prompt: "hacked" } })).count).toBe(0);
      expect((await scoped.question.deleteMany({ where: { id: bq.id } })).count).toBe(0);
    });
    expect((await prisma.question.findUniqueOrThrow({ where: { id: bq.id } })).prompt).toBe(bq.prompt);
  });

  it("school A cannot write a row into B", async () => {
    await expect(
      withSchool(a.school.id, () => scoped.class.create({ data: { schoolId: b.school.id, name: "Planted", grade: 7, board: "CBSE" } })),
    ).rejects.toThrow(/row-level security/i);
    // Nor move one of its own rows into B.
    const aq = await prisma.question.findFirstOrThrow({ where: { schoolId: a.school.id } });
    await expect(withSchool(a.school.id, () => scoped.question.update({ where: { id: aq.id }, data: { schoolId: b.school.id } }))).rejects.toThrow();
  });

  it("child tables follow their parent: A sees only its own students' attempts and marks", async () => {
    await prisma.mastery.create({ data: { studentId: b.student.id, subjectId: b.subject.id, chapter: "Secret", pKnown: 0.5, attempts: 1 } });
    const marks = await withSchool(a.school.id, () => scoped.mastery.findMany());
    expect(marks.some((m) => m.chapter === "Secret")).toBe(false);
    const links = await withSchool(a.school.id, () => scoped.quizQuestion.findMany({ select: { quiz: { select: { schoolId: true } } } }));
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((l) => l.quiz.schoolId === a.school.id)).toBe(true);
  });

  it("shared games (no school) are readable by every school but writable by none", async () => {
    const shared = await prisma.game.create({
      data: { title: "Shared RLS game", board: "CBSE", grade: 7, subject: "Science", chapter: "X", embedUrl: "https://wordwall.net/embed/shared000000000000000000000000001" },
    });
    for (const s of [a, b]) {
      const seen = await withSchool(s.school.id, () => scoped.game.findMany({ where: { id: shared.id } }));
      expect(seen).toHaveLength(1);
    }
    const changed = await withSchool(a.school.id, () => scoped.game.updateMany({ where: { id: shared.id }, data: { title: "Hijacked" } }));
    expect(changed.count).toBe(0);
    const removed = await withSchool(a.school.id, () => scoped.game.deleteMany({ where: { id: shared.id } }));
    expect(removed.count).toBe(0);
    await expect(
      withSchool(a.school.id, () =>
        scoped.game.create({ data: { title: "Planted shared", board: "CBSE", grade: 7, subject: "Science", chapter: "X", embedUrl: "https://wordwall.net/embed/planted00000000000000000000000001" } }),
      ),
    ).rejects.toThrow();
    expect((await prisma.game.findUniqueOrThrow({ where: { id: shared.id } })).title).toBe("Shared RLS game");
    const listed = await as(a.teacher).get("/api/games");
    expect(listed.status).toBe(200);
    expect(listed.body.some((g: { id: string }) => g.id === shared.id)).toBe(true);
  });

  it("raw SQL is covered too", async () => {
    const rows = await withSchool(a.school.id, () => scoped.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "Question"`);
    expect(Number(rows[0].n)).toBe(nA);
  });

  it("interactive transactions keep the school", async () => {
    const n = await withSchool(a.school.id, () => transaction((tx) => tx.question.count()));
    expect(n).toBe(nA);
  });

  it("system context sees every school (sign-in, jobs, scripts)", async () => {
    expect(await asSystem(() => scoped.question.count())).toBe(nA + nB);
  });

  it("the setting never leaks between pooled connections or concurrent requests", async () => {
    const runs = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        i % 3 === 2 ? scoped.question.count() : withSchool((i % 3 === 0 ? a : b).school.id, () => scoped.question.count()),
      ),
    );
    runs.forEach((n, i) => expect(n).toBe(i % 3 === 0 ? nA : i % 3 === 1 ? nB : 0));
  });
});

describe("sessions", () => {
  const secret = () => process.env.JWT_SECRET!;

  it("refuses a token signed with another algorithm, or none", async () => {
    const hs512 = jwt.sign({ sub: a.teacher.id, v: 0 }, secret(), { algorithm: "HS512" });
    const none = jwt.sign({ sub: a.teacher.id, v: 0 }, "", { algorithm: "none" });
    for (const t of [hs512, none]) {
      expect((await request(app).get("/api/auth/me").set("Cookie", `eq_session=${t}`)).status).toBe(401);
    }
  });

  it("refuses an old-style token without a version", async () => {
    const old = jwt.sign({ sub: a.teacher.id }, secret(), { algorithm: "HS256" });
    expect((await request(app).get("/api/auth/me").set("Cookie", `eq_session=${old}`)).status).toBe(401);
  });

  it("logout ends every session of that user, including a copied cookie", async () => {
    const login = () => request(app).post("/api/auth/login").send({ email: "student2@rls-a.test", password: PASSWORD });
    const [phone, laptop] = [await login(), await login()];
    const cookie = (r: request.Response) => ([] as string[]).concat(r.headers["set-cookie"]).join(";");
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie(laptop))).status).toBe(200);
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookie(phone))).status).toBe(200);
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie(phone))).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie(laptop))).status).toBe(401);
    // Signing in again works.
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie(await login()))).status).toBe(200);
  });

  it("an unknown email and a wrong password get the same answer", async () => {
    const unknown = await request(app).post("/api/auth/login").send({ email: "nobody@rls-a.test", password: "whatever-123" });
    const wrong = await request(app).post("/api/auth/login").send({ email: "teacher@rls-a.test", password: "whatever-123" });
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it("locks one account after 10 wrong passwords, whatever the IP", async () => {
    const email = "other@rls-b.test";
    for (let i = 0; i < 10; i++) {
      const r = await request(app).post("/api/auth/login").set("X-Forwarded-For", `10.0.0.${i}`).send({ email, password: `wrong-${i}` });
      expect(r.status).toBe(401);
    }
    const blocked = await request(app).post("/api/auth/login").set("X-Forwarded-For", "10.0.1.1").send({ email, password: PASSWORD });
    expect(blocked.status).toBe(429);
    // Other accounts are not affected.
    expect((await request(app).post("/api/auth/login").send({ email: "teacher@rls-b.test", password: PASSWORD })).status).toBe(200);
  });

  it("an admin cannot create a user whose email exists in another school", async () => {
    const res = await as(a.admin).post("/api/users").send({ role: "TEACHER", name: "Copy", email: "teacher@rls-b.test", password: "long-enough-1" });
    expect(res.status).toBe(409);
  });
});

describe("cross-site requests", () => {
  it("refuses a change sent from another origin", async () => {
    const res = await as(a.teacher).post("/api/games").set("Origin", "https://evil.example").send({ title: "x", url: "https://wordwall.net/resource/12345678" });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/cross-site/i);
  });

  it("refuses a cross-site browser request that has no Origin header", async () => {
    const res = await as(a.teacher).post("/api/auth/logout").set("Sec-Fetch-Site", "cross-site");
    expect(res.status).toBe(403);
  });

  it("allows the web app's own origin and plain reads from anywhere", async () => {
    const ok = await as(a.admin).post("/api/classes").set("Origin", process.env.WEB_ORIGIN ?? "http://localhost:5173").send({ name: "7-C", grade: 7, board: "CBSE" });
    expect(ok.status).toBe(201);
    expect((await as(a.teacher).get("/api/subjects").set("Origin", "https://evil.example")).status).toBe(200);
  });
});

describe("upload scanning", () => {
  it("refuses a PDF with JavaScript and stores nothing", async () => {
    const evil = Buffer.from("%PDF-1.4\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n%%EOF\n", "latin1");
    const before = await prisma.document.count();
    const res = await as(a.teacher).post("/api/documents").field("subjectId", a.subject.id).field("title", "Tips").field("type", "NOTES").attach("file", evil, "tips.pdf");
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("UPLOAD_REFUSED");
    expect(res.body.error.message).toMatch(/JavaScript/);
    expect(await prisma.document.count()).toBe(before);
  });
});
