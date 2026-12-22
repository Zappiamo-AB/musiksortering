// Testerna i tests/<niva>/ som *.test.ts (R9 punkt 4) med gränserna per test i R9 punkt 5.
// Den totala gränsen per körning sätter Makefile med scripts/tidsgrans.py.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 5_000,
    hookTimeout: 10_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["lcov", "text-summary"],
    },
  },
});
