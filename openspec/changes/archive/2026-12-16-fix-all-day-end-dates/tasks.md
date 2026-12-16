## 1. Editor schedule helpers

- [x] 1.1 Make the all-day branches of `scheduleDuration` and `endForStart` count covered days inclusively (14th → 14th is one day) and convert the draft's inclusive Ends to the exclusive wire date in `scheduleStrings`; verify with the editor-schedule unit tests.
- [x] 1.2 Let `scheduleError` accept an all-day Ends equal to Starts and report "End date must be on or after start date." for an earlier Ends; verify with a unit test.

## 2. Editor state

- [x] 2.1 Convert at the editor boundary: `openItem` loads `item.end - 1 day`, new all-day drafts and `setDefaultEditorTimes` set Ends equal to Starts, `createPointerDraft` subtracts a day from the gesture's exclusive end, the all-day toggle sets Ends to the last date the timed entry touched (midnight end excluded, floored at the start date), and `updateEditorPreview` keeps the preview's exclusive end so the ghost bar and change detection are unchanged.
- [x] 2.2 Drop the "(exclusive)" label from the Ends field in `ScheduleFields.svelte`.

## 3. Tests and documentation

- [x] 3.1 Update browser tests that read the Ends field for all-day drafts and add a check that creating 14th → 14th draws a one-day bar and 14th → 15th a two-day bar, that reopening each shows the dates as entered, and that an earlier Ends is reported.
- [x] 3.2 Update the user guide's entry editor section to say Ends is the last day of an all-day entry.
- [x] 3.3 Format changed files, run Svelte/TypeScript checks, focused unit tests, the affected browser tests, and validate the OpenSpec change.

## Verification notes

- Unit: calendar suite 213/213, including inclusive all-day duration, wire conversion, and the on-or-after check.
- Svelte/TypeScript check, ESLint, Prettier, and the file-size limit pass.
- Browser (Docker): calendar, tasks, and settings specs 86/86 after re-seeding the dev Radicale with `just dev-reset` (a leftover untitled entry had collided with `getByLabel('Title')`), including the new all-day Ends test and the updated default-draft assertions.
