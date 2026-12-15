import { defineConfig } from "vitest/config";

/**
 * Integration tests (Phase 3.1): the real Express app over HTTP (Supertest) against a real
 * Postgres + pgvector started by Testcontainers. Needs Docker. Run: npm run test:integration -w apps/api
 */
export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    globalSetup: ["test/integration/global-setup.ts"],
    setupFiles: ["test/integration/env.ts"],
    // One database for all files, so files run one after another; each file starts from an empty one.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
