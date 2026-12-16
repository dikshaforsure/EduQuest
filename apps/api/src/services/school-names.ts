import { prisma } from "../db.js";

/**
 * Names of everyone in a school, for PII redaction before LLM calls (Phase 3.3). Cached for five
 * minutes per school, so a burst of questions costs one query, and a new student is covered soon.
 */
const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; names: string[] }>();

export async function schoolNames(schoolId: string): Promise<string[]> {
  const hit = cache.get(schoolId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.names;
  const users = await prisma.user.findMany({ where: { schoolId }, select: { name: true } });
  const names = users.map((u) => u.name);
  cache.set(schoolId, { at: Date.now(), names });
  return names;
}
