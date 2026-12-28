# Review Guidelines

Aloud is an open-source Obsidian text-to-speech plugin that handles user API keys and runs across desktop, mobile, and web. Reviews should keep changes small, secure, fluid to use, and faithful to the repo's architecture.

## Product and UX

- **Pure TTS scope.** Keep features focused on reading notes and PDFs aloud, playback controls, highlighting, audio export, and TTS providers. Reject agentic workflows, chat or summarization features, and general LLM tooling.
- **Fluid, low-friction UX.** Starting, pausing, resuming, seeking, and switching notes or PDFs should take minimal clicks and feel immediate. Flag anything that causes scroll jumps, dismissed menus, extra confirmation steps, or ambiguous loading, playing, or paused states.
- **Simple defaults, power-user depth.** Out of the box, a user should only need an API key to listen. Keep advanced options (custom endpoints, audio formats, voice instructions, cache location, chunking) in provider or advanced settings rather than the player toolbar or default flow.
- **Minimal, Obsidian-native chrome.** Use Obsidian CSS variables, native icons, status bar items, menus, and mobile sheets. Stay out of the way when idle.

## Security and Credentials

- **Keep secrets local and dark.** Never log, print, expose in notices or error UI, or include API keys or AWS credentials in cache keys, hashes, or filenames.
- **Scope credential egress.** Send credentials only to the user's configured provider endpoint. Check custom base URLs, shared HTTP clients, and redirects for credential leakage. Never send note text or keys to third-party proxies or analytics.
- **Honor cancellation.** Pass `AbortSignal` through HTTP and WebSocket calls and close sockets on abort so cancelled playback stops spending user credits.
- **Prevent unsafe DOM injection.** Do not render unsanitized HTML from note text, PDF text, or API error responses.
- **Protect stored settings and bundle size.** Follow Obsidian's `SecretStorage` and settings persistence patterns without silently overwriting or leaking stored keys. Avoid heavy vendor SDKs when `fetch` or WebCrypto suffices, and watch `packages/obsidian/main.js` size.

## Architecture and Lifecycle

- **Package boundaries.** Keep `packages/open-tts` platform-agnostic with no `obsidian` imports. Put shared React UI in `packages/ui`, Obsidian/CodeMirror/PDF/mobile integration in `packages/obsidian`, and browser harness code in `packages/web`.
- **Reactivity and cleanup.** Drive UI and editor updates with MobX observables and reactions instead of `setInterval` or `setTimeout` polling loops. Dispose reactions, DOM listeners, WebSockets, object URLs, and CodeMirror extensions on unload.
- **Audio pipeline invariants.** Preserve `ChunkPlayer` epoch timeline mapping, `AudioSink` buffer eviction, and `TTSErrorInfo` error handling. Surface actionable errors and do not mark permanent auth or billing errors (such as `401` or `insufficient_quota`) as retryable.
- **Platform parity.** When changing UI, menus, audio, or transport, check desktop, mobile/iOS (native phone chrome, bottom sheets, WebKit audio and WebSocket quirks), Live Preview (including nested editors like table cells), Reading View, PDF views, and `@open-tts/web`.

## Lean Diffs, Tests, and Copy

- **Cut before adding.** Remove dead paths, unused helpers, speculative abstractions, and compatibility shims for unreleased or unused config shapes. Every added line should address a real requirement or operating failure, not a contrived edge case.
- **Stay narrowly scoped.** Avoid drive-by refactors, unrelated renames, and formatting churn outside touched lines.
- **Test real boundaries concisely.** Mock `fetch`, WebSockets, or Obsidian APIs at the IO boundary. Extend existing tests or use compact parameterized cases instead of adding bulky mock scaffolding per edge case.
- **Docs and UI copy describe current state.** Keep `README.md`, `docs/`, and settings descriptions concise, timeless, and matched in length to neighboring entries. Do not put migration narration, deprecation dates, or "existing installs keep X" notes in reference docs or setting descriptions. Put change and migration notes in PR descriptions or release notes instead.
