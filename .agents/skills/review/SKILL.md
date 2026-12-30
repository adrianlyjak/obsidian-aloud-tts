---
name: review
description: 'Review a branch or PR against REVIEW.md before opening or merging a PR.'
argument-hint: '[target] [--fix]'
---

# Review

Review a change against [REVIEW.md](../../../REVIEW.md) and [AGENTS.md](../../../AGENTS.md) before opening or merging a PR. The goal is to catch real product, security, architecture, compatibility, lifecycle, and bloat issues while keeping the diff smaller or flat.

$ARGUMENTS

## Boundary

Use `review` when:
- A branch, PR, or uncommitted diff is ready for a pre-PR check.
- You are reviewing an external contribution against this repo's standards.

Do not use `review` when:
- You need live visual, audio, or Obsidian plugin verification. Use `local-qa`.

## Arguments

```text
review [target] [--fix]
```

This is shorthand, not a parser. Read intent.

- `target`: branch diff, PR number or URL, file path, or `uncommitted`. Default: uncommitted changes if present, otherwise `origin/main...HEAD`.
- `--fix`: apply accepted fixes, re-verify the repo checks, and report the diff size delta. Without `--fix`, review only.

## Process

### 1. Recover Context

1. Read `REVIEW.md` and `AGENTS.md` at the repo root. `REVIEW.md` is the single source of truth, so do not invent extra rules.
2. Inspect the full scope:
   - `git diff --stat <base>...HEAD` (track production code, tests, and docs separately).
   - `git log <base>..HEAD --oneline` and any linked issue or PR description for intent.
   - Surrounding files and callers so every finding rests on real code rather than diff-only guesses.

### 2. Triage Structure and Compatibility Before Reading Line-by-Line

Before inspecting individual hunks, evaluate the shape of the change from the file list and callers:

1. **Group touched files by layer:** Obsidian plugin orchestration (`src/`, `main.ts`), Obsidian UI and styles (`src/components/`, `styles.css`), `open-tts` dependency updates, tests, and docs.
2. **Check integration boundaries:** For every core or shared UI file touched by a provider or integration change, write a one-line justification. Check the diff for concrete provider imports, provider ID comparisons, or provider-specific copy outside documented registration points (`architecture-docs/adding-a-provider.md`). Ask what shared functions would need another edit if a second provider adopted the same capability tomorrow.
3. **Check ownership and choke points:** For any cross-cutting behavior (migration, validation, secret resolution, notices), list every trigger site and state mutation, and verify whether one existing choke point covers all paths without leaking into cache lookups, playback, or rendering.
4. **Trace compatibility:** For settings, storage, Obsidian API, or transport changes, trace four real scenarios against the code:
   - Existing installs upgrading from the previous release's `data.json`.
   - `data.json` syncing across devices running mixed Obsidian versions, plugin versions, or operating systems (including per-device state such as keychains).
   - Obsidian versions older than any newly used API (`minAppVersion`) and declarative vs legacy settings tabs (`getSettingDefinitions()` vs `display()`).
   - Locked, unavailable, or failing optional host services (OS keychains, clipboard, WebKit audio/WebSocket limits).
   Also check every compatibility fallback in the diff: name the released writer or sync scenario that produces it, or mark it for removal.

### 3. Audit Implementation, Tests, and Copy

Read the full diff and surrounding callers against every section in `REVIEW.md`:

- Check the normal path, failure path, cancellation, and cleanup across package and lifecycle boundaries.
- Check every new export, helper, branch, and config key for a live caller in the repo. Report unused exports or dead paths as `cut`.
- For each new or changed test, name the production change that would make it fail, check what remains real after mocks are applied, and check whether another test already covers the same failure mode.
- Check docs, comments, and settings copy for accuracy, conciseness, and absence of build narration or drive-by edits.

### 4. Avoid Reviewer Failure Modes

- **Structural and compatibility defects count even when tests pass.** Provider policy leaking into core, scattered triggers, missing compatibility paths, and fake tests can be `blocker` or `major` even when the current implementation works today. Report a structural defect once at its common cause rather than scattering separate comments across symptoms.
- **Do not bloat the diff.** Never recommend defensive guards or bulky mock tests for contrived scenarios that cannot happen in real Obsidian or web usage. Every proposed addition must name a realistic trigger and consequence.
- **Cut before adding.** Prefer simplifying or deleting code, tests, or copy over layering on checks and caveats.
- **Skip pedantry.** Passing a clean diff is a win. Do not file style preferences or minor nits.

## Output

Start with the baseline `git diff --stat` summary (code, tests, docs).

If no real issues or cuts remain, report `PASS` and note any behavior that still needs live verification via `local-qa`.

Otherwise, list numbered findings with:
- Severity: `blocker`, `major`, or `cut`
- Exact `file:line`
- Realistic trigger and consequence, compatibility impact, or misplaced ownership (or what makes the code, test, or copy unnecessary)
- Smallest concrete fix

## Fix Mode (`--fix`)

When `--fix` is requested:
1. Apply only the `blocker`, `major`, and `cut` items you verified against the codebase.
2. Re-check `git diff --stat` to confirm the diff got smaller, flatter, or stayed tightly bounded to real fixes.
3. Run `npm run lint && npm run format:check && npm run test && npm run build`.
4. Report what changed, what was cut, and whether live `local-qa` is still needed.
