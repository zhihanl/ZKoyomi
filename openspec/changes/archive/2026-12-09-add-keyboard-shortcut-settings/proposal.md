# Proposal

## Why

ZKoyomi's keyboard shortcuts (T, arrows, W, C, /, Z) are discoverable only by reading the user guide, cannot be changed when they clash with a browser extension or a user's habits, and there is no key at all for the new quick-add field: on a desktop in Calendar mode the only way to reach it is the mouse.

## What Changes

- Settings gains a **Shortcuts** section that lists every application shortcut with its current key, grouped by purpose, alongside the fixed keys (Escape, Delete, Enter, and arrow keys inside menus) that cannot change.
- Each shortcut can be rebound by pressing a new key or key combination, cleared, or reset to its default; conflicts with another shortcut or a reserved key are refused with an explanation. Bindings are saved in this browser and apply immediately.
- New shortcuts: **Q** opens quick add (the add sheet from the calendar, the quick-add field in a task view), **D** and **3** switch to the Day and 3-day views, and **S** toggles the sidebar.
- All shortcut handling goes through one binding table, so documentation, the Shortcuts page, and behaviour cannot drift.
- The Settings dialog grows to use the available window (up to 880×720px) so longer sections such as Shortcuts, Sources, and Sync are easier to work with.
- `docs/user-guide.md` documents the Shortcuts section and the full default table.

## Capabilities

### New Capabilities

- `keyboard-shortcuts`: a central, rebindable shortcut table with a Settings page to view and change it.

### Modified Capabilities

- `calendar-settings`: the Settings dialog gains a Shortcuts navigation item and a larger maximum size.

## Impact

- New `src/lib/calendar/shortcuts.ts`: action definitions with defaults and contexts, binding parsing/formatting/matching, a `zkoyomi.shortcuts` preference store with validation, and conflict detection; unit tests.
- New `src/routes/_components/ShortcutSettings.svelte`, a Shortcuts entry in `SettingsPanel.svelte`, and larger dialog bounds there.
- `src/routes/_components/AppShell.svelte`: `handleKeydown` resolves the action from the binding table instead of literal keys; quick-add, view, and sidebar actions added; shortcut preferences loaded and saved like time-axis preferences.
- Browser tests in `tests/e2e/settings.spec.ts` for listing, rebinding, conflict refusal, reset, and the quick-add shortcut; `docs/user-guide.md`.
