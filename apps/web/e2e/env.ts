import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** One place for the end-to-end settings, shared by the config, the setup and the tests. */
const dbUrl =
  process.env.E2E_DATABASE_URL ?? "postgresql://eduquest:eduquest@localhost:55492/eduquest_e2e?schema=public";
const apiPort = 4100;
const webPort = 5174;

export const E2E = {
  dbUrl,
  apiPort,
  webPort,
  apiUrl: `http://localhost:${apiPort}`,
  webUrl: `http://localhost:${webPort}`,
  password: "e2e-Pass-2026",
  apiEnv: {
    DATABASE_URL: dbUrl,
    JWT_SECRET: "e2e-secret-that-is-at-least-32-characters",
    PORT: String(apiPort),
    WEB_ORIGIN: `http://localhost:${webPort}`,
    APP_URL: `http://localhost:${webPort}`,
    UPLOAD_DIR: mkdtempSync(path.join(os.tmpdir(), "eduquest-e2e-")),
    LOG_LEVEL: "warn",
    NODE_ENV: "test",
  } as Record<string, string>,
};
