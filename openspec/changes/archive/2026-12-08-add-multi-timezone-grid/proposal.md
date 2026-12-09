# Proposal

## Why

The calendar grid shows a single hour axis in the display time zone, so people who coordinate across regions must convert times in their head or in another tool. Showing additional time zones as read-only hour columns beside the grid, managed in Settings, makes cross-zone scheduling immediate without touching how entries are stored or edited.

Times are also always shown in 12-hour format (hard-coded in the hour axis and entry ranges, locale-dependent elsewhere), which is inconsistent and unfamiliar to users who read a 24-hour clock. A single clock-format preference gives every time label in the app one predictable format.

## What Changes

- Add secondary time-zone columns to the hour axis of the week, three-day, and day views. Each column shows the hour labels for its zone aligned to the same grid rows; the display time zone from General settings is always the right-most column, adjacent to the day columns.
- Add a compact header above the hour axis with evenly spaced short labels (abbreviations or short names), without gutter icons. Clicking the primary label or pressing Z toggles secondary columns.
- Settings > Time zones provides a searchable list of all IANA time zones, each showing its GMT offset, zone name, and representative city; a suggested group for the user's region is listed first. Choosing a zone appends it as a secondary column.
- Remove secondary zones in Settings > Time zones. The display time zone cannot be removed from the grid (it is changed in General settings).
- Secondary zone labels can be reordered by drag and drop; the display time zone is excluded from reordering and stays right-most.
- Click the primary time-zone header, press Z in the calendar, or use Settings > Time zones to hide or restore secondary columns. Collapsed state and the ordered secondary zone list persist per browser alongside existing preferences.
- Secondary columns are reference-only: events, tasks, day headings, today, the current-time indicator, creation, moving, resizing, and snapping continue to use the display time zone exclusively.
- Add a **Time format** control to Settings → General with 12-hour and 24-hour options (default 12-hour, preserving current behavior). It applies immediately, persists per browser with the other General preferences, and is validated like them.
- Apply the chosen format to every app-rendered time label: hour-axis labels in all axis columns, timed entry ranges (`9:00am - 1:20pm` vs `09:00 - 13:20`), task-list times in Inbox/Today/Tomorrow, and any other formatted clock time. Replace hard-coded and locale-dependent 12-hour formatting with one shared formatter.
- Out of scope: per-entry time-zone editing (already covered), changing the display time zone from the grid header, showing secondary-zone dates on day headings, and the browser-native date/time pickers in the entry editor, whose clock format is controlled by the browser/OS locale.

## Capabilities

### New Capabilities

- `calendar-time-axis`: The hour axis of the time grid, including secondary time-zone columns, compact header labels, Settings-based add/remove management, drag reordering, primary-label and keyboard collapse/expand, and per-browser persistence.

### Modified Capabilities

- `calendar-view`: The "Week and day grid layout" requirement changes so the hour axis may contain one or more time-zone columns, with the display time zone always the column nearest the day columns, and the primary header toggles collapse. The "Display-zone time ranges on timed entries" requirement changes from a fixed 12-hour format to the user's chosen time format.
- `calendar-settings`: "General preference controls" adds a Time format control (12-hour default, 24-hour option); "Week and time preference application" requires the chosen format to apply to every displayed time across calendar and task views; "Preference validation and compatibility" covers invalid or missing saved format values.

## Impact

- `src/routes/_components/AppShell.svelte`: the `time-axis` hour labels, `axis-heading` corner, `all-day-label` cell, and grid column sizing (`--day-count`, axis width) must accommodate a variable number of axis columns and the new header controls; drag handling must coexist with existing pointer-based entry interactions.
- `src/lib/calendar/preferences.ts` (or a sibling module): new validated, persisted preference for the ordered secondary time-zone list and collapsed state, following the existing `zkoyomi.*` localStorage pattern and failure reporting.
- `src/lib/calendar/time.ts`: helpers to project hour rows into other zones, derive short zone labels and GMT offsets, and build the grouped picker list from `Intl.supportedValuesOf('timeZone')`; `formatTimedRange` (currently `hour12: true`) and a new shared hour/clock-time formatter take the time-format preference.
- `src/lib/calendar/preferences.ts`: `GeneralPreferences` gains a time-format field with a 12-hour default; older saved preferences without it load without error.
- `src/routes/_components/SettingsPanel.svelte`: new Time format control and Time zones section for adding, removing, and collapsing secondary zones; share zone discovery and labelling helpers.
- `src/routes/_components/AppShell.svelte` (hard-coded `AM`/`PM` hour labels) and `src/routes/_components/TaskListView.svelte` (locale-dependent `whenLabel`): switch to the shared formatter.
- Tests: unit tests for zone projection, 12h/24h formatting, and preference validation; Playwright coverage in `tests/e2e/calendar.spec.ts`, `tests/e2e/settings.spec.ts`, and `tests/e2e/tasks.spec.ts` for add, remove, reorder, collapse, persistence, and time-format switching.
- Docs: `docs/user-guide.md` gains sections on secondary time zones and the time-format preference.
