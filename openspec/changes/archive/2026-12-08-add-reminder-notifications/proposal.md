# Proposal

## Why

Reminders exist only as a bare Google-only dropdown with no notification behind them, so a reminder set in ZKoyomi never reaches the user and CalDAV events and tasks cannot carry one at all. Users need a consistent reminder control for every writable entry, sensible defaults, and notifications that arrive even when the app is closed.

## What Changes

- Replace the current reminder dropdown with a reminder field in the entry editor that opens a separate menu offering No reminder, At time of event/task, 5, 10, and 30 minutes before, 1 hour before, 1 day before, and Custom. Custom opens a centered dialog with a number field and a unit dropdown (minutes, hours, days, or months before).
- Tidy the editor rows: the reminder row sits first in the details group above Location, the All day checkbox becomes an icon toggle beside Starts, the duplicate recurrence summary row is dropped when the Repeat menu is shown, and field icons and controls share one aligned column.
- Persist reminders on CalDAV events and tasks as calendar alarms in addition to Google events, preserving provider alarms the editor does not manage. Reminders are unavailable for undated tasks and read-only entries.
- Add a Reminders settings section with a default event reminder and a default task reminder, applied to newly drafted entries and editable before saving.
- Add a Reminders setting for the time of day all-day reminders are sent, defaulting to 8:00 AM; all-day reminder offsets count back from that time on the entry's date.
- Add opt-in push notifications per browser or installed app: a Reminders setting that requests permission, registers this device, offers a test notification, and delivers each reminder at its trigger time even when ZKoyomi is not open. Notifications open the app at the entry.
- Add a server-side reminder scheduler and push delivery with durable device registrations, duplicate suppression across restarts, and automatic removal of expired registrations.
- Correct user documentation that states ZKoyomi never sends push notifications and document the HTTPS, data persistence, and installed-app requirements.

## Capabilities

### New Capabilities

- `reminder-notifications`: Device registration for notifications, reminder trigger computation for events and tasks, push delivery timing and content, duplicate suppression, and registration lifecycle.

### Modified Capabilities

- `calendar-view`: Reminder field, preset menu, and custom amount-and-unit dialog in the entry editor; reminders persist on CalDAV events and tasks as well as Google events.
- `calendar-settings`: A Reminders settings section holding default event and task reminder preferences, the all-day reminder time, and per-device notification enablement with a test notification.

## Impact

- Entry editor components, editor state and save logic, draft creation paths, and client preferences.
- Shared reminder model and validation, iCalendar parse and write, CalDAV and Google provider capabilities and writes, and the items API.
- New notification API routes, a service worker, a server scheduler alongside the existing task-sync worker, new files under `data/` for signing keys and device registrations, and a new Web Push dependency.
- Documentation in `docs/user-guide.md`, `docs/api.md`, `docs/self-hosting.md`, and `docs/calendar-sources.md`; focused unit, provider, API, and browser tests.
- No change to provider authentication or to existing reminder data on Google events; existing CalDAV alarms are read and preserved.
