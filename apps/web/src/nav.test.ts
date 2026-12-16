import { describe, expect, it } from "vitest";
import { navFor } from "./nav";

const keys = (me: Parameters<typeof navFor>[0]) => navFor(me).map(([, k]) => k);

describe("sidebar links", () => {
  it("students see Ask and the coach when their school allows student AI", () => {
    expect(keys({ role: "STUDENT", studentAi: true })).toEqual(["myAssignments", "myProgress", "coach", "ask"]);
  });

  it("students lose only Ask and the coach when it is off", () => {
    expect(keys({ role: "STUDENT", studentAi: false })).toEqual(["myAssignments", "myProgress"]);
  });

  it("teachers keep Ask either way, and admins get the feedback page", () => {
    expect(keys({ role: "TEACHER", studentAi: false })).toContain("ask");
    expect(keys({ role: "ADMIN", studentAi: false })).toContain("feedback");
  });
});
