# Design

## Context

See proposal.md. `AppShell.handleKeydown` compares `event.key` literally for T, ArrowLeft/Right, W, C, / and Z, with per-key modifier guards (Z and / refuse modifiers; Z also refuses repeats and an open editor or active drag). Shortcuts are suspended while Settings, Search, or a scope dialog is open, while typing in a field, and C focuses `[data-quick-add]` in task views. Time-axis preferences show the pattern for a validated `localStorage` store (`readTimeAxisPreferences` / `saveTimeAxisPreferences`).

## Goals / Non-Goals

**Goals:** one table of actions drives handling, the Settings page, and the docs; rebinding is safe (no duplicates, no reserved keys) and reversible; existing defaults are unchanged.

**Non-Goals:** chorded sequences (G then C), per-device sync of bindings, rebinding Escape/Enter/Delete/arrow behaviour inside menus and dialogs, or shortcuts inside the entry editor.

## Decisions

### Binding model

`KeyBinding = { key, ctrl?, alt?, shift?, meta? }` where `key` is `KeyboardEvent.key` with single letters lower-cased. `bindingFromEvent` ignores lone modifier presses and reserved keys (Escape, Tab, Enter, Backspace, Delete, and any key while a modifier-only combination is incomplete); `matchesBinding` requires the modifier set to match exactly, so `Shift+/` (`?`) and `/` stay distinct and `T` typed with Ctrl is not Today. `formatBinding` renders `Ctrl+Shift+K`, `←`, `Space`, `/`.

### Action table

`shortcutDefinitions` lists `{ id, label, description, group, context, default }`: Navigation (today `t`, previous `ArrowLeft`, next `ArrowRight`), Views (day `d`, three-day `3`, week `w`), Create (create-entry `c`, quick-add `q`), Panels (search `/`, toggle-time-zones `z`, toggle-sidebar `s`). `context` is `calendar`, `tasks`, or `both`; `handleKeydown` resolves `actionForEvent(event, bindings, context)` and switches on the id, keeping the existing guards (Z: no repeat, editor closed, no drag; views: not on narrow screens; create-entry in a task view focuses quick add as before). `fixedKeys` documents the unrebindable keys for the page.

### Store

`zkoyomi.shortcuts` holds `{ version: 1, bindings: { [actionId]: KeyBinding | null } }` with only customised actions present; `null` means unbound. `validateShortcutPreferences` drops unknown ids and malformed bindings, `resolveBindings` merges defaults, and `findConflict` returns the action already using a binding. AppShell reads it on mount next to the time-axis preferences and saves through `changeShortcuts`, surfacing storage errors in the same preference error slot.

### Shortcuts page

`ShortcutSettings.svelte` renders a table per group: label and description, the binding as `<kbd>`, a **Change** button that becomes "Press a key…" and captures the next keydown on `window` (Escape cancels, Backspace/Delete unbinds), a **Reset** button when customised, and **Reset all**. A refused binding shows an inline reason (`Already used by Search`, `Escape is reserved`). The capture handler stops propagation so the Settings dialog's own Escape does not close it mid-capture. The page also lists the fixed keys read-only.

### Quick add action

`quick-add` opens the add sheet in Calendar mode (the sheet is already a centred dialog above 760px) and focuses `[data-quick-add]` in task views, falling back to the sheet when no field is offered. The add sheet remembers the previously focused element and returns focus to it on close when the dock button is absent.

### Dialog size

The Settings dialog is capped at 480×480px today, which forces every section to scroll. It becomes `width: min(880px, 100vw - 24px)` and `max-height: min(720px, 100dvh - 24px)` with the section nav keeping its width, so the Shortcuts table and the Sources and Sync forms fit on a laptop screen; the ≤480px layout is unchanged.

## Verification

- Unit tests for parsing/formatting/matching, validation (unknown ids, malformed bindings, null unbind), default resolution, and conflicts.
- Browser tests: the Shortcuts section lists every action with its default; rebinding Today to Shift+N makes Shift+N go to today and T no longer; binding Search's `/` onto Today is refused with the conflict message; Reset all restores T; Q opens the add sheet from the calendar and focuses quick add in Inbox; bindings survive a reload.
