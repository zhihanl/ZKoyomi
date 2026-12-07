# Proposal

## Why

Long Google calendar names can compress their sidebar color dots, and dense day columns leave little empty space to create another entry. Small, square-looking blocks with title-only labels also make consecutive events and tasks difficult to distinguish and scan.

## What Changes

- Keep calendar color dots circular and non-shrinking, including Google calendars with long names.
- Give calendar toolbar controls and the sidebar Create button a shared Today-style rounded-box treatment, replacing the Create button's pill shape.
- Add a three-day view and replace the separate view buttons with one accessible dropdown offering Day, 3 days, and Week.
- Move date navigation to the toolbar's right side as a joined rounded control with previous/next chevrons around Today, matching the supplied reference without the shortcut badge.
- Move Settings from the sidebar to the top-right toolbar on all screen sizes, ordered left-to-right as date navigation, view dropdown, then Settings.
- Reserve a right-hand creation gutter in each timed day column, even when events or tasks occupy the entire time range.
- Round event and task blocks more noticeably so consecutive entries remain visually distinct.
- Enlarge grid entry titles and show a secondary, display-time-zone-aware time range beneath timed entry titles, such as `9:00am - 1:20pm`.
- Preserve usable compact blocks, task checkboxes, and existing editing, moving, resizing, and keyboard interactions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: View selection, three-day navigation and right-aligned grouped date controls, calendar color markers, Create button shape, available timed-item width, drag creation beside occupied entries, block shape, and title/time presentation.
- `calendar-settings`: Move the settings entry point from the sidebar footer to the toolbar's far right while preserving modal behavior and narrow-screen access.

## Impact

- Sidebar layout in `src/routes/_components/CalendarSidebar.svelte`.
- View controls in `src/routes/_components/CalendarToolbar.svelte`, plus visible-range, navigation, heading, and prefetch calculations in `CalendarView.svelte`.
- Timed and all-day block presentation and pointer hit targets in `src/routes/_components/CalendarView.svelte`.
- Existing time-formatting and grid-layout helpers where necessary, without changing stored times or overlap semantics.
- Focused browser tests, relevant time-formatting/layout unit tests if helpers change, and `docs/user-guide.md`.
- No provider API, authentication, dependency, or persisted-data changes. The Google sign-in origin configuration error is outside this proposal.

## Out of Scope

- Redesigning the entry editor, adding Google Tasks, or changing provider capabilities.
- Changing snapping, duration, recurrence, timezone persistence, or completion behavior.
- Adding views beyond Day, 3 days, and Week, or user-configurable appearance settings.
- Restyling buttons inside the entry editor or settings dialogs, or other controls outside the calendar toolbar and sidebar Create button.
