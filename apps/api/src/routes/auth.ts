import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../db.js";
import { COOKIE, hashPassword, me, requireAuth, setSession, verifyPassword } from "../auth.js";
import { HttpError, parse } from "../http.js";

export const authRouter = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

const password = z.string().min(8, "must be at least 8 characters").max(128);

authRouter.post("/register-school", loginLimiter, async (req, res) => {
  const body = parse(
    z.object({
      schoolName: z.string().trim().min(2).max(120),
      name: z.string().trim().min(2).max(80),
      email: z.string().trim().toLowerCase().email(),
      password,
    }),
    req.body,
  );
  if (await prisma.user.findUnique({ where: { email: body.email } })) {
    throw new HttpError(409, "An account with this email already exists", "CONFLICT");
  }
  const school = await prisma.school.create({
    data: {
      name: body.schoolName,
      users: {
        create: { role: "ADMIN", name: body.name, email: body.email, passwordHash: await hashPassword(body.password) },
      },
    },
    include: { users: true },
  });
  setSession(res, school.users[0].id);
  res.status(201).json({ ok: true });
});

authRouter.post("/login", loginLimiter, async (req, res) => {
  const body = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) }), req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !(await verifyPassword(user.passwordHash, body.password))) {
    throw new HttpError(401, "Wrong email or password", "UNAUTHENTICATED");
  }
  setSession(res, user.id);
  res.json({ ok: true });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me(req).id }, include: { school: true } });
  res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    schoolId: user.schoolId,
    schoolName: user.school.name,
    classId: user.classId,
    locale: user.locale,
    emailNotifications: user.emailNotifications,
  });
});

/** Language (used for the UI and for emails) and, for parents, whether to get emails. */
authRouter.patch("/me", requireAuth, async (req, res) => {
  const body = parse(z.object({ locale: z.enum(["en", "ta"]).optional(), emailNotifications: z.boolean().optional() }), req.body);
  await prisma.user.update({ where: { id: me(req).id }, data: body });
  res.json({ ok: true });
});
