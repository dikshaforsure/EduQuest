import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import argon2 from "argon2";
import type { Role } from "@eduquest/shared";
import { env, isProd } from "./env.js";
import { HttpError, forbidden } from "./http.js";
import { prisma } from "./db.js";

export const COOKIE = "eq_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  role: Role;
  schoolId: string;
  classId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const hashPassword = (p: string) => argon2.hash(p);
export const verifyPassword = (hash: string, p: string) => argon2.verify(hash, p);

export function setSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: "7d" });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: isProd, maxAge: MAX_AGE_MS });
}

/**
 * Verifies the session cookie, then reloads the user from the database so role, school and
 * class always come from the server, never from anything the client sends.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, "Please sign in", "UNAUTHENTICATED");
  let sub: string;
  try {
    sub = (jwt.verify(token, env.JWT_SECRET) as { sub: string }).sub;
  } catch {
    throw new HttpError(401, "Session expired, please sign in again", "UNAUTHENTICATED");
  }
  const user = await prisma.user.findUnique({
    where: { id: sub },
    select: { id: true, role: true, schoolId: true, classId: true },
  });
  if (!user) throw new HttpError(401, "Account no longer exists", "UNAUTHENTICATED");
  req.user = user;
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };

/** Current user, after requireAuth. */
export const me = (req: Request) => req.user as AuthUser;
