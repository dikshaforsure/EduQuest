import { describe, expect, it, vi } from "vitest";

vi.mock("../db.js", () => ({ prisma: {} }));
vi.mock("../env.js", () => ({ env: {}, isProd: false }));
const { finalize } = await import("./coach.js");

describe("coach plan validation", () => {
  it("keeps only ids and citations that tools returned in this run", () => {
    const st = {
      student: {} as never,
      grade: 7,
      sources: new Map([[1, { chunkId: "c1", documentTitle: "Notes", page: 3 }]]),
      games: new Map([["g1", { id: "g1", title: "Acids game" } as never]]),
      quizzes: new Map([["q1", { quizId: "q1", title: "[Practice] Acids", practice: true }]]),
      practiceByChapter: new Map(),
    };
    const r = finalize(
      st,
      {
        summary: "Plan",
        days: [
          {
            day: "Day 1",
            focus: "Acids",
            tasks: [
              { kind: "game", title: "real game", refId: "g1" },
              { kind: "game", title: "invented game", refId: "g999" },
              { kind: "quiz", title: "game id used as a quiz", refId: "g1" },
              { kind: "quiz", title: "real quiz", refId: "q1" },
            ],
          },
        ],
        citations: [1, 1, 7],
      },
      [],
      "gemini",
    );
    expect(r.plan.days[0].tasks.map((t) => t.refId)).toEqual(["g1", undefined, undefined, "q1"]);
    expect(r.citations).toEqual([{ sourceId: 1, chunkId: "c1", documentTitle: "Notes", page: 3 }]);
    expect(r.games.map((g) => g.id)).toEqual(["g1"]);
    expect(r.quizzes.map((q) => q.quizId)).toEqual(["q1"]);
  });
});
