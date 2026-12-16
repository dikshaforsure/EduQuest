import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { app, as, makeSchool, PASSWORD, prisma, resetDb, type School } from "./helpers.js";

let a: School;
beforeAll(async () => {
  await resetDb();
  a = await makeSchool("a");
});

const cookieOf = (res: request.Response) => ([] as string[]).concat(res.headers["set-cookie"] ?? []).join(";");

describe("POST /api/auth/login", () => {
  it("signs in with the right password and sets an httpOnly session cookie", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "Teacher@A.test", password: PASSWORD });
    expect(res.status).toBe(200);
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/eq_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie.split(";")[0]);
    expect(me.body).toMatchObject({ email: "teacher@a.test", role: "TEACHER", schoolName: "School a" });
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await request(app).post("/api/auth/login").send({ email: "teacher@a.test", password: "not-the-password" });
    const unknown = await request(app).post("/api/auth/login").send({ email: "nobody@a.test", password: "not-the-password" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("rejects a malformed body with 400", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
  });
});

describe("sessions", () => {
  it("refuses requests with no cookie", async () => {
    expect((await as(null).get("/api/subjects")).status).toBe(401);
  });

  it("refuses a token signed with another secret", async () => {
    const forged = jwt.sign({ sub: a.admin.id }, "some-other-secret-that-is-long-enough!!");
    const res = await request(app).get("/api/auth/me").set("Cookie", `eq_session=${forged}`);
    expect(res.status).toBe(401);
  });

  it("refuses an unsigned (alg none) token", async () => {
    const none = jwt.sign({ sub: a.admin.id }, "", { algorithm: "none" });
    const res = await request(app).get("/api/auth/me").set("Cookie", `eq_session=${none}`);
    expect(res.status).toBe(401);
  });

  it("refuses an expired token", async () => {
    const old = jwt.sign({ sub: a.admin.id, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!);
    const res = await request(app).get("/api/auth/me").set("Cookie", `eq_session=${old}`);
    expect(res.status).toBe(401);
  });

  it("refuses a valid token for a deleted user", async () => {
    const gone = await prisma.user.create({
      data: { schoolId: a.school.id, role: "TEACHER", name: "Gone", email: "gone@a.test", passwordHash: "x" },
    });
    await prisma.user.delete({ where: { id: gone.id } });
    expect((await as(gone).get("/api/auth/me")).status).toBe(401);
  });

  it("logout clears the cookie", async () => {
    // Its own user: logout revokes every session, which would sign the shared teacher out of later tests.
    const leaving = await prisma.user.create({ data: { schoolId: a.school.id, role: "TEACHER", name: "Leaving", email: "leaving@a.test", passwordHash: "x" } });
    const res = await as(leaving).post("/api/auth/logout");
    expect(res.status).toBe(200);
    expect(cookieOf(res)).toMatch(/eq_session=;/);
  });
});

describe("PATCH /api/auth/me", () => {
  it("changes the user's language", async () => {
    expect((await as(a.parent).patch("/api/auth/me").send({ locale: "ta" })).status).toBe(200);
    expect((await as(a.parent).get("/api/auth/me")).body.locale).toBe("ta");
  });

  it("ignores fields a user must not change, such as role or school", async () => {
    await as(a.student).patch("/api/auth/me").send({ role: "ADMIN", schoolId: "x", locale: "en" });
    const me = (await as(a.student).get("/api/auth/me")).body;
    expect(me.role).toBe("STUDENT");
    expect(me.schoolId).toBe(a.school.id);
  });
});

describe("POST /api/auth/register-school", () => {
  it("creates a school with its first admin and signs them in", async () => {
    const res = await request(app)
      .post("/api/auth/register-school")
      .send({ schoolName: "New School", name: "New Admin", email: "new@school.test", password: "long-enough-pw" });
    expect(res.status).toBe(201);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookieOf(res).split(";")[0]);
    expect(me.body).toMatchObject({ role: "ADMIN", schoolName: "New School" });
  });

  it("refuses an email that is already taken", async () => {
    const res = await request(app)
      .post("/api/auth/register-school")
      .send({ schoolName: "Copy School", name: "Someone", email: "admin@a.test", password: "long-enough-pw" });
    expect(res.status).toBe(409);
  });

  it("refuses a short password", async () => {
    const res = await request(app)
      .post("/api/auth/register-school")
      .send({ schoolName: "Short", name: "Someone", email: "short@school.test", password: "short" });
    expect(res.status).toBe(400);
  });
});

describe("unknown endpoints", () => {
  it("answer 404 in JSON, with a request id", async () => {
    const res = await as(a.admin).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("replaces a request id that does not look like one", async () => {
    const res = await request(app).get("/api/health").set("x-request-id", "<script>");
    expect(res.headers["x-request-id"]).not.toBe("<script>");
  });
});
