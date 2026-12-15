import { describe, expect, it, vi } from "vitest";

vi.mock("../db.js", () => ({ prisma: {} }));
vi.mock("./mail.js", () => ({ sendMail: vi.fn() }));
vi.mock("./queue.js", () => ({ registerInline: vi.fn() }));
vi.mock("../env.js", () => ({ env: { APP_URL: "http://app.test" } }));
import { isoWeek } from "./notify.js";

describe("weekly summary dedupe key", () => {
  it("gives the whole Monday-to-Sunday week one key, in India time", () => {
    expect(isoWeek(new Date("2026-12-14T00:00:00+05:30"))).toBe("2026-W51"); // Monday
    expect(isoWeek(new Date("2026-12-20T18:00:00+05:30"))).toBe("2026-W51"); // Sunday, when the job runs
    expect(isoWeek(new Date("2026-12-21T00:30:00+05:30"))).toBe("2026-W52"); // Monday just after midnight IST (still Sunday in UTC)
  });

  it("puts the days around New Year in the right ISO year", () => {
    expect(isoWeek(new Date("2027-01-01T12:00:00+05:30"))).toBe("2026-W53"); // Friday 1 Jan 2027 belongs to 2026's last week
    expect(isoWeek(new Date("2025-12-29T12:00:00+05:30"))).toBe("2026-W01"); // Monday 29 Dec 2025 starts 2026's first week
  });
});
