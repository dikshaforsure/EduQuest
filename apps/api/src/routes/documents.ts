import { Router } from "express";
import multer from "multer";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db.js";
import { env } from "../env.js";
import { me, requireRole } from "../auth.js";
import { badRequest, forbidden, notFound, parse } from "../http.js";
import { assertSubjectAccess } from "../scope.js";
import { clearAnswerCache } from "../services/answer-cache.js";
import { ingestDocument } from "../services/ingest.js";

/** Teacher document hub: syllabus, notes and question papers become the AI's knowledge base. */
export const documentsRouter = Router();

const MAX_MB = 15;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });

documentsRouter.get("/", async (req, res) => {
  const { subjectId } = z.object({ subjectId: z.string() }).parse(req.query);
  await assertSubjectAccess(me(req), subjectId);
  const docs = await prisma.document.findMany({
    where: { schoolId: me(req).schoolId, subjectId },
    select: { id: true, title: true, type: true, status: true, error: true, pages: true, createdAt: true, _count: { select: { chunks: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json(docs);
});

documentsRouter.post("/", requireRole("TEACHER", "ADMIN"), upload.single("file"), async (req, res) => {
  const body = parse(
    z.object({
      subjectId: z.string(),
      title: z.string().trim().min(2).max(160),
      type: z.enum(["SYLLABUS", "NOTES", "QUESTION_PAPER", "OTHER"]),
    }),
    req.body,
  );
  const file = req.file;
  if (!file) throw badRequest("Attach a PDF file");
  // Check the actual bytes, not just the extension or the browser's MIME type.
  if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw badRequest("Only PDF files are supported");
  await assertSubjectAccess(me(req), body.subjectId);

  const dir = path.resolve(env.UPLOAD_DIR);
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `${randomUUID()}.pdf`);
  await writeFile(filePath, file.buffer);

  const doc = await prisma.document.create({
    data: { ...body, schoolId: me(req).schoolId, filePath, uploadedById: me(req).id },
  });
  void ingestDocument(doc.id); // background; the UI polls the status
  res.status(201).json({ id: doc.id, status: doc.status });
});

documentsRouter.post("/:id/reindex", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!doc) throw notFound("Document");
  await assertSubjectAccess(me(req), doc.subjectId);
  await prisma.document.update({ where: { id: doc.id }, data: { status: "PROCESSING", error: null } });
  void ingestDocument(doc.id);
  res.json({ ok: true });
});

documentsRouter.delete("/:id", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const u = me(req);
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, schoolId: u.schoolId } });
  if (!doc) throw notFound("Document");
  if (u.role === "TEACHER" && doc.uploadedById !== u.id) throw forbidden("Only the uploader can delete this document");
  await prisma.document.delete({ where: { id: doc.id } });
  await clearAnswerCache(doc.subjectId);
  await unlink(doc.filePath).catch(() => undefined);
  res.json({ ok: true });
});
