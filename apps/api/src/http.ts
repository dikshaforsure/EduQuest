import type { NextFunction, Request, Response } from "express";
import { z, ZodError, type ZodTypeAny } from "zod";
import { logger } from "./logger.js";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = "ERROR") {
    super(message);
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg, "BAD_REQUEST");
export const forbidden = (msg = "You are not allowed to do this") => new HttpError(403, msg, "FORBIDDEN");
export const notFound = (what = "Resource") => new HttpError(404, `${what} not found`, "NOT_FOUND");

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
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  const status = (err as { status?: number }).status;
  if (status && status >= 400 && status < 500) {
    return res.status(status).json({ error: { code: "BAD_REQUEST", message: (err as Error).message } });
  }
  logger.error({ err, reqId: req.id }, "unhandled error");
  res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong", requestId: req.id } });
}
