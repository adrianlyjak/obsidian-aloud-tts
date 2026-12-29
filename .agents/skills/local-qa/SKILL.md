---
name: local-qa
description: 'Plan and run auditable local Obsidian QA (desktop and mobile) for Aloud.'
argument-hint: '[--confirm] [--interview] <scope>'
---

# Local QA

Run product-minded local QA against the real Obsidian desktop and emulated mobile app, then write an auditable local report. The goal is to exercise flows too bespoke for unit tests and judge whether the user experience is good enough, not to prove that functions return expected values. (Standalone web harness QA lives in `adrianlyjak/open-tts`.)

$ARGUMENTS

## Boundary

Use this when:
- The user asks for local QA, manual QA, Obsidian QA, visual review, or taste testing.
- The changed surface is user-facing and unit tests do not answer whether the flow feels right.
- Evidence matters: screenshots, videos, traces, console output, network requests, exact setup, and notes a reviewer can audit later.

Do not use this when:
- The task is to add or fix automated tests (`pnpm run test`).
- The task is only code review (`review`).
- The task is production incident triage.

## Arguments

```text
local-qa [--confirm] [--interview] <scope>
```

This is shorthand, not a parser. Read intent.

- `scope` is the change, branch, PR, feature, or flow to QA. Default to the current branch diff.
- `--confirm` drafts the matrix and waits before running. Without it, run fully automatically.
- `--interview` writes a brief for a local QA agent, folds useful feedback into the matrix, then runs. The interview is input, not a gate.

Default mode is fully automatic. Do not ask the user to approve the matrix unless they passed `--confirm`.

## Process

### 1. Inspect The Change

Read enough to understand the user-facing risk:

- `git status`, `git log <base>..HEAD`, and `git diff <base>...HEAD`.
- Changed scripts, settings definitions, styles, and `open-tts` dependency version.
- Relevant architecture docs under `architecture-docs/`.
- Existing unit coverage so QA does not duplicate what tests already answer.

Recover the product question, not just the changed files. "PDF selection playback" is not only a bridge change; it is selection behavior, command/menu affordance, playback feedback, cancellation, provider request shape, and visual state.

### 2. Build The Matrix

Keep the matrix private unless `--confirm` was passed. Use 4-8 rows. Each row must answer a product or integration question that tests do not cover well.

Good rows:
- "Does highlighted playback feedback feel responsive after starting from a PDF text selection?"
- "Does the settings tab stay readable and searchable in Obsidian settings search when switching providers?"
- "Does the command/menu affordance match what an Obsidian user would try first on desktop and phone?"
- "Does the error state tell the user what to fix when a real provider request fails?"

Bad rows:
- "The command runs."
- "The component renders."
- "The request has key X." That belongs in automated tests unless the visible UX around the request is what matters.

### 3. Run Real QA

Prefer real provider requests when runtime environment variables or `test-plugin` vault settings are available. Never read `.env` or `data.json` directly or print/store secret values. If credentials are missing, mark that row blocked and continue with rows that do not need them.

Use mocks only when the row is explicitly about local UI mechanics and a live provider would add noise, cost, or nondeterminism without changing the product judgment.

Setup and execution:
- Build the plugin with `pnpm run build` (or `OPEN_TTS_LOCAL=../open-tts node esbuild.config.mjs production` when testing tandem `open-tts` changes).
- Prefer an existing Obsidian vault named `test-plugin` (for example `~/Documents/test-plugin`). Never use the user's normal notes vault unless explicitly asked.
- Copy `test-plugin` to a temporary vault directory under `~/.cache/runs/` when testing risky changes so `test-plugin` stays clean (keep mode `600` on any copied `data.json`, and never print secrets). Link `main.js`, `manifest.json`, and `styles.css` from the repo root into `.obsidian/plugins/aloud-tts/`.
- On headless Linux (Xvfb + CDP + video):
  - Pre-seed `obsidian.json` in an isolated `--user-data-dir` pointing at the temp vault and launch Obsidian in its own session group:
    ```sh
    setsid xvfb-run -a -s "-screen 0 1280x900x24" \
      env -u DBUS_SESSION_BUS_ADDRESS \
      obsidian --user-data-dir="$PROFILE" --remote-debugging-port=9222 \
      --no-sandbox --disable-gpu-sandbox --password-store=basic \
      --autoplay-policy=no-user-gesture-required >/tmp/obsidian-qa.log 2>&1 &
    OBS_PGID=$!
    ```
  - Connect Playwright over CDP (`chromium.connectOverCDP("http://127.0.0.1:9222")`), click through the first-open vault trust button if shown, and drive real commands, views, and settings interactively. Note that Obsidian 1.16+ opens desktop Settings in a separate pop-out window (`context.pages()[1]`).
  - For phone UI rows, call `window.app.emulateMobile(true)` and CDP `Emulation.setDeviceMetricsOverride({ width: 390, height: 844, deviceScaleFactor: 2, mobile: true })`, resetting `app.emulateMobile(false)` before exit.
  - Capture video with `ffmpeg` (`-f x11grab` against Xvfb's display, plus PipeWire null-sink audio capture when testing playback) and tear down with `kill -TERM -- "-$OBS_PGID"` (never `pkill -f`).

### 4. Push Back

Be willing to call the product not good enough. A QA report that only says "works" is usually useless.

Use direct notes:
- "Works, but the pause state is visually ambiguous."
- "This feels awkward: the user has to leave the PDF context to see whether playback started."
- "The error message is technically accurate but does not give the user a next action."
- "The settings layout is cramped on 390px phone widths after switching providers."

### 5. Write The Report

Write an untracked local report (for example under `.qa/<date>-<scope>.md`) with screenshots and videos alongside it. Link artifacts directly from each row with relative paths, include reproducible setup without secrets, and do not commit QA reports or add a "test plan" section to PR bodies.

## Exit Checklist

- [ ] Report written locally with screenshots/videos linked (not committed to git).
- [ ] Every finding links to evidence or says why evidence could not be captured.
- [ ] Real provider requests were used where credentials made that feasible.
- [ ] Obsidian QA used an isolated copy of `test-plugin`, leaving the main vault untouched.
- [ ] Temporary vaults, profiles, Xvfb/Obsidian processes, and audio sinks are torn down.
- [ ] Final chat reply points to the report and calls out only blocking product issues.
