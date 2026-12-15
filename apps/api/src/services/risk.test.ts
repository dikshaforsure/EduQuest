import { describe, expect, it, vi } from "vitest";

vi.mock("../db.js", () => ({ prisma: {} }));
vi.mock("./ml.js", () => ({ predictRisk: vi.fn() }));
const { explain, facts, ruleFlag } = await import("./risk.js");

describe("attention facts and wording", () => {
  // Day 60. Assignments due on days 10 (never done), 20 (done 2 days late), 50 (due 10 days ago, done on 58: too late).
  const due = [
    { due_day: 10, submitted_day: null, score: null },
    { due_day: 20, submitted_day: 22, score: 80 },
    { due_day: 50, submitted_day: 58, score: 40 },
    { due_day: 70, submitted_day: null, score: null },
  ];
  const f = facts(60, [22, 40, 58], due);

  it("counts missed and late work with the same 7-day grace as the model", () => {
    expect(f).toMatchObject({ dueSoFar: 3, missed: 2, late: 1, gap: 2, active14: 1, activePrev14: 1, dueNext14: 1 });
    expect(f.scores).toEqual([80, 40]);
  });

  it("ignores work handed in after the day it is computed for", () => {
    expect(facts(55, [22], due)).toMatchObject({ dueSoFar: 3, missed: 1, late: 1 }); // day-50 work is still within its grace
  });

  it("turns features into reasons with numbers from the facts", () => {
    expect(explain("missed_rate", f)).toEqual({ code: "missedWork", values: { missed: 2, total: 3 } });
    expect(explain("score_trend", f)).toEqual({ code: "scoresDropping", values: { latest: 40, before: 80 } });
    expect(explain("days_since_last_activity", f)).toEqual({ code: "inactiveDays", values: { days: 2 } });
    expect(explain("days_into_course", f)).toBeNull();
  });

  it("rules flag long silence or half the work missed", () => {
    expect(ruleFlag(f)).toBe(true); // 2 of 3 missed
    expect(ruleFlag(facts(60, [59], [{ due_day: 10, submitted_day: 9, score: 90 }]))).toBe(false);
    expect(ruleFlag(facts(60, [], []))).toBe(true); // never active
  });
});
