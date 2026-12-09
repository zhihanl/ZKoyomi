# Proposal

## Why

Finding a specific event or task currently requires knowing its date and navigating to it; there is no way to look an entry up by name across all calendars and all time.

## What Changes

- Add a search button beside the date navigation in the Calendar toolbar, also opened with the `/` shortcut, that shows a search dialog with a title-matching, autocompleting results list.
- Show events with their calendar-colored dot and tasks with a calendar-colored checkbox that completes or reopens the task in place; completed tasks appear struck through.
- Navigate from a result to the calendar range containing the entry, or to the Inbox task view for undated tasks, with the entry brought into view.
- Add a server search endpoint that queries every enabled calendar for matching titles across all time.
- Restyle task-list completion checkboxes to use the calendar-colored checkbox already used on the grid so grid, task lists, and search results look consistent.

Out of scope: matching on description or location, a search button in task views, per-occurrence results for recurring series, and saved or recent searches.

## Capabilities

### New Capabilities

- `entry-search`: Toolbar search dialog with title matching, result rendering, in-place task completion, and navigation to results.

### Modified Capabilities

- `calendar-view`: Add the toolbar search control and the `/` shortcut.
- `task-views`: Task rows use the calendar-colored completion checkbox.

## Impact

- `CalendarToolbar`, `AppShell` (shortcuts, focus and editor handoff), `TaskListView`, a new search dialog component, and a new `/api/search` route backed by provider title queries in `calendar-service` and the CalDAV and Google providers.
- Tests and the user guide. No new dependencies or persisted data.
