import { readFileSync } from "node:fs";
import type { Board } from "@prisma/client";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { embed } from "./embeddings.js";

/**
 * Curriculum alignment (Phase 1.1): map games, questions and document chunks to the
 * learning outcomes they teach, on BOTH boards, so CBSE content can serve TN students
 * and the other way round.
 *
 * Three rankers, compared in scripts/eval-alignment.ts:
 *   - BM25 over outcome text (lexical baseline)
 *   - multilingual-e5-small cosine similarity (semantic)
 *   - hybrid: reciprocal rank fusion of the two
 * Production uses whichever the eval picked (RANKER below), with the reason in docs.
 */

export interface Outcome {
  id: string;
  board: Board;
  grade: number;
  subject: string;
  chapter?: string;
  topic: string;
  descriptor: string;
}

export type ContentType = "GAME" | "QUESTION" | "CHUNK";
export type Ranker = "bm25" | "embedding" | "hybrid";

/**
 * Chosen from eval/alignment-report.md: embeddings beat BM25 on both boards (TN MRR 0.693 vs 0.687,
 * CBSE 0.852 vs 0.826) and fusing them did not help, so the simpler ranker ships.
 */
export const RANKER: Ranker = "embedding";
export const TOP_K = 3;
/**
 * A game tagged for one board is offered to the other board's classes when its best outcome there
 * scores at least this. Real ChemAmaze games score 0.868-0.921 against TN; unrelated test games ~0.81.
 */
export const CROSS_BOARD_MIN = 0.86;

export function loadOutcomes(): Outcome[] {
  const raw = JSON.parse(readFileSync(new URL("../../prisma/learning-outcomes.json", import.meta.url), "utf8")) as { outcomes: Outcome[] };
  return raw.outcomes;
}

/** Map a school's subject name onto the outcome subjects we have. */
export function canonicalSubject(name: string): string | null {
  const n = name.trim().toLowerCase();
  if (n.startsWith("math")) return "Mathematics";
  if (n.startsWith("sci")) return "Science";
  return null;
}

export const outcomeText = (o: Outcome) => `${o.topic}. ${o.descriptor}`;

// ---------- BM25 ----------

const STOP = new Set("a an and are as at be by for from how in into is it its of on or the their them they this to was what when which why with".split(" "));
export const tokenize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(ing|es|s)$/, "") : w)); // crude stemming

export function bm25(docs: string[], k1 = 1.2, b = 0.75) {
  const toks = docs.map(tokenize);
  const avg = toks.reduce((s, t) => s + t.length, 0) / Math.max(1, toks.length);
  const df = new Map<string, number>();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log(1 + (docs.length - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
  return (query: string) => {
    const q = tokenize(query);
    return toks.map((t) => {
      let s = 0;
      for (const w of q) {
        const f = t.filter((x) => x === w).length;
        if (f) s += idf(w) * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * t.length) / avg)));
      }
      return s;
    });
  };
}

/** Indices sorted by score, best first. */
export const rankBy = (scores: number[]) => scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]).map(([, i]) => i);

/** Reciprocal rank fusion: robust to the two rankers having different score scales. */
export function rrf(rankings: number[][], k = 60) {
  const score = new Map<number, number>();
  for (const r of rankings) r.forEach((idx, rank) => score.set(idx, (score.get(idx) ?? 0) + 1 / (k + rank + 1)));
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([i]) => i);
}

// ---------- metrics ----------

export function precisionAt(ranked: string[], gold: Set<string>, k: number) {
  return ranked.slice(0, k).filter((x) => gold.has(x)).length / k;
}
export function recallAt(ranked: string[], gold: Set<string>, k: number) {
  return gold.size ? ranked.slice(0, k).filter((x) => gold.has(x)).length / gold.size : 0;
}
export function reciprocalRank(ranked: string[], gold: Set<string>) {
  const i = ranked.findIndex((x) => gold.has(x));
  return i < 0 ? 0 : 1 / (i + 1);
}

// ---------- the aligner ----------

const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** Loads outcomes and their embeddings once per process (~90 short texts, about a second). */
let index: Promise<{ outcomes: Outcome[]; vectors: number[][] }> | null = null;
export function outcomeIndex() {
  index ??= (async () => {
    const outcomes = loadOutcomes();
    return { outcomes, vectors: await embed(outcomes.map(outcomeText), "passage") };
  })();
  return index;
}

/** Rank one board's outcomes in one subject for a piece of content. */
export async function rankOutcomes(text: string, subject: string, board: Board, ranker: Ranker = RANKER, vector?: number[]) {
  const { outcomes, vectors } = await outcomeIndex();
  const pool = outcomes.map((o, i) => ({ o, v: vectors[i] })).filter((x) => x.o.board === board && x.o.subject === subject);
  if (!pool.length) return [];
  const qv = vector ?? (await embed([text], "query"))[0];
  const sims = pool.map((x) => cos(qv, x.v));
  const embRank = rankBy(sims);
  const lexRank = rankBy(bm25(pool.map((x) => outcomeText(x.o)))(text));
  const order = ranker === "embedding" ? embRank : ranker === "bm25" ? lexRank : rrf([embRank, lexRank]);
  return order.map((i) => ({ outcome: pool[i].o, similarity: sims[i] }));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * If the content already names its CBSE chapter (ChemAmaze games do), its CBSE outcomes are known
 * exactly from metadata. Those outcomes' descriptors then describe the content far better than a
 * bare title, so they are used as the text for the cross-board (TN) ranking: board -> board pivot.
 */
async function knownCbseOutcomes(chapterHint: string | undefined, subject: string) {
  if (!chapterHint) return [];
  const { outcomes } = await outcomeIndex();
  const h = norm(chapterHint);
  return outcomes.filter((o) => o.board === "CBSE" && o.subject === subject && o.chapter && h.includes(norm(o.chapter)));
}

/** Compute and store the top outcomes on both boards for each item. Safe to call again (replaces old rows). */
export async function alignContent(items: { type: ContentType; id: string; text: string; subject: string; chapterHint?: string }[]) {
  const usable = [];
  for (const it of items) {
    const subject = canonicalSubject(it.subject);
    if (!subject) continue;
    const known = await knownCbseOutcomes(it.chapterHint, subject);
    const text = known.length ? `${it.text}. ${known.map(outcomeText).join(" ")}` : it.text;
    usable.push({ ...it, subject, known, text });
  }
  if (!usable.length) return 0;
  const vectors = await embed(usable.map((u) => u.text), "query");
  const rows: { contentType: ContentType; contentId: string; outcomeId: string; board: Board; rank: number; score: number }[] = [];
  for (const [i, it] of usable.entries()) {
    for (const board of ["CBSE", "TN"] as const) {
      const ranked =
        board === "CBSE" && it.known.length
          ? it.known.map((o) => ({ outcome: o, similarity: 1 })) // exact, from curriculum metadata
          : await rankOutcomes(it.text, it.subject, board, RANKER, vectors[i]);
      ranked.slice(0, TOP_K).forEach((r, rank) =>
        rows.push({ contentType: it.type, contentId: it.id, outcomeId: r.outcome.id, board, rank: rank + 1, score: r.similarity }),
      );
    }
  }
  for (const type of new Set(usable.map((u) => u.type))) {
    await prisma.contentOutcome.deleteMany({ where: { contentType: type, contentId: { in: usable.filter((u) => u.type === type).map((u) => u.id) } } });
  }
  await prisma.contentOutcome.createMany({ data: rows, skipDuplicates: true });
  return usable.length;
}

/** Fire-and-forget alignment after content is created; failures are logged, never surfaced. */
export function alignInBackground(items: Parameters<typeof alignContent>[0]) {
  void alignContent(items).catch((e) => logger.warn({ err: (e as Error).message }, "alignment failed"));
}

/** Seed outcomes into the database (idempotent). */
export async function seedOutcomes() {
  const outcomes = loadOutcomes();
  for (const o of outcomes) {
    const data = { board: o.board, grade: o.grade, subject: o.subject, chapter: o.chapter ?? null, topic: o.topic, descriptor: o.descriptor };
    await prisma.learningOutcome.upsert({ where: { id: o.id }, create: { id: o.id, ...data }, update: data });
  }
  return outcomes.length;
}

/** Best outcome per board for each content id, for "CBSE: X / TN: Y" tags. */
export async function outcomeTags(type: ContentType, ids: string[]) {
  if (!ids.length) return new Map<string, Tag[]>();
  const rows = await prisma.contentOutcome.findMany({
    where: { contentType: type, contentId: { in: ids }, rank: 1 },
    include: { outcome: true },
  });
  const out = new Map<string, Tag[]>();
  for (const r of rows) {
    const tag: Tag = { board: r.board, outcomeId: r.outcomeId, grade: r.outcome.grade, topic: r.outcome.topic, descriptor: r.outcome.descriptor, score: r.score };
    out.set(r.contentId, [...(out.get(r.contentId) ?? []), tag].sort((a, b) => a.board.localeCompare(b.board)));
  }
  return out;
}
export interface Tag {
  board: Board;
  outcomeId: string;
  grade: number;
  topic: string;
  descriptor: string;
  score: number;
}
