import { createHash } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { asSystem, prisma } from "../db.js";
import { COOKIE, dummyPasswordHash, hashPassword, me, readSession, requireAuth, sessionCookieOptions, setSession, verifyPassword } from "../auth.js";
import { HttpError, parse } from "../http.js";

export const authRouter = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
// Per account as well as per IP (Phase 3.3): many machines guessing one student's password are
// stopped too. Keyed on a hash, so the email itself is not kept in memory as a key.
const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => createHash("sha256").update(String(req.body?.email ?? "").trim().toLowerCase()).digest("hex"),
  message: { error: { code: "RATE_LIMITED", message: "Too many sign-in attempts for this account. Please wait 15 minutes." } },
});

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
  // Emails are unique across all schools, so these lookups run unscoped (no school yet anyway).
  if (await asSystem(() => prisma.user.findUnique({ where: { email: body.email } }))) {
    throw new HttpError(409, "An account with this email already exists", "CONFLICT");
  }
  const school = await asSystem(async () => prisma.school.create({
    data: {
      name: body.schoolName,
      users: {
        create: { role: "ADMIN", name: body.name, email: body.email, passwordHash: await hashPassword(body.password) },
      },
    },
    include: { users: true },
  }));
  setSession(res, school.users[0]);
  res.status(201).json({ ok: true });
});

authRouter.post("/login", loginLimiter, accountLimiter, async (req, res) => {
  const body = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) }), req.body);
  const user = await asSystem(() => prisma.user.findUnique({ where: { email: body.email } }));
  // Always run one password check, so an unknown email is not faster than a wrong password.
  const ok = await verifyPassword(user?.passwordHash ?? (await dummyPasswordHash()), body.password);
  if (!user || !ok) {
    // For spotting password guessing. The email is masked, so the logs hold no full address.
    req.log.warn({ email: body.email.replace(/^(.).*(@.*)$/, "$1***$2"), known: !!user }, "failed sign-in");
    throw new HttpError(401, "Wrong email or password", "UNAUTHENTICATED");
  }
  setSession(res, user);
  res.json({ ok: true });
});

/**
 * Signs out everywhere: bumping tokenVersion makes every cookie issued so far invalid, so a copied
 * or stolen cookie stops working too. On a shared school computer that is what we want.
 */
authRouter.post("/logout", async (req, res) => {
  const claims = readSession(req.cookies?.[COOKIE], true);
  if (claims) {
    await asSystem(() => prisma.user.updateMany({ where: { id: claims.sub, tokenVersion: claims.v }, data: { tokenVersion: { increment: 1 } } }));
  }
  res.clearCookie(COOKIE, sessionCookieOptions());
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
