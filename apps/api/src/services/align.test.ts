import { describe, expect, it } from "vitest";
import { bm25, canonicalSubject, loadOutcomes, precisionAt, rankBy, recallAt, reciprocalRank, rrf } from "./align.js";

describe("alignment building blocks", () => {
  it("BM25 ranks the lexically matching document first", () => {
    const score = bm25(["litmus indicator acid base", "electric circuit bulb switch", "square root cube"]);
    expect(rankBy(score("Which indicator shows an acid?"))[0]).toBe(0);
    expect(rankBy(score("bulb in a circuit"))[0]).toBe(1);
  });

  it("reciprocal rank fusion rewards items both rankers like", () => {
    expect(rrf([[0, 1, 2], [1, 0, 2]]).slice(0, 2).sort()).toEqual([0, 1]);
    expect(rrf([[2, 1, 0], [1, 2, 0]])[2]).toBe(0);
  });

  it("computes P@k, recall@k and MRR", () => {
    const ranked = ["x", "a", "y", "b", "z"];
    const gold = new Set(["a", "b"]);
    expect(precisionAt(ranked, gold, 5)).toBeCloseTo(0.4);
    expect(recallAt(ranked, gold, 5)).toBe(1);
    expect(reciprocalRank(ranked, gold)).toBe(0.5);
    expect(reciprocalRank(["x"], gold)).toBe(0);
  });

  it("maps school subject names onto outcome subjects", () => {
    expect(canonicalSubject("Maths")).toBe("Mathematics");
    expect(canonicalSubject(" Science ")).toBe("Science");
    expect(canonicalSubject("English")).toBeNull();
  });

  it("has well-formed outcome data on both boards", () => {
    const o = loadOutcomes();
    expect(new Set(o.map((x) => x.id)).size).toBe(o.length);
    for (const board of ["CBSE", "TN"]) for (const subject of ["Science", "Mathematics"]) for (const grade of [6, 7, 8]) {
      expect(o.some((x) => x.board === board && x.subject === subject && x.grade === grade)).toBe(true);
    }
    expect(o.filter((x) => x.board === "CBSE").every((x) => x.chapter)).toBe(true);
  });
});
