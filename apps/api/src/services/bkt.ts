/**
 * Bayesian Knowledge Tracing (Corbett & Anderson, 1994).
 *
 * Hidden state: the student either knows the skill (here: a chapter) or not.
 *   P(L0) prior knowledge, P(T) chance of learning after each practice,
 *   P(G) guess (correct without knowing), P(S) slip (wrong despite knowing).
 *
 * After each answer:
 *   1. posterior  P(L | obs) via Bayes' rule
 *   2. transition P(L_next) = P(L | obs) + (1 - P(L | obs)) * P(T)
 */
export interface BktParams {
  pInit: number;
  pTransit: number;
  pGuess: number;
  pSlip: number;
}

// Textbook defaults. Phase 1 fits these per chapter from real answer data.
export const DEFAULT_BKT: BktParams = { pInit: 0.2, pTransit: 0.15, pGuess: 0.2, pSlip: 0.1 };

export function bktUpdate(pKnown: number, correct: boolean, p: BktParams = DEFAULT_BKT): number {
  const posterior = correct
    ? (pKnown * (1 - p.pSlip)) / (pKnown * (1 - p.pSlip) + (1 - pKnown) * p.pGuess)
    : (pKnown * p.pSlip) / (pKnown * p.pSlip + (1 - pKnown) * (1 - p.pGuess));
  const next = posterior + (1 - posterior) * p.pTransit;
  return Math.min(1, Math.max(0, next));
}

/** Probability the next answer is correct, given current knowledge. */
export function pCorrect(pKnown: number, p: BktParams = DEFAULT_BKT): number {
  return pKnown * (1 - p.pSlip) + (1 - pKnown) * p.pGuess;
}

export function replay(answers: boolean[], p: BktParams = DEFAULT_BKT): number {
  return answers.reduce((pk, c) => bktUpdate(pk, c, p), p.pInit);
}

/** Mastery threshold commonly used with BKT. */
export const MASTERED = 0.95;
