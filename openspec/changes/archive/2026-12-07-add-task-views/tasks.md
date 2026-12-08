# Tasks

## 1. Application shell and routes

- [x] 1.1 Move `CalendarView.svelte` into an `AppShell` rendered by `+layout.svelte` around child routes, showing the grid only on `/` and providing shared state to task pages through context; verify `just check` and the existing browser suite pass unchanged.
- [x] 1.2 Add `/tasks` (redirecting to `/tasks/today`), `/tasks/[view]` for inbox/today/tomorrow with other values returning not found, and `/tasks/calendar/[id]` placeholder routes; verify direct loads, back/forward navigation, and the `ZKoyomi` page title in browser tests.
- [x] 1.3 Replace the placeholder Calendar/Tasks control with a working view switch that derives the current view from the route, remembers the last task route, and preserves grid date, view mode, zoom, scroll, and visibility when returning; verify keyboard operation and state preservation in browser tests.
- [x] 1.4 Hide date navigation, Today, and the view dropdown in task routes, show the task view title in the heading, and disable date shortcuts there; verify the toolbar contents and that arrow keys and T do nothing in a task view.

## 2. Undated tasks in the model and provider

- [x] 2.1 Make task `start`/`end` nullable, add `TaskInfo.start`, `TaskInfo.due`, and the `undated` timing, and update serialization and parsing; verify item round-trip unit tests for dated and undated tasks.
- [x] 2.2 Retain undated `VTODO`s in the iCalendar parser with real start/due values, and narrow the grid to scheduled items at the store boundary; verify parser unit tests and that undated tasks never reach grid layout.
- [x] 2.3 Accept undated task drafts, reject drafts with only one of start/end, allow task patches that clear both dates, and have the CalDAV writer omit or remove `DTSTART`/`DUE`/`DURATION`; verify validation unit tests and CalDAV integration tests for create, clear, and reschedule.
- [x] 2.4 Add a task-only "No date" option to the entry editor; verify browser tests for clearing a task's date (it leaves the grid) and scheduling an undated task.
- [x] 2.5 Document undated tasks and the "No date" option in the user guide; verify the guide matches the editor labels.

## 3. Recurring tasks

- [x] 3.1 Expand recurring `VTODO`s into occurrences within a requested window using the existing iterator and guard; verify parser unit tests for daily and weekly tasks, exceptions, and completed overrides.
- [x] 3.2 Render recurring task occurrences on the calendar grid and complete a single occurrence through an occurrence-scoped patch; verify CalDAV integration tests that a `RECURRENCE-ID` override with `COMPLETED` is written and a browser test that other occurrences stay open.

## 4. Task data endpoints

- [x] 4.1 Add a provider method that fetches all `VTODO`s for a task-capable calendar without a time range and caches them per calendar, invalidated by task writes; verify provider unit tests for caching and invalidation.
- [x] 4.2 Implement `GET /api/tasks` returning open tasks, recurring occurrences from the most recent missed one through the end of tomorrow plus the next open occurrence, and tasks completed in the last 30 days; verify endpoint unit tests including Google calendars being excluded.
- [x] 4.3 Implement `GET /api/tasks/completed?calendarId&before&limit` with newest-first paging and input validation; verify unit tests for paging, end of history, unknown calendars, and invalid parameters.
- [x] 4.4 Document both endpoints in `docs/api.md`; verify the documented parameters and responses match the tests.

## 5. Task view derivation

- [x] 5.1 Implement pure classification (undated, overdue, today, tomorrow, later, completed) using `due ?? start`, the current instant, and the display zone; verify unit tests for timed and date-only tasks, the exact due-time boundary, midnight, DST transitions, and non-browser zones.
- [x] 5.2 Implement section builders for Inbox, Today (Overdue oldest-first, date-only before timed, ties by title), Tomorrow, and calendar lists (undated first, then date groups, one entry per recurring series), plus badge counts; verify unit tests for each view's ordering and recurring-series collapsing.
- [x] 5.3 Add a shell clock that updates each minute and on `visibilitychange`; verify with a fake-clock test that a task moves into Overdue at its due time and Today rolls over at midnight.

## 6. Task list UI

- [x] 6.1 Load the task snapshot in the shell with loading, error, and retry states, and route grid, editor, and task-view mutations through one optimistic mutation path that updates and rolls back both stores; verify client-store unit tests and a browser test where completing on the grid is reflected in Today.
- [x] 6.2 Render the Tasks sidebar: Inbox, Today, Tomorrow with count badges (Today emphasized when overdue), a divider, and task-capable calendars grouped by source; close the narrow-screen drawer on selection; verify browser tests for contents, current state, badges, hidden-on-grid calendars, and the drawer.
- [x] 6.3 Implement `TaskListView` for Inbox, Today, and Tomorrow with the collapsible Overdue section, the collapsed Completed section, rows with checkbox, title, color, and time, and the empty and no-task-calendar states; verify browser tests for section contents, `aria-expanded`, and completing or reopening tasks.
- [x] 6.4 Implement calendar task lists with date grouping, overdue markers, the not-found state, and lazily loaded completed history with retry; verify browser tests for grouping, scrolling to load older pages, end of history, and a failed page.
- [x] 6.5 Open the entry editor anchored to a task row and keep read-only tasks non-editable; verify browser tests for editing from a list and for read-only rows.
- [x] 6.6 Update the user guide for the Tasks views, sections, badges, and completed history; verify the steps against browser coverage.

## 7. Quick-add and default task calendar

- [x] 7.1 Add the optional `defaultTaskCalendarId` General preference, its settings control, and fallback to the first writable task-capable calendar; verify preference unit tests for compatibility with existing saved preferences and browser tests for selection and fallback.
- [x] 7.2 Add quick-add to task views (undated in Inbox and calendar lists, date-only in Today and Tomorrow), with optimistic insert, error recovery, hiding for read-only or missing destinations, and C to focus it; verify browser tests for each view and for a provider failure.
- [x] 7.3 Document quick-add and the default task calendar setting in the user guide; verify the documented labels match the UI.

## 8. Integrated validation

- [x] 8.1 Run `just format` for changed supported files and `just validate`; verify type checks, unit and integration tests, lint, and browser tests pass.
- [x] 8.2 Review the task views at desktop and narrow widths in light and dark themes with long calendar names and many tasks; verify layout, focus order, and scrolling remain usable.
