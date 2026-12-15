import { describe, expect, it } from "vitest";
import { DEFAULT_BKT, bktUpdate, pCorrect, replay } from "./bkt.js";

describe("BKT", () => {
  it("matches a hand-calculated update for a correct answer", () => {
    // posterior = 0.2*0.9 / (0.2*0.9 + 0.8*0.2) = 0.18 / 0.34 = 0.529412
    // next      = 0.529412 + 0.470588*0.15     = 0.6
    expect(bktUpdate(0.2, true)).toBeCloseTo(0.6, 6);
  });

  it("matches a hand-calculated update for a wrong answer", () => {
    // posterior = 0.2*0.1 / (0.2*0.1 + 0.8*0.8) = 0.02 / 0.66 = 0.030303
    // next      = 0.030303 + 0.969697*0.15     = 0.175758
    expect(bktUpdate(0.2, false)).toBeCloseTo(0.175758, 5);
  });

  it("stays a valid probability across long sequences", () => {
    let p = DEFAULT_BKT.pInit;
    for (let i = 0; i < 200; i++) {
      p = bktUpdate(p, i % 3 !== 0);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });

  it("rises with correct answers and falls with wrong ones", () => {
    expect(replay([true, true, true])).toBeGreaterThan(replay([true]));
    expect(bktUpdate(0.8, false)).toBeLessThan(0.8);
  });

  it("is deterministic on replay", () => {
    const seq = [true, false, true, true, false, true];
    expect(replay(seq)).toBe(replay(seq));
  });

  it("predicts correctness between guess and 1 - slip", () => {
    expect(pCorrect(0)).toBeCloseTo(DEFAULT_BKT.pGuess);
    expect(pCorrect(1)).toBeCloseTo(1 - DEFAULT_BKT.pSlip);
  });
});
