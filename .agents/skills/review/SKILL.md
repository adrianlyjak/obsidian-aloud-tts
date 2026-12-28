---
name: review
description: 'Review a branch or PR against REVIEW.md before opening or merging a PR.'
argument-hint: '[target] [--fix]'
---

# Review

Review a change against [REVIEW.md](../../../REVIEW.md) and [AGENTS.md](../../../AGENTS.md) before opening or merging a PR. The goal is to catch real product, security, lifecycle, and bloat issues while keeping the diff smaller or flat.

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
   - The full diff, plus surrounding files and callers so every finding rests on real code rather than diff-only guesses.

### 2. Review Against `REVIEW.md`

Audit the diff and surrounding callers against every section in `REVIEW.md`. Look for real bugs, security risks, UX friction, lifecycle leaks, and unnecessary code, tests, or copy.

### 3. Avoid Reviewer Failure Modes

- **Do not bloat the diff.** Never recommend defensive guards or 50-line mock tests for contrived scenarios that do not happen in real Obsidian or web usage. Every proposed addition must name a realistic trigger and consequence.
- **Cut before adding.** Prefer simplifying or deleting code, tests, or copy over layering on checks and caveats.
- **Skip pedantry.** Passing a clean diff is a win. Do not file style preferences or minor nits.

## Output

Start with the baseline `git diff --stat` summary (code, tests, docs).

If no real issues or cuts remain, report `PASS` and note any behavior that still needs live verification via `local-qa`.

Otherwise, list numbered findings with:
- Severity: `blocker`, `major`, or `cut`
- Exact `file:line`
- Realistic trigger and consequence (or what makes the code, test, or copy unnecessary)
- Smallest concrete fix

## Fix Mode (`--fix`)

When `--fix` is requested:
1. Apply only the `blocker`, `major`, and `cut` items you verified against the codebase.
2. Re-check `git diff --stat` to confirm the diff got smaller, flatter, or stayed tightly bounded to real fixes.
3. Run `pnpm lint && pnpm format:check && pnpm test && pnpm build`.
4. Report what changed, what was cut, and whether live `local-qa` is still needed.
