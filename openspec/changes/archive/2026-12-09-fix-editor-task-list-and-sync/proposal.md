# Proposal

## Why

Several small defects make day-to-day use rougher than it should be: the entry editor's title sits further left than every other field, changing a start date leaves the end date behind, tasks need a separate "No date" checkbox that hides the date fields, the task-list checkbox sits visibly below the title text, the task sidebar repeats the calendar sidebar's groups although groups only organise the grid, the toolbar's view dropdown clips or displaces its label on Windows, and the task sync keeps reporting an "Unsupported item or schedule" for a task the user cannot find in any view, with too little detail to track it down.

## What Changes

- The editor's Location field grows to show its whole text and offers an "Open in Google Maps" link beside it that opens the address in a new tab; on read-only entries the location text itself is the link.
- Google events the user is invited to show a "Going?" row with Yes, No, and Maybe; choosing one records the response on Google (for one occurrence or the whole series of a recurring invitation) without requiring edit rights to the event.

- The entry editor's title field is indented so its text starts on the same left edge as the Starts, Ends, and detail inputs instead of under the field icons.
- Changing an entry's start date or time moves its end by the same amount, so the entry keeps its duration; an end edit still only changes the end.
- The task editor no longer has a "No date" checkbox. Starts and Ends are always shown for tasks; clearing the Starts field makes the task undated (Ends empties and reminders and repeat become unavailable as before), and entering a start on an undated task fills Ends with the default duration. Events still require a start.
- Task-list rows centre the completion checkbox and calendar dot on the title's first line of text, on every platform and when a long title or date wraps.
- The task sidebar is its own flat list: Inbox, Today, Tomorrow, then every enabled task-capable calendar as a single list with no group headers, no collapse controls, and no "+ Add group". Calendars keep their colour, name, visibility and overflow actions, and can be dragged into a task-sidebar order that is saved and shared between browsers but separate from the calendar sidebar's groups.
- The calendar toolbar's view dropdown always shows its full label and stays in place when focused or opened, including on Windows browsers; its width is sized to its longest option so it no longer changes width when the view changes.
- Task sync ignores CANCELLED tasks and occurrences before examining their schedule, so a deleted or cancelled task that is invisible in ZKoyomi is never reported as unsupported, and each unsynced task is reported with its status, start, due and duration values, recurrence occurrence where relevant, and resource URL in the connection card and the server log, so it can be located.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: title field alignment, duration-preserving start edits, task date fields without a "No date" checkbox, a view dropdown that never clips or moves its label, a Location field that fits its text and opens in Google Maps, and invitation responses for Google events.
- `task-views`: a separate flat task sidebar with its own saved order, and task-row checkboxes aligned with the title text.
- `calendar-sidebar`: groups, bulk group visibility, and group deletion become Calendar-mode features; Tasks no longer exposes them.
- `task-calendar-sync`: cancelled tasks are never reported as unsynced, and unsynced task details identify the resource and schedule.

## Impact

- `src/routes/_components/EntryPanel.svelte` and the editor state in `AppShell.svelte`: title padding, removal of the No date control and `editorNoDate` state in favour of an empty start, duration-preserving `changeEditorStart`, an auto-growing Location field with a maps link, and a Going? row that issues a response patch.
- `src/lib/calendar/types.ts`, `src/lib/server/validation.ts`, `src/lib/server/calendar-service.ts`, and `src/lib/server/providers/google.ts`: a `self` flag on participants and a `responseStatus` item patch that updates only the signed-in attendee's response on Google.
- `src/routes/_components/TaskListView.svelte` and `src/app.css`: task-row checkbox and dot alignment.
- `src/routes/_components/CalendarSidebar.svelte` (or a new task sidebar component), `src/lib/calendar/presentation.ts`, and the presentation repository: a saved task-sidebar order and a flat Tasks list without groups.
- `src/routes/_components/CalendarToolbar.svelte`: view dropdown sizing and focus styles.
- `src/lib/server/task-sync/mirror.ts`, `repository.ts`, `sync-connection.ts`, and `src/routes/_components/TaskSyncSettings.svelte`: cancelled-task handling and richer `SyncIssueDetail` fields, logged and displayed.
- Unit tests for the mirror plan and schedule, and browser tests for the editor, task list, task sidebar, and toolbar; `docs/user-guide.md` where it describes the No date checkbox, task sidebar groups, or sync issue details.
