import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** One place for the end-to-end settings, shared by the config, the setup and the tests. */
const dbUrl =
  process.env.E2E_DATABASE_URL ?? "postgresql://eduquest:eduquest@localhost:55492/eduquest_e2e?schema=public";
// The API's own role, which row-level security applies to. Roles belong to the whole Postgres server,
// so locally this uses the same password as the dev database (apps/api/.env.example).
const appDbUrl = (() => {
  if (process.env.E2E_APP_DATABASE_URL) return process.env.E2E_APP_DATABASE_URL;
  const u = new URL(dbUrl);
  u.username = "eduquest_app";
  u.password = "eduquest_app_dev";
  return u.href;
})();
const apiPort = 4100;
const webPort = 5174;

export const E2E = {
  dbUrl,
  appDbUrl,
  apiPort,
  webPort,
  apiUrl: `http://localhost:${apiPort}`,
  webUrl: `http://localhost:${webPort}`,
  password: "e2e-Pass-2026",
  apiEnv: {
    DATABASE_URL: dbUrl,
    APP_DATABASE_URL: appDbUrl,
    JWT_SECRET: "e2e-secret-that-is-at-least-32-characters",
    PORT: String(apiPort),
    WEB_ORIGIN: `http://localhost:${webPort}`,
    APP_URL: `http://localhost:${webPort}`,
    UPLOAD_DIR: mkdtempSync(path.join(os.tmpdir(), "eduquest-e2e-")),
    LOG_LEVEL: "warn",
    // The suite signs in more than 20 times from one machine in 15 minutes.
    LOGIN_RATE_LIMIT: "200",
    NODE_ENV: "test",
  } as Record<string, string>,
};
