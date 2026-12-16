import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES } from "@eduquest/shared";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { cleanText, notFound, parse } from "../http.js";

/**
 * Pilot feedback (Phase 3.5). Anyone signed in can send a note from any page: something broke,
 * something is missing, something works well. The school's admin reads and triages them; the pilot
 * team collects them across schools with `npm run feedback:export -w apps/api`.
 */
export const feedbackRouter = Router();

const sendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "That is a lot of feedback in one hour. Thank you! Please try again later." } },
});

feedbackRouter.post("/", sendLimiter, async (req, res) => {
  const body = parse(
    z.object({
      kind: z.enum(FEEDBACK_KINDS),
      // Only the path: a query string could carry ids or search text the admin does not need.
      page: z.string().max(200).transform((p) => p.split(/[?#]/)[0]),
      message: z.string().max(2000).transform(cleanText).pipe(z.string().min(5, "Please write a little more")),
    }),
    req.body,
  );
  const u = me(req);
  const row = await prisma.feedback.create({ data: { ...body, schoolId: u.schoolId, userId: u.id, role: u.role }, select: { id: true } });
  res.status(201).json(row);
});

/** The school's feedback, newest first, with who sent it. */
feedbackRouter.get("/", requireRole("ADMIN"), async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(FEEDBACK_STATUSES).optional() }), req.query);
  const rows = await prisma.feedback.findMany({
    where: { schoolId: me(req).schoolId, ...(status && { status }) },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, kind: true, page: true, message: true, status: true, role: true, createdAt: true, user: { select: { name: true } } },
  });
  res.json(rows.map(({ user, ...r }) => ({ ...r, userName: user.name })));
});

feedbackRouter.patch("/:id", requireRole("ADMIN"), async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(FEEDBACK_STATUSES) }), req.body);
  const { count } = await prisma.feedback.updateMany({ where: { id: req.params.id, schoolId: me(req).schoolId }, data: { status } });
  if (!count) throw notFound("Feedback");
  res.json({ ok: true });
});
