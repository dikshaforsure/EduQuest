import { Router } from "express";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { notFound } from "../http.js";
import { weeklySummary } from "../services/summary.js";

/** Parent portal (Phase 2.5): a parent sees only the children an admin linked to them. */
export const parentRouter = Router();
parentRouter.use(requireRole("PARENT"));

parentRouter.get("/children", async (req, res) => {
  const links = await prisma.parentLink.findMany({
    where: { parentId: me(req).id },
    select: { student: { select: { id: true, name: true, class: { select: { name: true } } } } },
    orderBy: { student: { name: "asc" } },
  });
  res.json(links.map((l) => ({ id: l.student.id, name: l.student.name, className: l.student.class?.name ?? null })));
});

parentRouter.get("/children/:id/summary", async (req, res) => {
  const link = await prisma.parentLink.findUnique({ where: { parentId_studentId: { parentId: me(req).id, studentId: req.params.id } } });
  if (!link) throw notFound("Child"); // same answer whether the student exists or not
  res.json(await weeklySummary(req.params.id));
});
