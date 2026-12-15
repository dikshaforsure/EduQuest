import { embed } from "../src/services/embeddings.js";

/**
 * Picks the semantic-cache threshold from data, not a guess.
 * SAME pairs should hit the cache; DIFFERENT pairs (same chapter, different question) must not.
 *   npx tsx scripts/measure-cache-threshold.ts
 */
const SAME: [string, string][] = [
  ["Why do farmers add slaked lime to soil?", "Why do farmers put slaked lime in the soil?"],
  ["What is an indicator?", "what is an indicator"],
  ["Which acid is found in vinegar?", "Which acid is present in vinegar?"],
  ["What colour does litmus turn in a base?", "What colour does litmus become in a base?"],
  ["What is neutralisation?", "What is neutralization?"],
  ["Why is baking soda used for ant bites?", "Why do we use baking soda on an ant bite?"],
];
const DIFFERENT: [string, string][] = [
  ["What is an acid?", "What is a base?"],
  ["What colour does litmus turn in an acid?", "What colour does litmus turn in a base?"],
  ["Which acid is found in vinegar?", "Which acid is found in lemon?"],
  ["What is neutralisation?", "What is an indicator?"],
  ["Why do farmers add slaked lime to soil?", "Why do farmers add organic matter to soil?"],
  ["Is soap acidic or basic?", "Is lemon juice acidic or basic?"],
];

const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
async function score(pairs: [string, string][]) {
  const v = await embed(pairs.flat(), "query");
  return pairs.map((p, i) => ({ a: p[0], b: p[1], sim: Number(cos(v[2 * i], v[2 * i + 1]).toFixed(4)) }));
}
const same = await score(SAME);
const diff = await score(DIFFERENT);
console.table(same);
console.table(diff);
console.log(`SAME min ${Math.min(...same.map((x) => x.sim))}   DIFFERENT max ${Math.max(...diff.map((x) => x.sim))}`);
