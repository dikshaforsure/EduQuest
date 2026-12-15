import { describe, expect, it, vi } from "vitest";

vi.mock("../env.js", () => ({ env: { APP_URL: "http://app.test" } }));
import { dueEmail, weeklyEmail } from "./emails.js";
import type { WeeklySummary } from "./summary.js";

const week = (over: Partial<WeeklySummary> = {}): WeeklySummary => ({
  student: { id: "s1", name: "Kavya", className: "7-A" },
  from: "2026-12-08T00:00:00.000Z",
  to: "2026-12-15T00:00:00.000Z",
  activeDays: 4,
  quizzes: { count: 1, averagePct: 80 },
  completedThisWeek: 2,
  overdue: [],
  upcoming: [{ title: "Acids game", dueAt: "2026-12-18T18:29:00.000Z" }],
  chapters: [
    { subject: "Science", chapter: "Acids", pKnown: 0.97, mastered: true },
    { subject: "Science", chapter: "Circuits", pKnown: 0.42, mastered: false },
  ],
  ...over,
});

describe("parent emails", () => {
  it("escapes names and titles that people typed", () => {
    const m = dueEmail("en", "<b>Ravi</b>", `Quiz "1" & <script>`, "2026-12-18T18:29:00.000Z");
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;b&gt;Ravi&lt;/b&gt;");
    expect(m.html).toContain("&amp; &lt;script&gt;");
    expect(m.text).toContain("<b>Ravi</b>"); // plain text needs no escaping
    expect(m.html).toContain('href="http://app.test/parent"');
  });

  it("writes the reminder in the parent's language", () => {
    expect(dueEmail("en", "Kavya", "Acids game", "2026-12-18T18:29:00.000Z").subject).toBe('Reminder: Kavya has "Acids game" due soon');
    const ta = dueEmail("ta", "Kavya", "Acids game", "2026-12-18T18:29:00.000Z");
    expect(ta.subject).toContain("நினைவூட்டல்");
    expect(ta.text).toMatch(/டிசம்பர்/); // the date is in Tamil too
  });

  it("splits chapters into mastered and still practising, and skips empty sections", () => {
    const m = weeklyEmail("en", [week()]);
    expect(m.text).toContain("Chapters mastered:\n  - Science: Acids");
    expect(m.text).toContain("Still practising:\n  - Science: Circuits (42%)");
    expect(m.text).toContain("1 quiz taken, average score 80%");
    expect(m.text).not.toContain("Overdue");
  });

  it("covers every linked child in one email", () => {
    const m = weeklyEmail("en", [week(), week({ student: { id: "s2", name: "Arun", className: "9-B" }, quizzes: { count: 0, averagePct: null } })]);
    expect(m.text).toContain("Kavya");
    expect(m.text).toContain("Arun");
    expect(m.text).toContain("No quizzes taken this week");
  });
});
