import { defineConfig } from "vitest/config";

// Unit tests: fast, no database. Integration tests have their own config (vitest.integration.config.ts).
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
  },
});
