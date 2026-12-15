import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    env: {
      // Test-only secret for sealed sessions; never used outside tests.
      SESSION_SECRET: "test-only-session-secret-do-not-use-in-production-0123456789",
    },
  },
});
