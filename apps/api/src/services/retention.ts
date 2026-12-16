import { prisma } from "../db.js";
import { registerInline } from "./queue.js";

/**
 * How long EduQuest keeps each kind of record (Phase 3.5). docs/PRIVACY.md states the same table;
 * change both together. Learning records (attempts, answers, mastery) are not on this list: the
 * school keeps them while the student is enrolled, and deleting the student deletes them.
 */
export const RETENTION_DAYS = {
  /** Default for AI logs (questions asked, answers given); each school may choose 7 to 365. */
  aiTraces: 90,
  /** Cached AI answers. They hold the question that was asked. */
  answerCache: 30,
  /** In-app notifications, read or not. */
  notifications: 180,
  /** Token and cost records. No text, kept a little over a year for budgets and invoices. */
  aiUsage: 400,
  /** Feedback the admin has marked done. */
  doneFeedback: 365,
} as const;

const daysAgo = (now: Date, d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

/**
 * Deletes what is past its retention period. The worker runs it every night for all schools; an
 * admin can run it for their own school. Safe to run any number of times.
 */
export async function applyRetention(now = new Date(), onlySchoolId?: string) {
  const schools = await prisma.school.findMany({
    where: onlySchoolId ? { id: onlySchoolId } : {},
    select: { id: true, aiLogDays: true },
  });
  let aiTraces = 0;
  for (const s of schools) {
    aiTraces += (await prisma.aiTrace.deleteMany({ where: { schoolId: s.id, createdAt: { lt: daysAgo(now, s.aiLogDays) } } })).count;
  }
  const school = onlySchoolId ? { schoolId: onlySchoolId } : {};
  const [answerCache, notifications, aiUsage, feedback] = await Promise.all([
    prisma.answerCache.deleteMany({ where: { ...school, createdAt: { lt: daysAgo(now, RETENTION_DAYS.answerCache) } } }),
    prisma.notification.deleteMany({
      where: { createdAt: { lt: daysAgo(now, RETENTION_DAYS.notifications) }, ...(onlySchoolId && { user: { schoolId: onlySchoolId } }) },
    }),
    prisma.aiUsage.deleteMany({ where: { ...school, createdAt: { lt: daysAgo(now, RETENTION_DAYS.aiUsage) } } }),
    prisma.feedback.deleteMany({ where: { ...school, status: "done", createdAt: { lt: daysAgo(now, RETENTION_DAYS.doneFeedback) } } }),
  ]);
  return { schools: schools.length, aiTraces, answerCache: answerCache.count, notifications: notifications.count, aiUsage: aiUsage.count, feedback: feedback.count };
}

registerInline({ retention: async () => void (await applyRetention()) });
