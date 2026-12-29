import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  globalIgnores([
    "node_modules",
    "**/dist",
    "**/coverage",
    "docs",
    "thoughts",
    ".worktree",
    "playwright-report",
    "test-results",
    "packages/obsidian/main.js",
    "packages/obsidian/esbuild.config.mjs",
    "packages/web/vite.config.js",
    "packages/web/vite.config.ts",
    "__mocks__/obsidian.ts",
    "src/types/global.d.ts",
    "version-bump.mjs",
  ]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.*"],
        },
      },
    },
  },
  // Relax only unsafe-* inference noise on JSON/mock boundaries while keeping
  // Obsidian's security, API compatibility, directive, timer, and promise rules active.
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          args: "none",
          caughtErrors: "all",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/unbound-method": "off",
    },
  },
  // Test files legitimately mock Obsidian globals, use `any` for partial mocks,
  // and import devDependencies like vitest.
  {
    files: ["**/*.test.{ts,tsx}", "**/test-utils.ts", "test-setup.ts"],
    rules: {
      "@typescript-eslint/no-base-to-string": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "import/no-extraneous-dependencies": "off",
      "no-restricted-globals": "off",
      "obsidianmd/prefer-active-doc": "off",
      "obsidianmd/prefer-create-el": "off",
      "obsidianmd/prefer-window-timers": "off",
    },
  },
  // Platform-agnostic libraries, web demo, and Playwright harness cannot use
  // Obsidian-only host APIs (requestUrl, App#loadLocalStorage, createEl).
  {
    files: [
      "packages/open-tts/**/*.{ts,tsx}",
      "packages/ui/**/*.{ts,tsx}",
      "packages/web/**/*.{ts,tsx}",
      "e2e/**/*.ts",
      "playwright.config.ts",
      "vitest.config.ts",
    ],
    rules: {
      "no-restricted-globals": "off",
      "obsidianmd/prefer-active-doc": "off",
      "obsidianmd/prefer-create-el": "off",
    },
  },
]);
