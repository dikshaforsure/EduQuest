import { describe, expect, it } from "vitest";
import { fit2PL, flagsFor, type Response } from "./irt.js";

// Small seeded RNG so the test is deterministic.
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
function normal(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r());
}
function corr(x: number[], y: number[]) {
  const mx = x.reduce((s, v) => s + v, 0) / x.length;
  const my = y.reduce((s, v) => s + v, 0) / y.length;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

describe("fit2PL", () => {
  // Fits 20 items on simulated answers: a few seconds of pure maths, more on a busy CI machine.
  it("recovers known item parameters from simulated answers", { timeout: 20_000 }, () => {
    const r = rng(42);
    const trueB = Array.from({ length: 20 }, (_, i) => -2 + (4 * i) / 19);
    const trueA = Array.from({ length: 20 }, () => 0.6 + 1.6 * r());
    trueA[19] = -1; // a miskeyed medium item: strong students tend to get it "wrong"
    trueB[19] = 0;
    const responses: Response[] = [];
    for (let p = 0; p < 500; p++) {
      const theta = normal(r);
      for (let i = 0; i < 20; i++) {
        const pr = 1 / (1 + Math.exp(-trueA[i] * (theta - trueB[i])));
        responses.push({ person: `s${p}`, item: `q${i}`, correct: r() < pr });
      }
    }

    const fit = fit2PL(responses);
    const byId = new Map(fit.items.map((f) => [f.item, f]));
    const good = trueB.map((_, i) => i).filter((i) => i !== 19);
    expect(corr(good.map((i) => trueB[i]), good.map((i) => byId.get(`q${i}`)!.b))).toBeGreaterThan(0.95);
    expect(corr(good.map((i) => trueA[i]), good.map((i) => byId.get(`q${i}`)!.a))).toBeGreaterThan(0.7);
    expect(byId.get("q19")!.flags).toContain("NEGATIVE_DISCRIMINATION");
    expect(byId.get("q0")!.pValue).toBeGreaterThan(byId.get("q18")!.pValue); // easy item answered more often
  });

  it("does not inflate discrimination on a short 5-question quiz", () => {
    const r = rng(7);
    const truth = [-1.5, -0.75, 0, 0.75].map((b) => ({ a: 1.4, b })).concat({ a: 0.2, b: 1.5 });
    const responses: Response[] = [];
    for (let p = 0; p < 300; p++) {
      const theta = normal(r);
      truth.forEach(({ a, b }, i) =>
        responses.push({ person: `s${p}`, item: `q${i}`, correct: r() < 1 / (1 + Math.exp(-a * (theta - b))) }),
      );
    }
    const fit = fit2PL(responses);
    for (const f of fit.items.slice(0, 4)) {
      expect(f.a).toBeGreaterThan(0.8);
      expect(f.a).toBeLessThan(2.3);
    }
    expect(fit.items[4].flags).toContain("LOW_DISCRIMINATION");
  });

  it("stays finite on tiny or all-correct data", () => {
    const fit = fit2PL([
      { person: "a", item: "q", correct: true },
      { person: "b", item: "q", correct: true },
    ]);
    expect(Number.isFinite(fit.items[0].a) && Number.isFinite(fit.items[0].b)).toBe(true);
    expect(fit.items[0].flags).toEqual(["INSUFFICIENT_DATA"]);
  });

  it("flags by thresholds", () => {
    expect(flagsFor(0.3, 0, 50)).toEqual(["LOW_DISCRIMINATION"]);
    expect(flagsFor(1.2, 3, 50)).toEqual(["TOO_HARD"]);
    expect(flagsFor(1.2, -3, 50)).toEqual(["TOO_EASY"]);
    expect(flagsFor(1.2, 0, 50)).toEqual([]);
  });
});
