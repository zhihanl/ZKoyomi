## Context

See proposal.md for motivation. `CalendarItem.end` for an all-day entry is a `Temporal.PlainDate` one day after the last covered day; `assertCalendarItemInvariants` requires `end > start`, `correctCalendarItem` repairs `end <= start` to `start + 1 day`, and the server's patch and draft validation rejects `end <= start`. `parseCalendarObject` maps `DTEND;VALUE=DATE` straight through (and adds a day when a VEVENT has no DTEND or a VTODO's DUE is date-only, since DUE is inclusive), `ical/write.ts` subtracts the day again for VTODO DUE, and the Google mapping passes `end.date` through unchanged because Google's all-day end is also exclusive. `layoutAllDayItems` and `allDaySpan` draw `end - start` columns. Quick add already produces an exclusive end for date ranges.

The editor keeps its schedule in `draft.start`/`draft.end` as `YYYY-MM-DD` strings for all-day entries; `openItem` copies `item.end.toString()` in, `scheduleStrings` copies it back out on save, `scheduleDuration`/`endForStart` keep the day count when Starts changes, `draftSpan` feeds the ghost bar, `createPointerDraft` receives the exclusive end from pointer gestures, and `editorOriginalTimes` holds the preview strings used to decide whether a save changed the schedule.

## Goals / Non-Goals

Make the editor's Ends field read as the last covered day for all-day entries, consistent with timed entries, with no change to anything stored or exchanged. Do not change the item model, server validation, providers, task mirroring, the grid layout, quick add, or the API.

## Decisions

- Convert at the editor boundary only. Everything outside the editor keeps the exclusive end; the editor draft holds the inclusive last day. Alternative rejected: make the model inclusive. That would touch both providers, validation, layout, sync, and the documented API for a presentation problem, and both wire formats (RFC 5545 `DTEND`, Google `end.date`) are exclusive.
- The draft, not the input binding, holds the inclusive date, and the editor converts in one place per boundary: `openItem` (`item.end - 1 day`), `createPointerDraft` (gesture end `- 1 day`), `openDraft`/`setDefaultEditorTimes` (`end = start`), `changeEditorAllDay`, `scheduleStrings` (`end + 1 day`), and `updateEditorPreview` (`end + 1 day`). The all-day branches of `scheduleDuration` (`days = end - start + 1`) and `endForStart` (`start + (days - 1)`, default same day) count covered days. Alternative rejected: keep the draft exclusive and convert inside `ScheduleFields.svelte`; the duration helpers and pending-duration logic would then mix semantics and the browser tests would assert on a value the user never sees.
- `editorPreview` keeps the exclusive end, matching the item model. `draftSpan`, the all-day ghost geometry, `scheduleKey`, and `editorOriginalTimes` (captured from the preview and compared against `scheduleStrings` output in `planEntryPatch`) therefore need no change and keep comparing like with like.
- Timed to all-day conversion uses the last date the editor's time fields touch: the end date, minus one day when the end is exactly midnight, floored at the start date. This is the rule `allDaySpan` already applies when deciding which dates a multi-day timed bar covers.
- `scheduleError` accepts an all-day Ends equal to Starts and reports "End date must be on or after start date." for an earlier Ends, so the save is blocked in the editor; the server's "end must be after start" remains the backstop and is unchanged because it describes the exclusive wire value.

## Risks / Trade-offs

- Browser and unit tests that read the Ends field assume the exclusive value -> update them alongside the change; the assertions become simpler (Ends equals Starts for a new one-day draft).
- Users who learned to type the day after -> the user guide states that Ends is the last day of an all-day entry; an entry saved with the old habit (14th → 15th) now honestly shows two days, which is what the field said all along.
- The API docs already describe `end` as exclusive for all-day values and are unchanged; only the user guide needs the editor wording.
