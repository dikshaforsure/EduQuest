import type { NextFunction, Request, Response } from "express";
import { z, ZodError, type ZodTypeAny } from "zod";
import { MulterError } from "multer";
import { logger } from "./logger.js";
import { reportError } from "./services/sentry.js";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = "ERROR") {
    super(message);
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg, "BAD_REQUEST");
export const forbidden = (msg = "You are not allowed to do this") => new HttpError(403, msg, "FORBIDDEN");
export const notFound = (what = "Resource") => new HttpError(404, `${what} not found`, "NOT_FOUND");

/**
 * Removes invisible control characters (keeps tab and newline) from text users type, before it
 * reaches a prompt, a log or the database. Some prompt-injection tricks hide instructions in them.
 */
// eslint-disable-next-line no-control-regex -- matching control characters is the point
export const cleanText = (s: string) => s.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim();

/** Parse and validate input; throws a 400 with a readable message on failure. */
export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data);
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    return res.status(400).json({
      error: { code: "VALIDATION", message: `${issue.path.join(".") || "input"}: ${issue.message}` },
    });
  }
  if (err instanceof MulterError) {
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    return res.status(tooBig ? 413 : 400).json({
      error: { code: tooBig ? "TOO_LARGE" : "BAD_UPLOAD", message: tooBig ? "File is too large (max 15 MB)" : "Upload exactly one file in the 'file' field" },
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  // A unique constraint caught a race between two requests: the check passed for both.
  if ((err as { code?: string }).code === "P2002") {
    return res.status(409).json({ error: { code: "CONFLICT", message: "That already exists" } });
  }
  const status = (err as { status?: number }).status;
  if (status && status >= 400 && status < 500) {
    return res.status(status).json({ error: { code: "BAD_REQUEST", message: (err as Error).message } });
  }
  logger.error({ err, reqId: req.id }, "unhandled error");
  reportError(err, { request_id: String(req.id), route: req.route?.path, user_id: req.user?.id });
  res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong", requestId: req.id } });
}
