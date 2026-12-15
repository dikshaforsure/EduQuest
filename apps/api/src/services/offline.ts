import type { RetrievedChunk } from "./rag.js";

/**
 * Offline fallback used when no Claude credentials are configured or the API is down.
 * It keeps every feature usable with simple, transparent NLP instead of an LLM.
 */

const STOP = new Set(
  "the a an and or of to in is are was were be been for on with as by at from that this these those it its into which what who whom how why when where do does did can will would should could their there they them than then also not only such have has had your you our we i he she his her more most other some any each all about over under between".split(
    " ",
  ),
);

// Tokens of 3+ characters: "Newton's" and "other's" must not match each other on a lone "s".
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3);
// Light stemming so "formed" matches "form" and "acids" matches "acid".
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, "");
const sentences = (s: string) =>
  s
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 20);

/**
 * Extractive answer: the sentences that share the most content words with the question.
 * Returns null when no sentence shares a content word: vector similarity alone lets
 * same-subject but off-material questions through (e.g. "photosynthesis" vs. acids notes).
 */
export function extractiveAnswer(question: string, chunks: RetrievedChunk[]) {
  const q = new Set(words(question).filter((w) => !STOP.has(w)).map(stem));
  const all = chunks.flatMap((c, ci) => sentences(c.text).map((s) => ({ s, ci, terms: new Set(words(s).map(stem)) })));
  // Rare words carry more weight than words in every sentence (IDF): in acids notes "acid" says
  // little, "formed" says a lot. Each word counts once per sentence.
  const df = new Map<string, number>();
  for (const x of all) for (const t of x.terms) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string) => Math.log(1 + all.length / (df.get(t) ?? 1));
  const scored = all.map((x) => ({ s: x.s, ci: x.ci, score: [...q].filter((t) => x.terms.has(t)).reduce((sum, t) => sum + idf(t), 0) }));
  const best = scored.sort((a, b) => b.score - a.score).slice(0, 2).filter((x) => x.score > 0);
  if (!best.length) return null;
  return { answer: best.map((b) => b.s).join(" "), used: [...new Set(best.map((b) => b.ci))] };
}

export interface DraftQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceIndex: number;
}

function shuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Cloze questions: blank out a key term from a source sentence.
 * Key terms are content words that recur across the material (domain concepts like "litmus",
 * "neutralisation"), so we avoid blanking incidental words. Distractors are other key terms.
 */
export function clozeQuestions(chunks: RetrievedChunk[], count: number, avoid: Set<string> = new Set()): DraftQuestion[] {
  const all = chunks.flatMap((c, ci) => sentences(c.text).map((s) => ({ s, ci })));
  const freq = new Map<string, number>();
  for (const { s } of all) {
    for (const w of new Set(words(s))) if (w.length >= 5 && !STOP.has(w) && !/\d/.test(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const isKey = (w: string) => (freq.get(w) ?? 0) >= 2;
  const keyTerm = (s: string) =>
    words(s)
      .filter(isKey)
      .sort((a, b) => freq.get(b)! - freq.get(a)! || b.length - a.length)[0];
  const candidates = all
    .filter(({ s }) => s.split(" ").length >= 6 && s.split(" ").length <= 40)
    .map((x) => ({ ...x, term: keyTerm(x.s) }))
    .filter((x) => x.term);
  const pool = [...freq.keys()].filter(isKey);
  const out: DraftQuestion[] = [];
  const used = new Set<string>();
  for (const c of candidates) {
    if (out.length >= count) break;
    if (used.has(c.term!)) continue;
    // Skip questions the bank already has, so a second run on the same notes still produces new ones.
    if (avoid.has(`Fill in the blank: ${c.s.replace(new RegExp(`\\b${c.term}\\b`, "i"), "_____")}`.toLowerCase().trim())) continue;
    const distractors = shuffle(pool.filter((t) => t !== c.term), out.length + 7).slice(0, 3);
    if (distractors.length < 3) continue;
    used.add(c.term!);
    const options = shuffle([c.term!, ...distractors], out.length + 3);
    out.push({
      prompt: `Fill in the blank: ${c.s.replace(new RegExp(`\\b${c.term}\\b`, "i"), "_____")}`,
      options,
      correctIndex: options.indexOf(c.term!),
      explanation: `From your material: "${c.s}"`,
      sourceIndex: c.ci,
    });
  }
  return out;
}
