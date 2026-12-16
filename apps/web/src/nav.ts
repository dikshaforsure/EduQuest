import type { Me } from "./types";

export type NavKey =
  | "dashboard" | "school" | "people" | "traces"
  | "assignments" | "games" | "documents" | "copilot" | "questions" | "insights" | "quality" | "ask"
  | "myAssignments" | "myProgress" | "coach" | "children" | "feedback";

export const NAV: Record<Me["role"], [string, NavKey][]> = {
  ADMIN: [
    ["/admin", "dashboard"],
    ["/admin/school", "school"],
    ["/admin/people", "people"],
    ["/admin/traces", "traces"],
    ["/admin/feedback", "feedback"],
  ],
  TEACHER: [
    ["/teacher/assignments", "assignments"],
    ["/teacher/games", "games"],
    ["/teacher/documents", "documents"],
    ["/teacher/copilot", "copilot"],
    ["/teacher/questions", "questions"],
    ["/teacher/insights", "insights"],
    ["/teacher/quality", "quality"],
    ["/ask", "ask"],
  ],
  STUDENT: [
    ["/student", "myAssignments"],
    ["/student/progress", "myProgress"],
    ["/student/coach", "coach"],
    ["/ask", "ask"],
  ],
  PARENT: [["/parent", "children"]],
};

/** The sidebar links for a user. Ask and the coach are hidden from students when the school turns student AI off (Phase 3.5). */
export const navFor = (me: Pick<Me, "role" | "studentAi">) =>
  NAV[me.role].filter(([, key]) => me.role !== "STUDENT" || me.studentAi || (key !== "ask" && key !== "coach"));
