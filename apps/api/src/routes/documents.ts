import { scanUpload } from "../services/scan.js";
import { Router } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { HttpError, badRequest, forbidden, notFound, parse } from "../http.js";
import { assertSubjectAccess } from "../scope.js";
import { clearAnswerCache } from "../services/answer-cache.js";
import "../services/ingest.js"; // registers the in-process job runner
import { enqueue } from "../services/queue.js";
import { deleteObject, localPath, putObject, signedUrl } from "../services/storage.js";

/** Teacher document hub: syllabus, notes and question papers become the AI's knowledge base. */
export const documentsRouter = Router();

const MAX_MB = 15;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });

documentsRouter.get("/", async (req, res) => {
  const { subjectId } = z.object({ subjectId: z.string() }).parse(req.query);
  await assertSubjectAccess(me(req), subjectId);
  const docs = await prisma.document.findMany({
    where: { schoolId: me(req).schoolId, subjectId },
    select: { id: true, title: true, type: true, status: true, error: true, pages: true, ocrPages: true, createdAt: true, _count: { select: { chunks: true } } },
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
  const scan = await scanUpload(file.buffer);
  if (!scan.ok) {
    req.log.warn({ reason: scan.reason, bytes: file.size }, "upload refused by scan");
    throw new HttpError(422, `This PDF was not accepted: ${scan.reason}. Save it again as a plain PDF (for example with "Print to PDF") and upload that.`, "UPLOAD_REFUSED");
  }

  const fileKey = `documents/${me(req).schoolId}/${randomUUID()}.pdf`;
  await putObject(fileKey, file.buffer, "application/pdf");

  const doc = await prisma.document.create({
    data: { ...body, schoolId: me(req).schoolId, fileKey, uploadedById: me(req).id },
  });
  await enqueue("ingest-document", { documentId: doc.id }); // the UI polls the status
  res.status(201).json({ id: doc.id, status: doc.status });
});

/** Opens the PDF: a 5-minute signed link to the bucket, or the file itself when stored on local disk. */
documentsRouter.get("/:id/file", async (req, res) => {
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!doc) throw notFound("Document");
  await assertSubjectAccess(me(req), doc.subjectId);
  const url = await signedUrl(doc.fileKey, "application/pdf");
  if (url) return res.redirect(302, url);
  res.type("application/pdf").sendFile(localPath(doc.fileKey));
});

documentsRouter.post("/:id/reindex", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!doc) throw notFound("Document");
  await assertSubjectAccess(me(req), doc.subjectId);
  await prisma.document.update({ where: { id: doc.id }, data: { status: "PROCESSING", error: null } });
  await enqueue("ingest-document", { documentId: doc.id });
  res.json({ ok: true });
});

documentsRouter.delete("/:id", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const u = me(req);
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, schoolId: u.schoolId } });
  if (!doc) throw notFound("Document");
  if (u.role === "TEACHER" && doc.uploadedById !== u.id) throw forbidden("Only the uploader can delete this document");
  await prisma.document.delete({ where: { id: doc.id } });
  await clearAnswerCache(doc.subjectId);
  await deleteObject(doc.fileKey);
  res.json({ ok: true });
});
