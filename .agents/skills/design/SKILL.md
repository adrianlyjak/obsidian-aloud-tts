---
name: design
description: 'Design and verify Aloud UI across Obsidian themes, desktop, and mobile.'
argument-hint: '[surface or change]'
---

# Design

Guide UI design, styling, and visual polish for Aloud across Obsidian desktop, Obsidian mobile/iOS, and community themes. (Shared `open-tts/ui` components and the web harness live in `adrianlyjak/open-tts`.) The goal is calm, native Obsidian craft: minimal chrome, theme fidelity, clear state visibility, and zero layout breaks across interactive states.

$ARGUMENTS

## Boundary

Use `design` when:
- Designing, changing, or auditing any UI component, CSS rule, settings screen, toolbar, popover, modal, mobile drawer, or animation.

Do not use `design` when:
- Checking code architecture, security, or tests alone. Use `review`.
- Capturing live QA evidence across flows. Pair this skill with `local-qa`.

## Core Principles

- **Start from the listening job, not chrome.** Aloud exists to make reading notes and PDFs aloud effortless. Stay out of the way when idle, keep play/pause/stop one tap away, and put advanced knobs in provider or storage settings rather than the playback toolbar.
- **Native beats custom.** Look like a first-party Obsidian surface, not a bolted-on web widget. When Obsidian provides a component class, token, icon, or sheet behavior, inherit it instead of inventing custom boxes, colors, or shadows.
- **One state, one clear visual signal.** Idle, loading, playing, paused, exporting, and error states should be legible in under a second without ambiguity or leftover spinners from another surface.
- **Subtract before adding.** Remove decorative borders, redundant labels, and inline style overrides rather than stacking CSS patches over wrong DOM structure.

## Theme Fidelity and Obsidian Primitives

Aloud runs inside user-chosen light themes, dark themes, and community themes (Minimal, Things, Border, Cupertino, and custom CSS snippets).

- **Never hardcode colors, shadows, or radii.** Use Obsidian CSS variables (`--background-primary`, `--background-secondary`, `--background-modifier-border`, `--background-modifier-hover`, `--text-normal`, `--text-muted`, `--text-error`, `--text-warning`, `--text-on-accent`, `--interactive-accent`, `--icon-color`, `--radius-s`, `--radius-m`, `--size-4-*`, `--font-ui-*`, `--shadow-s`, `--layer-popover`, `--layer-status-bar`). In shared `open-tts/ui` components, provide clean variable fallbacks only where needed.
- **Match Obsidian's settings DOM exactly:**
  - Group related settings in `.setting-group` -> optional `.setting-item.setting-item-heading` -> `.setting-items`.
  - Keep `.setting-item-heading` text-only. Never put dropdowns or buttons in the heading row: Obsidian mobile renders headings on the outer gutter outside the rounded card, stranding controls in mid-air.
  - Omit `.setting-item-heading` when a section has no title.
  - Every child inside `.setting-items` must be a `.setting-item` (or `.setting-item.tts-settings-block` for full-width textareas). Never place bare `<p>`, `<div>`, or `<textarea>` siblings directly under `.setting-items`, or they bleed past rounded card edges on mobile.
- **Use Obsidian's native control classes:**
  - **Toggles:** `.setting-item.mod-toggle` containing `<label class="checkbox-container [is-enabled]"><input type="checkbox" /></label>`. Bare `<input type="checkbox">` stretches to full width on Obsidian mobile, and omitting `mod-toggle` drops the switch onto a second left-aligned row.
  - **Dropdowns:** Always put `className="dropdown"` on `<select>` so it gets Obsidian's native surface and chevron.
  - **Sliders:** Let `<input type="range">` inherit Obsidian's native range styles without overriding `::-webkit-slider-runnable-track` or `::-webkit-slider-thumb` heights (which misaligns the thumb). Only add `className="slider"` when also setting `--slider-fill-ratio`.
  - **Buttons:** Use `mod-cta` for primary actions, `mod-warning` for destructive confirmations (never inline `backgroundColor: var(--background-modifier-error)` without `mod-warning`, which leaves dark text on red), `clickable-icon` for icon buttons, and `clickable-icon mod-raised` for floating mobile buttons.
  - **Menus and sheets:** Use `menu mod-sheet` for phone bottom sheets and `menu` for desktop popovers. Anchor popovers relative to their trigger (`top: calc(100% + 4px)` or `bottom: calc(100% + 4px)`) so they never cover sibling buttons.

## Desktop vs Mobile Ergonomics

Never assume desktop CSS degrades cleanly to a 390px phone screen.

- **Phone (`app.isMobile && window.innerWidth < 600`):**
  - Keep tap targets at least 44x44px.
  - Position floating elements with `--safe-area-inset-*`, `--navbar-height`, and `--navbar-bottom-offset`, plus a `body:not(.is-floating-nav)` fallback when floating navigation is off.
  - Prevent horizontal scroll on every screen: set `min-width: 0` on flex children, `overflow-wrap: anywhere` on diagnostic text, and `max-width: 100%; overflow-x: auto` on `<pre>` blocks.
  - Expect `.setting-item` rows (except `mod-toggle`) to stack vertically on mobile. Check that multi-part controls (text inputs with icons, confirmation button pairs, textareas) align cleanly when stacked.
- **Desktop and tablet:**
  - Keep the editor toolbar compact (`32px` height) with `tabular-nums` on speed and progress counters so numbers do not jitter.
  - Let the detached status bar player inherit `.mod-clickable` theme hover instead of painting a separate button box.
  - Keep popovers and overflow menus inside viewport bounds and clear of neighboring toolbar buttons.

## Interactive States and Motion

Static idle screenshots hide most real UI bugs. Design and inspect every dynamic state:

- **Loading states:** Center icons and spinners with `display: inline-flex; align-items: center; justify-content: center;` so they never sit high on a text baseline. Scope loading indicators strictly to the surface that started playback (for example, do not spin `Test Voice` while an editor note is loading).
- **Error states:** Keep inline error icons `flex-shrink: 0` so long messages truncate cleanly instead of crushing the icon. Put expandable error details in a contained full-width card without `float` hacks so disclosure arrows stay inline and JSON wraps cleanly.
- **Motion and audio visualizer:** Drive frame-by-frame motion in `requestAnimationFrame` using GPU-composited `transform` and `opacity` with zero per-frame allocations and no CSS `transition` fighting `rAF`. Keep voice motion fluid and balanced (coherent silhouette, spring or smoothed transitions, calm resting state on pauses) rather than uncoupled per-band spikes.

## Visual Verification

Never ship a UI change from code reading or unit tests alone. Before opening a PR:

1. Build the plugin and inspect real rendered pixels in Obsidian via `local-qa` at both desktop (`1280x900`) and phone (`390x844` with `app.emulateMobile(true)`) widths, in both light and dark themes.
2. Exercise interactive states, not just the default screen: loading spinners, active playback/waveform, paused state, error banners and expanded error details, confirmation dialogs, open popovers/menus, and every affected provider.
3. Compare against native Obsidian settings or chrome (such as the core Editor settings tab) and fix any mismatch in alignment, spacing, contrast, or overflow before requesting review.
