General guidance:
- Tooling and package manager: use npm (`npm ci` / `npm install`). Docs under `docs/` maintain their own `package-lock.json` (`npm --prefix docs ci`).
- Linting and formatting: run `npm run lint` (eslint). Format with `npm run format:write` (prettier). Pre-commit checks staged `main.ts` and `src/**/*.{ts,tsx}` with prettier --check, eslint, and typecheck.
- Type checking and builds: `npm run typecheck` must pass; `npm run build` runs typecheck then bundles `main.js` via `esbuild.config.mjs`. For tandem local development against a sibling `../open-tts` checkout, run `npm run dev:local` or `OPEN_TTS_LOCAL=../open-tts npm test`.
- Tests: run `npm run test` (vitest run). Tests use jsdom and extend `expect` with `@testing-library/jest-dom` via `__mocks__/test-setup.ts`. Prefer mocking only fetch/IO boundaries; keep tests small and typed. We want high coverage, fast tests, but balance with minimal tests and minimal mocking to make the tests easy to maintain.
- Code style: always type function arguments and return values; avoid `any`. Prefer descriptive names and early returns. Keep comments minimal and purposeful.
- UI/tests: use Testing Library patterns; avoid relying on implementation details. Clean DOM state is handled in `__mocks__/test-setup.ts`.
- Pre-PR review: read [REVIEW.md](REVIEW.md) and run the repo `review` skill (`.agents/skills/review/SKILL.md`) against your branch diff before opening a PR.
- UI design and styling: read the repo `design` skill (`.agents/skills/design/SKILL.md`) before designing or changing UI components, CSS, settings, or animations, and verify desktop and mobile pixels with `local-qa`.
- Releases and dependency updates: trigger `.github/workflows/update-open-tts.yml` with a published `open-tts` version to open a verified bump PR, and trigger `.github/workflows/version-bump.yml` (`patch`, `minor`, `major`, `rc`, `release`, or `specified`) to bump versions, tag, attest, and publish a GitHub Release.

Detailed documentation index:
- [overall-structure.md](architecture-docs/overall-structure.md) explains the high level design of the audio system, and its integration with Obsidian.
- [audio-player.md](architecture-docs/audio-player.md) explains in detail the state machine and flow of the audio player.
- [adding-a-provider.md](architecture-docs/adding-a-provider.md) explains how to add a new TTS provider to the audio system.

## Styling Guidance

Use "Title Case" for headings. Within the settings section, use full sentence descriptions with periods.