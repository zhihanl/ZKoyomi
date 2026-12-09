# Tasks

## 1. Entry editor

- [x] 1.1 Indent the title field in `src/routes/_components/EntryPanel.svelte` so its text shares the field inputs' left edge (icon column + gap + input padding via shared custom properties); verify in the browser that the title input's text left edge equals the Starts input's text left edge, and add that measurement to the editor browser spec.
- [x] 1.2 Remove the "No date" checkbox and `editorNoDate` state: derive undated tasks from an empty Starts in `AppShell.svelte` and `EntryPanel.svelte`, clear Ends and reminders and disable Ends, repeat, and reminders when a task's Starts is cleared, open undated tasks with empty Starts/Ends, fill Ends with the default duration when a start is entered, and keep the existing validation error for an event without a start; update `tests/e2e/tasks.spec.ts` and `tests/e2e/reminders.spec.ts` where they used the checkbox and verify the "Remove a task's date", "Open an undated task", "Schedule an undated task", and "Event without a start" scenarios pass.
- [x] 1.3 Make `changeEditorStart` preserve the entry's duration (minutes for timed, days for all-day) and fall back to the default duration after an empty schedule, leaving `changeEditorEnd` unchanged; verify with a browser test that changing Starts on a 09:00–10:30 draft moves Ends to 15:30 and that a three-day all-day entry stays three days.
- [x] 1.4 Update `docs/user-guide.md` where it describes the No date checkbox to describe clearing Starts instead and verify the text matches the editor.

## 2. Task list rows

- [x] 2.1 Align the checkbox and calendar dot with the title's first line in `src/routes/_components/TaskListView.svelte` (flex-start row, explicit line height, `1lh`-based offset with a fixed fallback, 1px optical correction); verify with a Playwright measurement in Chromium, Firefox, and WebKit that the checkbox centre is within 1px of the title's first line-box centre at desktop width and stays on the first line at a 390px viewport where titles and dates wrap, and add the Chromium check to `tests/e2e/tasks.spec.ts`.

## 3. Task sidebar

- [x] 3.1 Add optional `taskOrder` to `CalendarPresentation` with validation, reconciliation of unknown IDs, and a `move-task-calendar` mutation in `src/lib/calendar/presentation.ts`; verify with unit tests in `tests/unit/calendar/` that files without `taskOrder` load, moves reorder only `taskOrder`, and group mutations leave it unchanged.
- [x] 3.2 Render Tasks mode as one flat list of enabled task-capable calendars in `taskOrder` followed by the calendar sidebar's flat order, with no group headers, collapse, group eyes or menus, or Add group, keeping per-calendar eye and overflow actions, drag copy, insertion line, keyboard move, and announcements, and issuing `move-task-calendar` on drop; verify with `tests/e2e/sidebar.spec.ts` and `tests/e2e/tasks.spec.ts` that grouped calendars appear flat, a drag reorders Tasks without changing Calendar mode groups, and Calendar-mode moves do not reorder Tasks (replace the "group eyes from Tasks" and "Delete from Tasks" expectations).
- [x] 3.3 Update `docs/user-guide.md` (Tasks sidebar section) to describe the flat, separately ordered task list and verify no remaining text claims groups appear in Tasks.

## 4. Toolbar view dropdown

- [x] 4.1 Rework the view dropdown in `src/routes/_components/CalendarToolbar.svelte` so the select and a sizer holding all three labels share one grid cell, the select is no longer absolutely positioned, and the focus-visible rule cannot move it; verify with a Playwright measurement in Chromium, Firefox, and WebKit that the select's scroll width does not exceed its client width for each option, its width is identical for Day, 3 days, and Week, its bounding box is unchanged while focused and after opening with the keyboard, and the 28px toolbar height assertion in `tests/e2e/calendar.spec.ts` still passes; ask the user to confirm on Windows.

## 5. Task sync

- [x] 5.1 Skip CANCELLED masters and CANCELLED occurrences in `src/lib/server/task-sync/mirror.ts` before any schedule is computed while keeping their UIDs eligible for orphan deletion; verify with unit tests in `tests/unit/server/task-sync-mirror.test.ts` for a cancelled task with `DUE <= DTSTART` (no issue, event deleted), a cancelled master with completed exceptions, and a cancelled exception with a bad schedule inside a live series.
- [x] 5.2 Extend `SyncIssueDetail` with optional `url`, `status`, `start`, `due`, `duration`, and `occurrence`, populate them in `planTaskMirror`, accept them in `validateIssueDetails`, and pass them as structured log details in `logIssueChanges`; verify with unit tests in `tests/unit/server/task-sync-mirror.test.ts`, `task-sync-repository.test.ts`, and `task-sync-connection.test.ts` that details are produced for an undated task, an unsupported occurrence (with recurrence identifier), and an unreadable resource, that stored issues without the fields still validate, and that the first-appearance log line carries the `key=value` details.
- [x] 5.3 Show the new detail fields under each unsynced task in `src/routes/_components/TaskSyncSettings.svelte`, tolerating their absence, and update `docs/user-guide.md` and `docs/self-hosting.md` where they describe unsynced task details and the sync log line; verify with `tests/e2e/settings.spec.ts` (or the API test) that a connection with an unsupported task lists status, schedule values, and resource URL.

## 6. Location and invitations

- [x] 6.1 Make the Location field an auto-growing textarea with a Google Maps link beside it (and the text itself as the link on read-only entries) in `src/routes/_components/EntryPanel.svelte`; verify with a browser test in `tests/e2e/calendar.spec.ts` that a long location wraps without horizontal scrolling, the link has the expected `https://www.google.com/maps/search/?api=1&query=` href and opens in a new tab, and no link is shown for an empty location.
- [x] 6.2 Add `self` to `Participant`, `responseStatus` to `ItemPatch` and its validation, reject it for CalDAV items in `calendar-service.ts`, and implement the standalone response patch in `patchGoogleItem` (self attendee replaced, `sendUpdates: 'all'`, works on read-only invitations, 400 without a self attendee or with other fields); verify with unit tests in `tests/unit/server/providers/google.test.ts` and `tests/unit/server/validation.test.ts`.
- [x] 6.3 Show a Going? row with Yes, No, and Maybe for Google events with a self participant in `EntryPanel.svelte`, wiring it through `AppShell.svelte` to the recurrence scope dialog and `updateItem`; verify with a browser test in `tests/e2e/calendar.spec.ts` that choosing Yes sends a `responseStatus: 'accepted'` patch, the row reflects the saved response, a failure keeps the previous response, and no row appears for CalDAV entries; document the maps link and invitation responses in `docs/user-guide.md`.

## 7. Verification

- [x] 7.1 Run `just format` on changed files, `just check`, `just test` for the task-sync, presentation, Google provider, and validation unit suites, and `just test-e2e` for the calendar, tasks, sidebar, reminders, and settings specs; confirm the only remaining failures also fail on the untouched baseline.
- [x] 7.2 Validate the change with `openspec change validate fix-editor-task-list-and-sync --strict`.
