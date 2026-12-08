# Proposal

## Why

ZKoyomi only shows tasks as blocks on the calendar grid, so undated tasks are invisible and there is no way to see what is overdue or due today at a glance. The sidebar already reserves a Tasks placeholder; this change turns it into a working task-list workspace.

## What Changes

- Enable the sidebar Calendar/Tasks switch. Tasks replaces the sidebar content below the switch with Inbox, Today, and Tomorrow buttons, a divider, and links to every calendar that supports tasks; Calendar restores the calendar sidebar and grid.
- Add URL-addressable task views at `/tasks/inbox`, `/tasks/today`, `/tasks/tomorrow`, and `/tasks/calendar/<id>`, with working browser back/forward navigation.
- Inbox lists open tasks with no dates from all task-capable calendars.
- Today lists a collapsible Overdue section, then open tasks due today (or starting today when they have no due date) in chronological order. Timed tasks become overdue once their due time passes; date-only tasks become overdue after their date ends.
- Tomorrow lists tomorrow's tasks using the same rule without an Overdue section.
- Each calendar's task list shows its open tasks grouped by date with undated tasks first.
- Today, Tomorrow, and calendar lists end with a collapsed Completed section. Calendar lists initially include the last 30 days of completed tasks and load older ones as the user scrolls.
- Show open-task count badges on Inbox, Today (including overdue), and Tomorrow.
- Add quick-add task entry at the top of each task view, and a default task calendar preference in General settings.
- Expand recurring tasks into occurrences on the calendar grid and in task views; Overdue shows only the most recent missed occurrence of each series.
- Retain undated CalDAV tasks instead of discarding them, and allow tasks to be created or edited without dates. Undated tasks still do not appear on the calendar grid.
- Hide date navigation and the view dropdown in the toolbar while a task view is shown.
- Calendar visibility remains a calendar-grid setting only; task views always include every task-capable calendar.

## Capabilities

### New Capabilities

- `task-views`: The task-list workspace: navigation and routes, Inbox/Today/Tomorrow/calendar list contents, overdue and completion sections, ordering, count badges, quick-add, and completed-history loading.

### Modified Capabilities

- `calendar-view`: Replace the placeholder Calendar/Tasks control with working view switching; retain undated tasks and expand recurring tasks; allow undated tasks in the editor; hide date controls and date shortcuts in task views.
- `calendar-settings`: Add a default task calendar preference to General settings.

## Impact

- Application routing: the shared sidebar, toolbar, settings, editor, and item state move from the calendar page into an application layout shared by calendar and task routes.
- Server: new task list and completed-history endpoints; CalDAV parsing, task recurrence expansion, and draft/patch validation for undated tasks.
- Client model: tasks may have no start or end; the grid and editor must handle that.
- Browser, unit, and integration tests; the user guide.
- No new dependencies. Google Calendar has no task support, so Google Tasks remains unsupported.

## Out of Scope

- Google Tasks integration.
- Hiding calendars from task views, or sharing calendar-grid visibility with task views.
- A Completed section in Inbox.
- Drag-and-drop reordering, subtasks, priorities, or tags.
- Persisting expanded or collapsed section state across reloads.
