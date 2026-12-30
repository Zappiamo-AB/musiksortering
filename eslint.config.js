// Lint för TypeScript med reglerna som läser typerna (R9 punkt 3, constitution III).
// `make lint` kör ESLint med --max-warnings 0, så en varning fäller kontrollen.
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: [".tackning/", ".vitest/", "coverage/"] },
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
);
