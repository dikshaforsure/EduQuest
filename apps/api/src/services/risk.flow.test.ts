import { beforeEach, describe, expect, it, vi } from "vitest";

const DAY = 86_400_000;
const start = new Date("2026-01-01T09:00:00Z");
const at = (d: number) => new Date(start.getTime() + d * DAY);
const now = at(60);

vi.mock("../db.js", () => ({
  prisma: {
    user: { findMany: vi.fn(async () => [{ id: "a", name: "Asha" }, { id: "b", name: "Bala" }]) },
    assignment: {
      findMany: vi.fn(async () => [
        { id: "q1", createdAt: start, dueAt: at(20), completions: [{ studentId: "a", completedAt: at(19) }, { studentId: "b", completedAt: at(18) }] },
        { id: "q2", createdAt: at(21), dueAt: at(40), completions: [{ studentId: "a", completedAt: at(39) }] },
      ]),
    },
    quizAttempt: {
      findMany: vi.fn(async () => [
        { studentId: "a", assignmentId: "q1", score: 8, total: 10, createdAt: at(19) },
        { studentId: "b", assignmentId: "q1", score: 6, total: 10, createdAt: at(18) },
        { studentId: "a", assignmentId: "q2", score: 9, total: 10, createdAt: at(39) },
        { studentId: "a", assignmentId: null, score: 7, total: 10, createdAt: at(58) },
      ]),
    },
    aiTrace: { findMany: vi.fn(async () => []) },
  },
}));
const predictRisk = vi.fn();
vi.mock("./ml.js", () => ({ predictRisk: (...a: unknown[]) => predictRisk(...a) }));
const { classAttention } = await import("./risk.js");

describe("classAttention", () => {
  beforeEach(() => predictRisk.mockReset());

  it("sends day-numbered activity and words the model's reasons", async () => {
    predictRisk.mockResolvedValue({
      model: "xgb",
      students: [
        { id: "a", score: 0.2, flagged: false, reasons: [] },
        { id: "b", score: 0.9, flagged: true, reasons: [{ feature: "missed_rate", value: 0.5, contribution: 1.2 }, { feature: "days_since_last_activity", value: 42, contribution: 0.9 }] },
      ],
    });
    const r = await classAttention("c1", now);
    const sent = predictRisk.mock.calls[0][0];
    expect(sent[1]).toMatchObject({ id: "b", today: 60, active_days: [18], due: [{ due_day: 20, submitted_day: 18, score: 60 }, { due_day: 40, submitted_day: null, score: null }] });
    expect(sent[0].active_days).toEqual([19, 39, 58]);
    expect(r).toEqual({ engine: "ml", assignments: 2, students: [{ id: "b", name: "Bala", reasons: [{ code: "missedWork", values: { missed: 1, total: 2 } }, { code: "inactiveDays", values: { days: 42 } }] }] });
  });

  it("falls back to the rules when the ML service is unavailable", async () => {
    predictRisk.mockResolvedValue(null);
    const r = await classAttention("c1", now);
    expect(r.engine).toBe("rules");
    expect(r.students.map((s) => s.name)).toEqual(["Bala"]);
    expect(r.students[0].reasons).toEqual([{ code: "inactiveDays", values: { days: 42 } }, { code: "missedWork", values: { missed: 1, total: 2 } }]);
  });
});
