import { defineConfig } from "vitest/config";
import path from "path";

const localOpenTts = process.env.OPEN_TTS_LOCAL
  ? path.resolve(__dirname, process.env.OPEN_TTS_LOCAL)
  : undefined;

const localAliases = localOpenTts
  ? [
      {
        find: /^open-tts\/browser$/,
        replacement: path.join(localOpenTts, "src/browser/index.ts"),
      },
      {
        find: /^open-tts\/ui$/,
        replacement: path.join(localOpenTts, "ui/index.ts"),
      },
      {
        find: /^open-tts\/testing$/,
        replacement: path.join(localOpenTts, "src/test-utils.ts"),
      },
      {
        find: /^open-tts$/,
        replacement: path.join(localOpenTts, "src/index.ts"),
      },
    ]
  : [];

export default defineConfig({
  root: __dirname,
  resolve: {
    alias: [
      {
        find: /^obsidian$/,
        replacement: path.resolve(__dirname, "__mocks__/obsidian.ts"),
      },
      ...localAliases,
    ],
    dedupe: ["react", "react-dom", "mobx", "mobx-react-lite"],
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./__mocks__/test-setup.ts"],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      include: ["src/**/*"],
    },
  },
});
