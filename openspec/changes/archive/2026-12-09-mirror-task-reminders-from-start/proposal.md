# Proposal

## Why

Task reminders are not carried to Google Calendar by task calendar sync, so people who rely on Google notifications never hear about a task they set a reminder on in ZKoyomi. Task reminders also count back from the due time while Google reminders, and ZKoyomi's own event reminders, count back from the start, which makes a mirrored reminder ambiguous. Anchoring task reminders on the task start removes that ambiguity and lets the sync mirror reminders with the same lead time.

## What Changes

- **BREAKING** Task reminders count back from the task's start instead of its due time; due-only tasks keep counting back from the due time. New CalDAV task alarms are written relative to `DTSTART`, with `RELATED=END` used only for due-only tasks. Push notifications, the editor's reminder summary, and month-based custom offsets follow the new anchor.
- Existing due-relative task alarms keep their trigger instant when it is not after the task start; alarms whose trigger falls after the start are left untouched and unmanaged until the reminder is saved again, when they are replaced.
- Task calendar sync mirrors each task's reminders onto its Google events as the managed reminder set: same lead time before the mirrored event's start, popup and email methods preserved, reminders beyond Google's 4-week limit clamped, and tasks without reminders producing events without reminders. Reminder edits made in Google are overwritten on the next sync like other managed fields; colour and other Google-only fields are still preserved.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reminder-notifications`: the reminder trigger anchor for tasks becomes the start, falling back to the due time only for due-only tasks.
- `calendar-view`: the editor's reminder row and summaries describe task reminders relative to the task start.
- `task-calendar-sync`: reminders join the managed fields of mirrored events and are mirrored from task reminders with Google's limits applied.

## Impact

- CalDAV alarm reading and writing, the shared reminder anchor used by the push worker and the entry editor, the task sync field mapping and Google write path, and the sync's change detection.
- Existing tasks with due-relative alarms: same-instant alarms are reinterpreted automatically; alarms that fall after the start stop producing ZKoyomi notifications until the reminder is saved again.
- Mirrored Google events gain reminders on the first sync after upgrade; reminders users set directly on mirrored events in Google are overwritten from then on.
- Update the user guide, calendar source, Google Calendar, and API documentation; extend unit, provider integration, and browser tests covering alarms, reminder triggers, the editor, and task sync.
