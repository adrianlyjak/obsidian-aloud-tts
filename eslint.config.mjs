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
  // Keep Obsidian's blocking security, API compatibility, and directive rules
  // at error severity while relaxing strict type-checked rules that the
  // Obsidian directory scanner does not fail builds on.
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/await-thenable": "off",
      "@typescript-eslint/no-base-to-string": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          args: "none",
          caughtErrors: "none",
          destructuredArrayIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/prefer-promise-reject-errors": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "@typescript-eslint/unbound-method": "off",
      "obsidianmd/no-misused-promises": "off",
    },
  },
  // Platform-agnostic libraries, web demo, and test harnesses legitimately use
  // standard Web APIs (fetch, localStorage, document.createElement, timers).
  {
    files: [
      "packages/open-tts/**/*.{ts,tsx}",
      "packages/ui/**/*.{ts,tsx}",
      "packages/web/**/*.{ts,tsx}",
      "e2e/**/*.ts",
      "*.ts",
    ],
    rules: {
      "import/no-extraneous-dependencies": "off",
      "no-alert": "off",
      "no-restricted-globals": "off",
      "obsidianmd/prefer-active-doc": "off",
      "obsidianmd/prefer-create-el": "off",
      "obsidianmd/prefer-window-timers": "off",
    },
  },
  {
    files: ["package.json"],
    rules: {
      "depend/ban-dependencies": "warn",
    },
  },
]);
