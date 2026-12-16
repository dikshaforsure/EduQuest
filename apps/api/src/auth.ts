import type { NextFunction, Request, Response } from "express";
import { createSecretKey } from "node:crypto";
import jwt from "jsonwebtoken";
import argon2 from "argon2";
import { PRIVACY_VERSION, type Role } from "@eduquest/shared";
import { env, isProd } from "./env.js";
import { HttpError, forbidden } from "./http.js";
import { asSystem, prisma, withSchool } from "./db.js";

export const COOKIE = "eq_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  role: Role;
  schoolId: string;
  classId: string | null;
  /** Accepted the current privacy notice (Phase 3.5). */
  privacyAccepted: boolean;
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

// Login checks a password against this when the email is unknown, so a wrong email takes as long
// as a wrong password and response times don't reveal who has an account.
let dummyHash: Promise<string> | undefined;
export const dummyPasswordHash = () => (dummyHash ??= argon2.hash("not-a-real-password-" + Math.random()));

// Pinned, so a token signed with another algorithm (or "none") is never accepted.
const ALG = "HS256" as const;
// Built once (Phase 3.4). Given the secret as a string, jsonwebtoken first tries to read it as a
// public key on every call and fails before using it as a shared secret. In the load test that
// failed attempt was 11% of the API's CPU.
const KEY = createSecretKey(Buffer.from(env.JWT_SECRET, "utf8"));
interface SessionClaims {
  sub: string;
  /** User.tokenVersion when the cookie was issued. */
  v: number;
}

export function sessionCookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: isProd, path: "/" };
}

export function setSession(res: Response, user: { id: string; tokenVersion: number }) {
  const claims: SessionClaims = { sub: user.id, v: user.tokenVersion };
  const token = jwt.sign(claims, KEY, { algorithm: ALG, expiresIn: "7d" });
  res.cookie(COOKIE, token, { ...sessionCookieOptions(), maxAge: MAX_AGE_MS });
}

/** The claims of a validly signed cookie, expired or not (logout must work on an expired one too). */
export function readSession(token: string | undefined, ignoreExpiration = false): SessionClaims | null {
  if (!token) return null;
  try {
    const c = jwt.verify(token, KEY, { algorithms: [ALG], ignoreExpiration }) as Partial<SessionClaims>;
    return typeof c.sub === "string" && typeof c.v === "number" ? { sub: c.sub, v: c.v } : null;
  } catch {
    return null;
  }
}

/**
 * Verifies the session cookie, then reloads the user from the database so role, school and
 * class always come from the server, never from anything the client sends. The rest of the
 * request runs scoped to the user's school, which row-level security enforces in Postgres.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, "Please sign in", "UNAUTHENTICATED");
  const claims = readSession(token);
  if (!claims) throw new HttpError(401, "Session expired, please sign in again", "UNAUTHENTICATED");
  // The school isn't known until the user is loaded, so this one lookup runs unscoped.
  const user = await asSystem(() =>
    prisma.user.findUnique({ where: { id: claims.sub }, select: { id: true, role: true, schoolId: true, classId: true, tokenVersion: true, privacyVersion: true } }),
  );
  if (!user) throw new HttpError(401, "Account no longer exists", "UNAUTHENTICATED");
  if (user.tokenVersion !== claims.v) throw new HttpError(401, "You were signed out. Please sign in again", "UNAUTHENTICATED");
  req.user = { id: user.id, role: user.role, schoolId: user.schoolId, classId: user.classId, privacyAccepted: user.privacyVersion === PRIVACY_VERSION };
  await withSchool(user.schoolId, () => next());
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };

/** Current user, after requireAuth. */
export const me = (req: Request) => req.user as AuthUser;
