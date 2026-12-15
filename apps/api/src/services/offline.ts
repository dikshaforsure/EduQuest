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

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const sentences = (s: string) =>
  s
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 20);

/** Extractive answer: the sentences that share the most content words with the question. */
export function extractiveAnswer(question: string, chunks: RetrievedChunk[]) {
  const q = new Set(words(question).filter((w) => !STOP.has(w)));
  const scored = chunks.flatMap((c, ci) =>
    sentences(c.text).map((s) => ({ s, ci, score: words(s).filter((w) => q.has(w)).length })),
  );
  const best = scored.sort((a, b) => b.score - a.score).slice(0, 2).filter((x) => x.score > 0);
  if (!best.length) return { answer: chunks[0]?.text.slice(0, 300) ?? "", used: chunks.length ? [0] : [] };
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

/** Cloze questions: blank out a key term from a source sentence; distractors are key terms from other sentences. */
export function clozeQuestions(chunks: RetrievedChunk[], count: number): DraftQuestion[] {
  const keyTerm = (s: string) =>
    words(s)
      .filter((w) => w.length >= 5 && !STOP.has(w) && !/^\d+$/.test(w))
      .sort((a, b) => b.length - a.length)[0];
  const candidates = chunks.flatMap((c, ci) =>
    sentences(c.text)
      .filter((s) => s.split(" ").length >= 8 && s.split(" ").length <= 40)
      .map((s) => ({ s, ci, term: keyTerm(s) }))
      .filter((x) => x.term),
  );
  const pool = [...new Set(candidates.map((c) => c.term!))];
  const out: DraftQuestion[] = [];
  const used = new Set<string>();
  for (const c of candidates) {
    if (out.length >= count) break;
    if (used.has(c.term!)) continue;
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
