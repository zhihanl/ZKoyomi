# Tasks

## 1. Shortcut model

- [x] 1.1 Create `src/lib/calendar/shortcuts.ts` with `shortcutDefinitions` (today, previous, next, view-day, view-three-day, view-week, create-entry, quick-add, search, toggle-time-zones, toggle-sidebar with labels, descriptions, groups, contexts, and defaults), `fixedKeys`, `KeyBinding`, `bindingFromEvent`, `matchesBinding`, `formatBinding`, `reservedKeys`, `ShortcutPreferences` with `validateShortcutPreferences`, `readShortcutPreferences`, `saveShortcutPreferences`, `resolveBindings`, `findConflict`, and `actionForEvent`. Verify with unit tests in `tests/unit/calendar/shortcuts.test.ts` covering lower-cased letters, exact modifier matching, reserved and modifier-only presses returning null, formatting, invalid stored data falling back, unknown ids dropped, `null` unbinding, and conflict detection.

## 2. Shell integration

- [x] 2.1 In `AppShell.svelte`, load and save `zkoyomi.shortcuts` beside the time-axis preferences, resolve bindings, and rewrite `handleKeydown` to switch on `actionForEvent(...)` while keeping the existing guards (suspension while typing or dialogs are open, Z needing no repeat/editor/drag, view changes ignored on narrow screens, create-entry focusing quick add in task views); implement quick-add (sheet in Calendar, field in task views), view-day, view-three-day, and toggle-sidebar; make the add sheet return focus to the previously focused element when no dock button exists. Verify with browser tests in `tests/e2e/settings.spec.ts` that Q opens the add sheet from the calendar and focuses the Inbox quick-add field, that D and 3 switch views at desktop width, and the existing calendar shortcut tests still pass.

## 3. Settings page

- [x] 3.1 Enlarge the Settings dialog in `SettingsPanel.svelte` to `min(880px, 100vw - 24px)` wide and `min(720px, 100dvh - 24px)` tall, keeping the ≤480px layout; verify with a browser test in `tests/e2e/settings.spec.ts` that at 1280×900 the dialog is at least 800×640 and at 390px wide it fits the viewport.
- [x] 3.2 Create `ShortcutSettings.svelte` (grouped table, `<kbd>` bindings, Change capture on `window` with Escape cancel and Backspace/Delete clear, per-row Reset, Reset all, inline refusal messages, fixed keys list) and add a Shortcuts item and section to `SettingsPanel.svelte`. Verify with browser tests in `tests/e2e/settings.spec.ts` that every definition is listed with its default, rebinding Today to Shift+N works in the calendar and survives a reload while T no longer does, binding Today to `/` is refused naming Search, Escape during capture keeps Settings open, and Reset all restores T.

## 4. Documentation and verification

- [x] 4.1 Update `docs/user-guide.md`: a Shortcuts subsection under Settings with the default table and rebinding instructions, and point existing shortcut mentions at it; verify the table matches `shortcutDefinitions`.
- [x] 4.2 Run `just format` on changed files, `just check`, `just lint`, `just test` for the shortcuts unit suite, and `just test-e2e` for the settings and calendar specs; confirm the only remaining failures also fail on the untouched baseline.
- [x] 4.3 Validate the change with `openspec validate add-keyboard-shortcut-settings --strict`.
