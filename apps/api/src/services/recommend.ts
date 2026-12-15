import { prisma } from "../db.js";

/** 4-letter stems, so "acids" matches "Acidic". */
export const stems = (s: string) => s.toLowerCase().split(/\W+/).filter((w) => w.length > 3).map((w) => w.slice(0, 4));

/** Games for a chapter, best stem overlap first; only games with at least one shared stem. */
export async function gamesForChapter(opts: { schoolId: string; grade: number; subjectName: string; chapter: string; limit?: number }) {
  const games = await prisma.game.findMany({
    where: {
      OR: [{ schoolId: null }, { schoolId: opts.schoolId }],
      grade: opts.grade,
      subject: { equals: opts.subjectName, mode: "insensitive" },
    },
  });
  const want = stems(opts.chapter);
  const hits = (g: (typeof games)[number]) => want.filter((s) => `${g.title} ${g.chapter}`.toLowerCase().includes(s)).length;
  return games
    .filter((g) => hits(g) > 0)
    .sort((a, b) => hits(b) - hits(a))
    .slice(0, opts.limit ?? 3);
}
