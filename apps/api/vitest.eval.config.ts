import { defineConfig } from "vitest/config";

/** AI evaluation suite (Phase 3.2): `npm run eval:ai -w apps/api`. Needs Docker (or TEST_DATABASE_URL). */
export default defineConfig({
  test: {
    include: ["test/eval/**/*.eval.test.ts"],
    globalSetup: ["test/integration/global-setup.ts"],
    setupFiles: ["test/eval/env.ts"],
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 900_000,
  },
});
