import { describe, expect, it } from "vitest";

process.env.DATABASE_URL ??= "postgresql://u:p@localhost:5432/db";
process.env.JWT_SECRET ??= "x".repeat(40);
const { productionProblems } = await import("./env.js");

const good = {
  DATABASE_URL: "postgresql://owner:pw@db:5432/eduquest",
  APP_DATABASE_URL: "postgresql://eduquest_app:pw@db:5432/eduquest",
  JWT_SECRET: "q7Vb3K9mZt2Rw8YxP4nLs6Hc1Dj5Fg0Aa2Bb3Cc4",
  WEB_ORIGIN: "https://eduquest.school.in",
  APP_URL: "https://eduquest.school.in",
  S3_BUCKET: "eduquest-files",
  S3_SECRET_KEY: "r2-generated-key-123",
  LOGIN_RATE_LIMIT: 20,
} as Parameters<typeof productionProblems>[0];

describe("productionProblems", () => {
  it("passes a proper production config", () => {
    expect(productionProblems(good)).toEqual([]);
  });

  it.each([
    [{ JWT_SECRET: "change-me-to-a-long-random-string-please" }, /JWT_SECRET/],
    [{ APP_DATABASE_URL: undefined }, /APP_DATABASE_URL/],
    [{ WEB_ORIGIN: "http://eduquest.school.in" }, /WEB_ORIGIN/],
    [{ S3_SECRET_KEY: "eduquest-secret" }, /S3_SECRET_KEY/],
    [{ ML_SERVICE_URL: "http://ml:8000", ML_SERVICE_TOKEN: undefined }, /ML_SERVICE_TOKEN/],
    [{ LOGIN_RATE_LIMIT: 200 }, /LOGIN_RATE_LIMIT/],
  ])("flags %j", (change, problem) => {
    const p = productionProblems({ ...good, ...change } as typeof good);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(problem);
  });

  it("never puts a secret's value in the message", () => {
    const secret = "dev-secret-that-is-long-enough-to-pass-zod";
    expect(productionProblems({ ...good, JWT_SECRET: secret }).join(" ")).not.toContain(secret);
  });
});
