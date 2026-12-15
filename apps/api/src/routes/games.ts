import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { badRequest, notFound, parse } from "../http.js";
import { normalizeWordwallEmbed } from "../services/wordwall.js";

/** Curriculum-aligned game repository: global ChemAmaze games plus each school's own. */
export const gamesRouter = Router();

gamesRouter.get("/", async (req, res) => {
  const q = z
    .object({
      board: z.enum(["CBSE", "TN"]).optional(),
      grade: z.coerce.number().int().min(1).max(12).optional(),
      subject: z.string().optional(),
      search: z.string().max(100).optional(),
    })
    .parse(req.query);
  const games = await prisma.game.findMany({
    where: {
      OR: [{ schoolId: null }, { schoolId: me(req).schoolId }],
      ...(q.board && { board: q.board }),
      ...(q.grade && { grade: q.grade }),
      ...(q.subject && { subject: { equals: q.subject, mode: "insensitive" } }),
      ...(q.search && {
        AND: [{ OR: [{ title: { contains: q.search, mode: "insensitive" } }, { chapter: { contains: q.search, mode: "insensitive" } }] }],
      }),
    },
    orderBy: [{ subject: "asc" }, { grade: "asc" }, { chapter: "asc" }],
  });
  res.json(games);
});

gamesRouter.post("/", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const body = parse(
    z.object({
      title: z.string().trim().min(3).max(160),
      board: z.enum(["CBSE", "TN"]),
      grade: z.number().int().min(1).max(12),
      subject: z.string().trim().min(2).max(60),
      chapter: z.string().trim().min(1).max(160),
      embed: z.string().max(4000),
    }),
    req.body,
  );
  const embedUrl = normalizeWordwallEmbed(body.embed);
  if (!embedUrl) throw badRequest("Paste a Wordwall embed link (https://wordwall.net/embed/...) or the embed iframe code");
  const { embed: _e, ...rest } = body;
  const game = await prisma.game.create({
    data: { ...rest, embedUrl, schoolId: me(req).schoolId, createdById: me(req).id },
  });
  res.status(201).json(game);
});

gamesRouter.delete("/:id", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const u = me(req);
  const { count } = await prisma.game.deleteMany({
    where: { id: req.params.id, schoolId: u.schoolId, ...(u.role === "TEACHER" && { createdById: u.id }) },
  });
  if (!count) throw notFound("Game");
  res.json({ ok: true });
});
