import type { NotificationKind, Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { dueEmail, weeklyEmail, type Locale } from "./emails.js";
import { sendMail } from "./mail.js";
import { registerInline } from "./queue.js";
import { weeklySummary } from "./summary.js";

/**
 * Notifications (Phase 2.5). In-app rows are stored as a kind plus values and shown in the reader's
 * language by the web app. Each row has a dedupe key, so a job that runs twice sends nothing twice.
 * Students get in-app notices only; parents also get email (unless they turn it off).
 */
const HOUR = 3_600_000;
type Row = { userId: string; kind: NotificationKind; values: Prisma.InputJsonValue; link?: string; dedupeKey: string };

/** Inserts the rows that don't exist yet and returns only those, so callers email just the new ones. */
export const notify = (rows: Row[]) => (rows.length ? prisma.notification.createManyAndReturn({ data: rows, skipDuplicates: true }) : Promise.resolve([]));

/** ISO week label such as "2026-W51", taken in India time. Exported for the test. */
export function isoWeek(d: Date) {
  const ist = new Date(d.getTime() + 5.5 * HOUR);
  // ISO weeks start on Monday; the week belongs to the year its Thursday falls in.
  const thu = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 3 - ((ist.getUTCDay() + 6) % 7)));
  const jan1 = Date.UTC(thu.getUTCFullYear(), 0, 1);
  const week = 1 + Math.floor((thu.getTime() - jan1) / (7 * 24 * HOUR));
  return `${thu.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const locale = (l: string): Locale => (l === "ta" ? "ta" : "en");

async function email(notificationId: string, to: { email: string; locale: string; emailNotifications: boolean }, make: (l: Locale) => { subject: string; text: string; html: string }) {
  if (!to.emailNotifications) return;
  try {
    if (await sendMail({ to: to.email, ...make(locale(to.locale)) })) {
      await prisma.notification.update({ where: { id: notificationId }, data: { emailedAt: new Date() } });
    }
  } catch (err) {
    logger.warn({ err, notificationId }, "email failed"); // the in-app notice still stands
  }
}

/** Tells a class's students about a new assignment. */
export async function assignmentCreated(assignmentId: string) {
  const a = await prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId } });
  const students = await prisma.user.findMany({ where: { classId: a.classId, role: "STUDENT" }, select: { id: true } });
  await notify(
    students.map((s) => ({ userId: s.id, kind: "ASSIGNMENT_NEW", values: { title: a.title, dueAt: a.dueAt?.toISOString() ?? null }, link: "/student", dedupeKey: `new:${a.id}` })),
  );
}

/** Hourly: work due in the next 24 hours that a student hasn't done. Student in-app; parents in-app and email. */
export async function dueReminders(now = new Date(), schoolId?: string) {
  const due = await prisma.assignment.findMany({
    where: { dueAt: { gt: now, lte: new Date(now.getTime() + 24 * HOUR) }, ...(schoolId && { schoolId }) },
    include: { completions: { select: { studentId: true } } },
  });
  let sent = 0;
  for (const a of due) {
    const done = new Set(a.completions.map((c) => c.studentId));
    const students = await prisma.user.findMany({
      where: { classId: a.classId, role: "STUDENT", id: { notIn: [...done] } },
      select: { id: true, name: true, parents: { select: { parent: { select: { id: true, email: true, locale: true, emailNotifications: true } } } } },
    });
    const values = { title: a.title, dueAt: a.dueAt!.toISOString() };
    await notify(students.map((s) => ({ userId: s.id, kind: "ASSIGNMENT_DUE", values, link: "/student", dedupeKey: `due:${a.id}` })));
    for (const s of students) {
      for (const { parent } of s.parents) {
        const [row] = await notify([{ userId: parent.id, kind: "ASSIGNMENT_DUE", values: { ...values, child: s.name }, link: "/parent", dedupeKey: `due:${a.id}:${s.id}` }]);
        if (!row) continue; // already reminded
        sent++;
        await email(row.id, parent, (l) => dueEmail(l, s.name, a.title, values.dueAt));
      }
    }
  }
  return { assignments: due.length, parentReminders: sent };
}

/** Sundays: one summary per parent covering all their children. */
export async function weeklySummaries(now = new Date(), schoolId?: string) {
  const parents = await prisma.user.findMany({
    where: { role: "PARENT", children: { some: {} }, ...(schoolId && { schoolId }) },
    select: { id: true, email: true, locale: true, emailNotifications: true, children: { select: { studentId: true } } },
  });
  const week = isoWeek(now); // one summary per parent per week, however often the job runs
  let sent = 0;
  for (const p of parents) {
    const kids = await Promise.all(p.children.map((c) => weeklySummary(c.studentId, now)));
    const [row] = await notify([{ userId: p.id, kind: "WEEKLY_SUMMARY", values: { children: kids.map((k) => k.student.name) }, link: "/parent", dedupeKey: `weekly:${week}` }]);
    if (!row) continue;
    sent++;
    await email(row.id, p, (l) => weeklyEmail(l, kids));
  }
  return { parents: sent };
}

registerInline({
  "assignment-created": ({ assignmentId }) => assignmentCreated(assignmentId),
  "due-reminders": async () => void (await dueReminders()),
  "weekly-summaries": async () => void (await weeklySummaries()),
});
