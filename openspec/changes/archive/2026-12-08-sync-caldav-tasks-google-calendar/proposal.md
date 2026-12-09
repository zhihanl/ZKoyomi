# Proposal

## Why

CalDAV tasks are not visible in Google Calendar, so people who plan their day in Google cannot see their scheduled tasks there. A one-way mirror from a CalDAV task calendar to a Google calendar shows tasks and their state in Google while CalDAV remains the only place tasks are edited.

## What Changes

- Add a Settings section for multiple task-to-Google-calendar sync connections, each displayed in a separate card, with each Google calendar or normalized CalDAV calendar URL used by at most one connection.
- Mirror scheduled CalDAV tasks to Google events in the server background. CalDAV is the source of truth: edits, deletions, and recreations made to mirrored events in Google are overwritten on the next sync.
- Represent task states in Google event titles with the prefixes ⬜, 🔄, ✅, and ❌, and add a note to each mirrored event's description saying it is managed by ZKoyomi and should be edited as a task.
- Expand recurring tasks into individual Google events for the next 7 occurrences; keep occurrences already in Google after they pass.
- Leave Google events not created by the sync untouched. Leave undated tasks unsynced and report them.
- Persist connection health, expose per-connection status and actionable failures, and leave remote data intact when removing a connection.

## Capabilities

### New Capabilities

- `task-calendar-sync`: Shared connection management and reliable one-way mirroring of CalDAV tasks to Google Calendar events.

### Modified Capabilities

None.

## Impact

- Settings navigation, connection cards, server APIs, durable data storage, provider access, background lifecycle, and cache invalidation.
- The sync creates, updates, and deletes only Google events it owns in the selected calendar; other events are not read for content or changed. CalDAV tasks are never modified.
- Calendar and task views retain normal visibility, including displaying both a task and its mirrored event when both calendars are visible.
- Update self-hosting, user, and API documentation; cover sync, recurrence expansion, failure recovery, and settings with focused automated tests.
