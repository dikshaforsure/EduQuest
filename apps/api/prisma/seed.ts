import { readFileSync } from "node:fs";
import argon2 from "argon2";
import { PrismaClient } from "@prisma/client";
import { PRIVACY_VERSION } from "@eduquest/shared";

/**
 * 1. The 18 ChemAmaze games from Diksha's IIT Madras internship become global, curriculum-tagged games.
 * 2. A demo school with an admin, a teacher and three students (idempotent).
 */
const prisma = new PrismaClient();

interface Record_ {
  sourceKey: string;
  subject: string;
  grade: number;
  chapter: string;
  topic: string;
  title: string;
  originalUrl: string;
  embedUrl: string;
}

// Demo accounts are for local use and demos. Tests set their own password with DEMO_PASSWORD.
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Demo@12345";
if (process.env.NODE_ENV === "production" && process.env.SEED_DEMO !== "1") {
  console.error("Refusing to create demo accounts with a known password in production. Set SEED_DEMO=1 to override.");
  process.exit(1);
}

async function main() {
  const seed = JSON.parse(readFileSync(new URL("./chemamaze-games.json", import.meta.url), "utf8")) as { records: Record_[] };
  for (const r of seed.records) {
    const data = {
      board: "CBSE" as const,
      grade: r.grade,
      subject: r.subject,
      chapter: `${r.chapter}: ${r.topic}`,
      title: r.title,
      embedUrl: r.embedUrl,
      sourceUrl: r.originalUrl,
    };
    await prisma.game.upsert({ where: { sourceKey: r.sourceKey }, create: { ...data, sourceKey: r.sourceKey }, update: data });
  }
  console.log(`games: ${seed.records.length} ChemAmaze games seeded`);

  if (await prisma.user.findUnique({ where: { email: "admin@demo.school" } })) {
    console.log("demo school already exists");
    await ensureDemoParent();
    await acceptDemoPrivacy();
    return;
  }
  const passwordHash = await argon2.hash(DEMO_PASSWORD);
  const school = await prisma.school.create({ data: { name: "Demo Public School" } });
  const cls = await prisma.class.create({ data: { schoolId: school.id, name: "7-A", grade: 7, board: "CBSE" } });
  const science = await prisma.subject.create({ data: { schoolId: school.id, classId: cls.id, name: "Science" } });
  await prisma.subject.create({ data: { schoolId: school.id, classId: cls.id, name: "Mathematics" } });
  await prisma.user.create({ data: { schoolId: school.id, role: "ADMIN", name: "Asha Admin", email: "admin@demo.school", passwordHash } });
  const teacher = await prisma.user.create({
    data: { schoolId: school.id, role: "TEACHER", name: "Meena Teacher", email: "teacher@demo.school", passwordHash },
  });
  await prisma.teacherAssignment.create({ data: { teacherId: teacher.id, subjectId: science.id } });
  for (const [name, email] of [
    ["Arjun Kumar", "arjun@demo.school"],
    ["Priya Sharma", "priya@demo.school"],
    ["Karthik Raja", "karthik@demo.school"],
  ]) {
    await prisma.user.create({ data: { schoolId: school.id, role: "STUDENT", name, email, passwordHash, classId: cls.id } });
  }
  await ensureDemoParent();
  await acceptDemoPrivacy();
  console.log(`demo school created. Logins: admin@ / teacher@ / arjun@ / parent@demo.school, password ${DEMO_PASSWORD}`);
}

/** Phase 2.5: a parent who follows Arjun. Also added to demo schools seeded before the parent role existed. */
/**
 * Phase 3.5: the demo accounts count as having accepted the current privacy notice, so a demo
 * opens straight on the app. Real accounts, and any the admin adds, are asked at first sign-in.
 */
async function acceptDemoPrivacy() {
  await prisma.user.updateMany({
    // NULL never equals anything in SQL, so "not this version" alone would skip those who never accepted.
    where: { email: { endsWith: "@demo.school" }, OR: [{ privacyVersion: null }, { privacyVersion: { not: PRIVACY_VERSION } }] },
    data: { privacyVersion: PRIVACY_VERSION, privacyAcceptedAt: new Date() },
  });
}

async function ensureDemoParent() {
  const arjun = await prisma.user.findUnique({ where: { email: "arjun@demo.school" } });
  if (!arjun || (await prisma.user.findUnique({ where: { email: "parent@demo.school" } }))) return;
  await prisma.user.create({
    data: {
      schoolId: arjun.schoolId,
      role: "PARENT",
      name: "Lakshmi Kumar",
      email: "parent@demo.school",
      passwordHash: await argon2.hash(DEMO_PASSWORD),
      locale: "ta",
      children: { create: { studentId: arjun.id } },
    },
  });
  console.log("demo parent added: parent@demo.school follows Arjun");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
