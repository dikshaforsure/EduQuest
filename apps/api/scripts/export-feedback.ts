/**
 * Pilot feedback from every school, as CSV, for the pilot team's weekly review (Phase 3.5):
 *
 *   npm run feedback:export -w apps/api -- [days] > feedback.csv
 *
 * Default: the last 7 days. Sender names are left out; the role is enough to read a note in context.
 * Emails, phone numbers and ID numbers written into a message are masked, so the file can go to the
 * people who fix things without carrying anyone's contact details.
 */
import { PrismaClient } from "@prisma/client";
import { redactPatterns } from "../src/services/pii.js";

const days = Number(process.argv[2] ?? 7);
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
const rows = await db.feedback.findMany({
  where: { createdAt: { gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) } },
  orderBy: { createdAt: "asc" },
  select: { createdAt: true, kind: true, role: true, page: true, message: true, status: true, schoolId: true },
});
const schools = new Map((await db.school.findMany({ select: { id: true, name: true } })).map((s) => [s.id, s.name]));
// A leading = + - or @ would run as a formula when the file is opened in a spreadsheet.
const cell = (v: string) => `"${v.replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
const lines = [["date", "school", "role", "kind", "page", "status", "message"].join(",")];
for (const r of rows) {
  lines.push(
    [r.createdAt.toISOString().slice(0, 10), schools.get(r.schoolId) ?? "", r.role, r.kind, r.page, r.status, redactPatterns(r.message).text].map(cell).join(","),
  );
}
process.stdout.write(lines.join("\n") + "\n");
console.error(`${rows.length} notes from the last ${days} days`);
await db.$disconnect();
