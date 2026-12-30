// Testerna i tests/<niva>/ som *.test.ts (R9 punkt 4) med gränserna per test i R9 punkt 5.
// Den totala gränsen per körning sätter Makefile med scripts/tidsgrans.py.
import { defineConfig } from "vitest/config";

// Cacherna ligger i projektet och inte i node_modules, som provens kopior av projektet delar genom
// en länk (R9 punkt 10). Vitest skriver testernas resultat i cacheDir och de omvandlade modulerna i
// fsModuleCachePath.
export default defineConfig({
  cacheDir: ".vitest",
  test: {
    fsModuleCachePath: ".vitest/moduler",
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
