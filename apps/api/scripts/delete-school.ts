/**
 * Deletes one school and everything it put into EduQuest (Phase 3.5): `npm run school:delete -w apps/api -- <schoolId>`.
 *
 * For the end of a pilot, or a school that leaves. Without --confirm it only counts what would go.
 * To delete, repeat the school's exact name, so a copied id alone cannot remove the wrong school:
 *
 *   npm run school:delete -w apps/api -- <schoolId> --confirm "Demo Public School"
 *
 * It runs as the database owner (DATABASE_URL), in one transaction: every table with a schoolId
 * column, then the school row, which cascades to its users and their records. Uploaded files are
 * removed from storage after the commit. Backups still hold the data until they age out (see
 * docs/PRIVACY.md); say so in the reply to the school.
 *
 * Run it only against the live database. A restored copy points at the same stored files, so
 * running it there would delete files the live school still uses.
 */
import { PrismaClient } from "@prisma/client";
import { deleteObject } from "../src/services/storage.js";

const [schoolId, flag, name] = process.argv.slice(2);
if (!schoolId) {
  console.error('Usage: npm run school:delete -w apps/api -- <schoolId> [--confirm "<school name>"]');
  process.exit(1);
}
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
const school = await db.school.findUnique({ where: { id: schoolId }, include: { _count: { select: { users: true } } } });
if (!school) {
  console.error(`No school with id ${schoolId}.`);
  process.exit(1);
}

// Every table that records its school, found from the database itself so a new table is not missed.
const tables = (
  await db.$queryRaw<{ table: string }[]>`
    SELECT table_name AS table FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'schoolId' ORDER BY table_name`
).map((r) => r.table);
const counts: Record<string, number> = {};
for (const t of tables) {
  const [{ n }] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${t}" WHERE "schoolId" = $1`, schoolId);
  counts[t] = Number(n);
}
const files = await db.document.findMany({ where: { schoolId }, select: { fileKey: true } });

console.log(`School: ${school.name} (${school.id}), ${school._count.users} users, ${files.length} uploaded files`);
for (const [t, n] of Object.entries(counts)) if (n) console.log(`  ${t.padEnd(22)} ${n}`);

if (flag !== "--confirm" || name !== school.name) {
  console.log(`\nNothing deleted. To delete, add: --confirm "${school.name}"`);
  await db.$disconnect();
  process.exit(0);
}

await db.$transaction(
  async (tx) => {
    for (const t of tables.filter((t) => t !== "User")) await tx.$executeRawUnsafe(`DELETE FROM "${t}" WHERE "schoolId" = $1`, schoolId);
    await tx.school.delete({ where: { id: schoolId } });
  },
  { timeout: 120_000 },
);
let removed = 0;
for (const f of files) {
  try {
    await deleteObject(f.fileKey);
    removed++;
  } catch (err) {
    console.warn(`  could not remove file ${f.fileKey}: ${(err as Error).message}`);
  }
}
console.log(`\nDeleted ${school.name}: its rows in ${tables.length} tables and ${removed} of ${files.length} files.`);
await db.$disconnect();
