# Review Guidelines

Aloud is an open-source Obsidian text-to-speech plugin that handles user API keys and runs across Obsidian desktop and mobile. Reviews should keep changes small, secure, compatible across Obsidian versions and devices, fluid to use, and faithful to the repo's architecture. (Platform-agnostic TTS engine, providers, shared React UI, and web harness changes live in [adrianlyjak/open-tts](https://github.com/adrianlyjak/open-tts) with its own `REVIEW.md`.)

## Product and UX

- **Pure TTS scope.** Keep features focused on reading notes and PDFs aloud, playback controls, highlighting, audio export, and TTS providers. Reject agentic workflows, chat or summarization features, and general LLM tooling.
- **Fluid, low-friction UX.** Starting, pausing, resuming, seeking, and switching notes or PDFs should take minimal clicks and feel immediate. Flag anything that causes scroll jumps, dismissed menus, extra confirmation steps, or ambiguous loading, playing, or paused states.
- **Simple defaults, power-user depth.** Out of the box, a user should only need an API key to listen. Keep advanced options (custom endpoints, audio formats, voice instructions, cache location, chunking) in provider or advanced settings rather than the player toolbar or default flow.
- **Minimal, Obsidian-native chrome.** Use Obsidian CSS variables, native icons, status bar items, menus, and mobile sheets. Stay out of the way when idle.

## Security and Credentials

- **Keep secrets local and dark.** Never log, print, expose in notices or error UI, or include API keys or AWS credentials in cache keys, hashes, or filenames.
- **Scope credential egress.** Send credentials only to the user's configured provider endpoint. Check custom base URLs, shared HTTP clients, and redirects for credential leakage. Never send note text or keys to third-party proxies or analytics.
- **Honor cancellation.** Pass `AbortSignal` through HTTP and WebSocket calls and close sockets on abort so cancelled playback stops spending user credits.
- **Prevent unsafe DOM injection.** Do not render unsanitized HTML from note text, PDF text, or API error responses, and do not inject `<style>` or `<script>` elements dynamically; put styles in `styles.css` without `!important`.
- **Pass Obsidian automated plugin review.** Keep `eslint-plugin-obsidianmd` (`pnpm lint`) free of errors, never disable `@typescript-eslint/no-explicit-any` or other restricted lint rules, and preserve reproducible CI builds and GitHub artifact attestations in `.github/workflows/release.yml`.
- **Pin GitHub Actions and scope workflow permissions.** Pin every `uses:` reference in `.github/workflows/` to a full 40-character commit SHA with a version comment (for example, `actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4`), set top-level `permissions: {}` with `persist-credentials: false` on checkouts, keep write or OIDC attestation permissions out of jobs that run `pnpm install`, tests, or builds, and keep `open-tts.sha256` plus Sigstore attestation checks intact whenever `open-tts` changes.
- **Protect stored settings and bundle size.** Follow Obsidian's `SecretStorage` and settings persistence patterns without silently overwriting or leaking stored keys. Avoid heavy vendor SDKs when `fetch` or WebCrypto suffices, and watch `main.js` size.

## Integration Boundaries

- **Providers own provider policy.** Keep model lists, defaults, secret field definitions, validation, retirement and migration logic, request construction, error interpretation, and provider-specific notice text in the provider implementation. Core settings, cache, loader, player, plugin orchestration, and shared UI operate through `TTSModel` and `REGISTRY`.
- **Extend the existing abstraction instead of branching in core.** Registration and UI wiring legitimately name providers (such as `modelProviders`, `DEFAULT_SETTINGS`, `REGISTRY`, and the provider switch in `TTSSettingsTabComponent`, as documented in `architecture-docs/adding-a-provider.md`). Concrete provider imports, provider ID checks, and provider lookup tables in shared core behavior are blockers on first occurrence. If a second provider needed the same capability tomorrow, no shared behavior functions should need edits. Adding an optional method or field to `TTSModel` for one provider is valid polymorphism, not speculative generality.
- **One owner and separate phases.** Parse stored settings at the persistence boundary, resolve effective provider options and credentials before cache lookup and synthesis so cache identity and requests match, and keep migration or secret checks out of cache lookups, rendering, and individual UI buttons. Every trigger site for a cross-cutting behavior needs a distinct reason. Two trigger sites need justification, and three or more is a structural blocker.

## Architecture, Compatibility, and Lifecycle

- **Package boundaries.** Keep Obsidian/CodeMirror/PDF/mobile integration in this repo (`src/`, `main.ts`, `styles.css`). Platform-agnostic TTS engine, providers, shared React UI, and the web harness live in [`adrianlyjak/open-tts`](https://github.com/adrianlyjak/open-tts), consumed as a pinned release tarball (or locally via `OPEN_TTS_LOCAL=../open-tts`).
- **Upgrade and multi-device compatibility.** Trace what released versions wrote to `data.json`, how existing installs upgrade without losing keys or settings, and what happens when `data.json` syncs across devices running different Obsidian versions, plugin versions, or operating systems. Keep compatibility normalization at the persistence boundary so downstream callers work with one clean representation.
- **Host and runtime version compatibility.** Feature-detect Obsidian APIs added after `manifest.json`'s `minAppVersion` at runtime and keep `display()` working alongside `getSettingDefinitions()` for Obsidian versions older than `1.13.0`. Guard optional host or OS capabilities (such as keychains, clipboard, or WebKit audio APIs) so a locked or unavailable service degrades cleanly instead of crashing plugin load.
- **Reactivity and cleanup.** Drive UI and editor updates with MobX observables and reactions instead of `setInterval` or `setTimeout` polling loops. Dispose reactions, DOM listeners, React roots, WebSockets, object URLs, and CodeMirror extensions on unload.
- **Audio pipeline invariants.** Preserve `ChunkPlayer` epoch timeline mapping, `AudioSink` buffer eviction, and `TTSErrorInfo` error handling. Prevent stale async work from updating playback after cancellation or track changes, surface actionable errors, and do not mark permanent auth or billing errors (such as `401` or `insufficient_quota`) as retryable.
- **Platform parity.** Identify which Obsidian platforms and views share the changed path across desktop, mobile/iOS (native phone chrome, bottom sheets, WebKit audio and WebSocket quirks), Live Preview (including nested editors like table cells), Reading View, and PDF views. Call out platform assumptions and any consequential behavior that remains unverified.

## Lean Diffs and Tidiness

- **No dead code.** Every new export, branch, parameter, flag, and config key must have a live caller or reader in the repo. When a design moves from A to B to C during a PR, migrate callers and ship only C.
- **Require evidence for compatibility branches.** Support shapes that a released version persisted, a mixed-device sync can produce, or a public contract guarantees. If you cannot name the released version, writer, or sync scenario that produces a shape, delete the branch. Do not add shims for hand-edited JSON or abandoned drafts.
- **No scaffolding or speculative machinery.** Remove one-use wrappers, temporary adapters, investigation leftovers, comments narrating how the change was built, and new hooks or fallback paths without a concrete user failure scenario.
- **No drive-bys.** Keep untouched lines byte-identical, including formatting, comments, and imports. Any edit removable without changing the requested behavior comes out.

## Tests

- **Exercise the real unit and mock at IO boundaries only.** Mock `fetch`, WebSockets, storage, timers, and Obsidian APIs. Reject tests that mock the unit under test, stub same-package collaborators to mirror implementation, or assert only that a mock received the arguments passed in.
- **Assert observable behavior, not structure.** Assert return values, persisted state, IO boundary calls, or rendered DOM rather than private fields or internal call order.
- **Every test must catch a real break.** Name the production change that would make each new test fail. If the answer is "none" or "only deleting the code," the test is fake (`major`, because it gives false confidence).
- **Avoid repetition.** Cover each distinct failure mode once at the narrowest useful level. Collapse input and output variations into parameterized tables and delete tests for removed paths.

## Documentation and Copy

- **Docs and UI copy describe current state.** Keep `README.md`, `docs/`, and settings descriptions concise, timeless, and matched in length to neighboring entries. Do not put migration narration, deprecation dates, or "existing installs keep X" notes in reference docs or setting descriptions. Put change and migration notes in PR descriptions or release notes instead.
