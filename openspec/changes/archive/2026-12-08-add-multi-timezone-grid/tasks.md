# Tasks

## 1. Time-zone data and axis preferences

- [x] 1.1 Add helpers for supported IANA zones, suggested regional zones, representative cities, current GMT offsets, and short labels; verify focused unit tests cover valid zones, search matching, and offset changes.
- [x] 1.2 Add validated per-browser storage for ordered secondary zones and collapsed state, including safe handling of malformed or unsupported saved zones; verify unit tests cover defaults, persistence, invalid values, and retained valid order.

## 2. Multi-zone calendar grid

- [x] 2.1 Update the shared heading, all-day, and timed-grid tracks to render aligned hour columns for the configured zones, projecting labels from the focused date while keeping the display zone right-most; verify week, three-day, and day views retain aligned day columns and entry geometry.
- [x] 2.2 Add Settings-based zone search, regional suggestions, removal and collapse options, drag-and-keyboard header reordering, and primary-label/Z collapse toggles. Keep the compact header free of icons with balanced padding; verify Playwright coverage exercises add, duplicate prevention, removal, reorder, collapse, shortcut guards, spacing, and reload persistence.
- [x] 2.3 Document how to add, remove, reorder, and collapse secondary zones in `docs/user-guide.md`; verify the instructions match the completed controls and distinguish reference labels from the display-zone grid.

## 3. App-wide time format

- [x] 3.1 Add the validated 12-hour/24-hour General preference and Settings control, defaulting legacy preferences to 12-hour; verify preference unit tests cover both formats, invalid values, and missing legacy values.
- [x] 3.2 Route hour-axis labels, timed event/task ranges, and task-list times through shared formatters with explicit time zones and hour cycles; verify unit tests cover 12-hour and 24-hour outputs, including midnight, noon, and cross-midnight ranges.
- [x] 3.3 Add settings and task/calendar browser tests for immediate application and reload persistence, and document the setting and native editor limitation in `docs/user-guide.md`; verify tests cover 12-hour default and switching to 24-hour across grid and task views.

## 4. Integration verification

- [x] 4.1 Run `just check` and focused `just test` selectors for calendar preferences/time helpers, and fix any failures; verify type checks and focused unit tests pass.
- [x] 4.2 Run focused `just test-e2e` selectors for calendar, settings, and task views; verify the new interactions work alongside existing calendar behavior.
- [x] 4.3 Run `openspec validate add-multi-timezone-grid --strict`; verify all proposal, spec, design, and task artifacts validate without warnings.
