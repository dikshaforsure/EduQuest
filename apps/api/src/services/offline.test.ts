import { describe, expect, it } from "vitest";
import { clozeQuestions, extractiveAnswer } from "./offline.js";
import type { RetrievedChunk } from "./rag.js";

const chunk = (text: string, i = 0): RetrievedChunk => ({ id: `c${i}`, text, page: 1, documentId: "d", documentTitle: "Notes", score: 0.9 });
const notes = [
  chunk("Blue litmus paper turns red in an acidic solution. Red litmus paper turns blue in a basic solution. Litmus is an indicator from lichens."),
  chunk("Turmeric is an indicator found in kitchens. Turmeric turns red in a basic solution like soap water. An acidic solution does not change turmeric.", 1),
];

describe("offline engine", () => {
  it("answers from overlapping sentences and cites them", () => {
    const r = extractiveAnswer("What colour does blue litmus turn in acid?", notes);
    expect(r?.answer).toContain("Blue litmus paper turns red");
    expect(r?.used).toEqual([0]);
  });

  it("refuses when no sentence shares a content word", () => {
    expect(extractiveAnswer("Explain photosynthesis", notes)).toBeNull();
  });

  it("builds valid cloze questions with the key term as the answer", () => {
    const qs = clozeQuestions(notes, 3);
    expect(qs.length).toBeGreaterThan(0);
    for (const q of qs) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.prompt).toContain("_____");
      expect(q.explanation.toLowerCase()).toContain(q.options[q.correctIndex]);
    }
  });

  it("does not match on a lone 's' from apostrophes", () => {
    const n = [chunk("When an acid is mixed with a base, they cancel each other’s effect.")];
    expect(extractiveAnswer("Explain Newton's third law of motion.", n)).toBeNull();
  });

  it("weights rare words above words found in every sentence", () => {
    const n = [
      chunk("Vinegar contains acetic acid, and citrus fruits contain citric acid. Acids taste sour and acids turn litmus red."),
      chunk("In neutralisation, a salt and water are formed, and heat is given out.", 1),
    ];
    // "acid" is everywhere and counts once per sentence; "formed" is rare and decides it.
    const r = extractiveAnswer("What is formed when an acid reacts?", n);
    expect(r?.answer.startsWith("In neutralisation, a salt and water are formed")).toBe(true);
  });

  it("skips cloze questions the bank already has, so a second run still gives new ones", () => {
    const first = clozeQuestions(notes, 2);
    const second = clozeQuestions(notes, 2, new Set(first.map((q) => q.prompt.toLowerCase())));
    expect(second.length).toBeGreaterThan(0);
    for (const q of second) expect(first.map((x) => x.prompt)).not.toContain(q.prompt);
  });
});
