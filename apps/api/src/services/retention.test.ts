import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../db.js", () => ({ prisma: {} }));
vi.mock("../env.js", () => ({ env: {} }));
const { RETENTION_DAYS } = await import("./retention.js");

// The periods are promised in three places: the code, the notice users accept, and docs/PRIVACY.md.
// This fails if one is changed without the others.
const root = path.resolve(__dirname, "../../../..");
const notice = readFileSync(path.join(root, "apps/web/src/i18n/en.ts"), "utf8");
const doc = readFileSync(path.join(root, "docs/PRIVACY.md"), "utf8");

describe("retention periods match what users are told", () => {
  it("the privacy notice states the AI log, cache and notification periods", () => {
    expect(notice).toContain(`their answers: ${RETENTION_DAYS.aiTraces} days`);
    expect(notice).toContain(`Saved AI answers: ${RETENTION_DAYS.answerCache} days`);
    expect(notice).toContain(`Notifications: ${RETENTION_DAYS.notifications} days`);
  });

  it("docs/PRIVACY.md states every period", () => {
    expect(doc).toContain(`the school's setting, ${RETENTION_DAYS.aiTraces} days by default`);
    expect(doc).toMatch(new RegExp(`Cached AI answers.*\\| ${RETENTION_DAYS.answerCache} days`));
    expect(doc).toMatch(new RegExp(`Notifications \\| ${RETENTION_DAYS.notifications} days`));
    expect(doc).toMatch(new RegExp(`AiUsage.*\\| ${RETENTION_DAYS.aiUsage} days`));
    expect(doc).toMatch(new RegExp(`Feedback marked done \\| ${RETENTION_DAYS.doneFeedback} days`));
  });

  it("the default AI log period matches the database default", () => {
    const schema = readFileSync(path.join(root, "apps/api/prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(new RegExp(`aiLogDays\\s+Int\\s+@default\\(${RETENTION_DAYS.aiTraces}\\)`));
  });
});
