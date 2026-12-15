import { defineConfig } from "vitest/config";

// Unit tests for the web app. The browser tests in e2e/ run with Playwright instead.
export default defineConfig({
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
