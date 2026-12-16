import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e/env";

/** The shell's variables (PATH and friends), minus anything that would point the API at real services. */
const inherited = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      (e): e is [string, string] => e[1] !== undefined && !/^((APP_)?DATABASE_URL|REDIS_URL|S3_|SMTP_URL|ANTHROPIC|GEMINI|ML_SERVICE|OTEL_|SENTRY)/.test(e[0]),
    ),
  );

/**
 * End-to-end tests (Phase 3.1): a real browser against the real API and web app, one flow per role.
 * They use their own database (eduquest_e2e), API port (4100) and web port (5174), so they never
 * touch your dev data. Run: npm run e2e -w apps/web (needs `npm run db:up`).
 */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: E2E.webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node --import tsx src/index.ts",
      cwd: "../api",
      url: `${E2E.apiUrl}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { ...inherited(), ...E2E.apiEnv },
    },
    {
      command: `npx vite --port ${E2E.webPort} --strictPort`,
      url: E2E.webUrl,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { API_PROXY: E2E.apiUrl },
    },
  ],
});
