## Why

All-day entries look one day too long in the editor and one day too short on the grid compared with what the user typed. Every layer that stores or draws an all-day entry — the `CalendarItem` model, CalDAV `DTEND`, Google `end.date`, the `/api/items` wire format, and the all-day row layout — uses an exclusive end date (the day after the last day), and they all agree with each other. The entry editor, however, shows and accepts that raw exclusive date in its **Ends** field (labelled "Ends (exclusive)"). A one-day event on the 14th therefore opens as 14th → 15th, entering 14th → 14th is treated as an empty duration and silently stretched, and 14th → 15th becomes a one-day bar. Timed entries show their real end, so the two kinds of entry read inconsistently.

## What Changes

- The editor's **Ends** field for all-day entries shows and accepts the last day the entry covers, so 14th → 14th is a one-day entry and 14th → 15th covers two days, matching how timed entries and multi-day timed bars read; the "(exclusive)" label is dropped.
- New all-day drafts (double-click on the all-day row, the All day toggle, pointer drags, the default after clearing a task's start) open with Ends equal to Starts for a single day, and the duration kept across Starts edits counts covered days inclusively.
- Switching a timed entry to all-day sets Ends to the last date the timed entry touched, where an end exactly at midnight does not count as touching that day — the same rule the all-day row already uses for multi-day timed bars.
- An all-day Ends earlier than Starts is reported in the editor as "End date must be on or after start date." instead of being treated as an empty duration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: inclusive all-day Ends in the entry editor, default one-day all-day drafts, inclusive day counting when Starts moves, and the timed-to-all-day conversion rule.

## Impact

The editor draft state and its schedule helpers (`editor-state.svelte.ts`, `editor-save.ts`, and the date check in `editor-draft.ts`), the Schedule fields component, the editor-schedule unit tests, the browser tests that read the Ends field, and the user guide. No change to the item model, server validation, CalDAV or Google providers, task mirroring, the all-day row layout, quick add, or the public API, which keep their exclusive end dates; nothing stored is migrated or rewritten.
