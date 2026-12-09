# Tasks

## 1. Start-anchored task reminders

- [x] 1.1 Change the server alarm anchor and the shared reminder anchor to the task start, falling back to the due time for due-only tasks, and update the editor's anchor for due-only tasks; verify with unit tests for the reminder helpers covering start+due, due-only, and all-day tasks.
- [x] 1.2 Write new and rewritten task alarms relative to `DTSTART`, emitting `RELATED=END` only for due-only tasks, and remove end-related display and email alarms on tasks with a start when the reminder field is saved; verify with iCal unit tests covering creation, patching, same-instant legacy alarms, post-start legacy alarms left untouched on read and removed on save, and preserved audio alarms.
- [x] 1.3 Verify push trigger computation from the start, from the due time for due-only tasks, and omission of post-start legacy alarms with push worker unit tests, and update the notification body wording if it still assumes a due time.
- [x] 1.4 Update the reminder sections of the user guide, calendar source, and API documentation for start anchoring, the due-only fallback, and legacy alarm handling; review the wording against the implemented behavior.
- [x] 1.5 Verify the editor's reminder row through the existing browser reminder tests, adjusting them so a task reminder is summarized and persisted relative to the start.

## 2. Mirrored reminders in task calendar sync

- [x] 2.1 Read task reminders into the sync's task fields and record the anchor-to-start shift per desired event; verify with mirror and field unit tests for start+due, start-only, due-only, date-only, and exception occurrences.
- [x] 2.2 Send explicit Google reminders (`useDefault: false` with clamped, shifted overrides) in sync writes and compare them order-insensitively in change detection; verify with connection unit tests that reminders are set on creation, restored after Google edits, updated when a task reminder changes, clamped at 4 weeks, empty for tasks without reminders, and that colour is still preserved.
- [x] 2.3 Verify the Google provider accepts the sync write body with reminders through the provider integration tests.
- [x] 2.4 Update the user guide, Google Calendar, and calendar source documentation and the sync confirmation and description note to list reminders among managed fields, note the 4-week clamp and all-day difference, and mention double notifications; review the wording against the implemented behavior.

## 3. Integration verification

- [x] 3.1 Run focused unit and provider integration tests through the project's `just` recipes for reminders, iCal alarms, push, and task sync.
- [x] 3.2 Run project checks and the focused browser reminder and task tests through the project's `just` recipes.
- [x] 3.3 Validate the OpenSpec change and confirm each completed subtask has been checked immediately after its own verification.
