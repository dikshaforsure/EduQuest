/**
 * Item Response Theory, 2-parameter logistic (2PL) model.
 *
 *   P(correct | student ability θ, item a, b) = σ(a · (θ − b))
 *
 *   b = difficulty      (the ability at which a student has a 50% chance)
 *   a = discrimination  (how sharply the item separates weak from strong students)
 *
 * Fitted by marginal maximum a posteriori (Bock-Aitkin EM): abilities are
 * integrated out over a grid of 41 ability points instead of being estimated
 * per student. Joint estimation is simpler but badly inflates `a` on short
 * quizzes (5 questions gave a = 3.3 for a true 1.4); marginal estimation does not.
 * Priors keep small classes stable:  b ~ N(0, 2²),  a ~ N(1, 1).
 * `a` is allowed to go negative: strong students get the item WRONG more often
 * than weak ones, which usually signals a wrong answer key.
 *
 * Known ceiling: a miskeyed item at an extreme difficulty can settle at a
 * small positive `a` instead of a negative one; it is still flagged (too easy/hard).
 */

export type Response = { person: string; item: string; correct: boolean };

export type ItemFit = {
  item: string;
  a: number;
  b: number;
  n: number; // responses used
  pValue: number; // classical difficulty: share answered correctly
  flags: ItemFlag[];
};

export type ItemFlag = "INSUFFICIENT_DATA" | "NEGATIVE_DISCRIMINATION" | "LOW_DISCRIMINATION" | "TOO_EASY" | "TOO_HARD";

export const MIN_RESPONSES = 20;
export const LOW_A = 0.5;
export const EXTREME_B = 2.5;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const clampStep = (s: number) => Math.max(-1, Math.min(1, s));

const GRID = Array.from({ length: 41 }, (_, k) => -4 + k * 0.2);
const PRIOR = (() => {
  const w = GRID.map((q) => Math.exp(-(q * q) / 2));
  const sum = w.reduce((x, y) => x + y, 0);
  return w.map((x) => x / sum);
})();

export function fit2PL(responses: Response[], opts: { maxIter?: number; tol?: number } = {}) {
  const { maxIter = 200, tol = 1e-4 } = opts;
  const persons = [...new Set(responses.map((r) => r.person))];
  const items = [...new Set(responses.map((r) => r.item))];
  const pIdx = new Map(persons.map((p, i) => [p, i]));
  const iIdx = new Map(items.map((q, i) => [q, i]));
  const byPerson = persons.map(() => [] as { i: number; y: number }[]);
  for (const r of responses) byPerson[pIdx.get(r.person)!].push({ i: iIdx.get(r.item)!, y: r.correct ? 1 : 0 });

  const a = new Array(items.length).fill(1);
  const b = new Array(items.length).fill(0);
  const K = GRID.length;
  const post = persons.map(() => new Array(K).fill(0));

  const eStep = () => {
    // Posterior over the ability grid for each student; expected counts per item and grid point.
    const n = items.map(() => new Array(K).fill(0));
    const r = items.map(() => new Array(K).fill(0));
    for (let p = 0; p < persons.length; p++) {
      const logL = GRID.map((q, k) => {
        let l = Math.log(PRIOR[k]);
        for (const d of byPerson[p]) {
          const pr = sigmoid(a[d.i] * (q - b[d.i]));
          l += Math.log(d.y ? pr : 1 - pr);
        }
        return l;
      });
      const max = Math.max(...logL);
      const w = logL.map((l) => Math.exp(l - max));
      const sum = w.reduce((x, y) => x + y, 0);
      for (let k = 0; k < K; k++) post[p][k] = w[k] / sum;
      for (const d of byPerson[p]) {
        for (let k = 0; k < K; k++) {
          n[d.i][k] += post[p][k];
          r[d.i][k] += post[p][k] * d.y;
        }
      }
    }
    return { n, r };
  };

  let iter = 0;
  for (; iter < maxIter; iter++) {
    const { n, r } = eStep();
    let maxMove = 0;
    for (let i = 0; i < items.length; i++) {
      // A few Newton steps per parameter on the expected log-posterior.
      for (let step = 0; step < 3; step++) {
        let gb = -b[i] / 4, hb = -1 / 4;
        for (let k = 0; k < K; k++) {
          const pr = sigmoid(a[i] * (GRID[k] - b[i]));
          gb -= a[i] * (r[i][k] - n[i][k] * pr);
          hb -= n[i][k] * a[i] ** 2 * pr * (1 - pr);
        }
        const sb = clampStep(-gb / hb);
        b[i] += sb;

        let ga = -(a[i] - 1), ha = -1;
        for (let k = 0; k < K; k++) {
          const x = GRID[k] - b[i];
          const pr = sigmoid(a[i] * x);
          ga += x * (r[i][k] - n[i][k] * pr);
          ha -= n[i][k] * x * x * pr * (1 - pr);
        }
        const sa = clampStep(-ga / ha);
        a[i] += sa;
        maxMove = Math.max(maxMove, Math.abs(sa), Math.abs(sb));
      }
    }
    if (maxMove < tol) break;
  }
  eStep(); // final posteriors for ability estimates

  const fits: ItemFit[] = items.map((item, i) => {
    const mine = responses.filter((r) => r.item === item);
    const n = mine.length;
    const pValue = mine.filter((r) => r.correct).length / n;
    return { item, a: a[i], b: b[i], n, pValue, flags: flagsFor(a[i], b[i], n) };
  });
  return {
    items: fits,
    // Expected a posteriori (EAP) ability per student.
    abilities: Object.fromEntries(persons.map((p, i) => [p, post[i].reduce((s, w, k) => s + w * GRID[k], 0)])),
    iterations: iter + 1,
  };
}

export function flagsFor(a: number, b: number, n: number): ItemFlag[] {
  if (n < MIN_RESPONSES) return ["INSUFFICIENT_DATA"];
  const flags: ItemFlag[] = [];
  if (a < 0) flags.push("NEGATIVE_DISCRIMINATION");
  else if (a < LOW_A) flags.push("LOW_DISCRIMINATION");
  if (b < -EXTREME_B) flags.push("TOO_EASY");
  if (b > EXTREME_B) flags.push("TOO_HARD");
  return flags;
}

/** Map a calibrated difficulty onto the easy/medium/hard words the Copilot uses. */
export function difficultyBand(b: number): "easy" | "medium" | "hard" {
  return b < -0.5 ? "easy" : b > 0.5 ? "hard" : "medium";
}
