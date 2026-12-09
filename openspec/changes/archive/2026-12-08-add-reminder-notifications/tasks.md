# Tasks

## 1. Reminder model and provider persistence

- [x] 1.1 Extend reminder validation to per-calendar limits (40320 minutes on Google, 12 calendar months on CalDAV) and add shared helpers for presets, amount-and-unit conversion including calendar-month arithmetic, anchor resolution (event start; task due, else start), the all-day rule (time-of-day setting on the anchor date minus whole days), and largest-exact-unit summaries; verify with focused unit tests for events, tasks, all-day entries, month-end clamping, and boundary values.
- [x] 1.2 Parse CalDAV `VALARM` `RELATED` parameters and absolute triggers into offsets while retaining unmanaged alarms, and write the app-managed `DISPLAY` alarm for `VEVENT` and `VTODO` (using `RELATED=END` against `DUE`) without disturbing other alarms; mark CalDAV reminders read-write and verify with iCalendar round-trip and provider tests covering move, recurrence, occurrence-scope, and task-date edits.
- [x] 1.3 Preserve additional Google and CalDAV reminders when the editor-managed popup reminder changes and expose them to the client; verify with provider and API tests that email and extra alarms survive a save.
- [x] 1.4 Document CalDAV alarm persistence in `docs/calendar-sources.md` and the per-calendar reminder limits in `docs/api.md`; verify the documentation matches the implemented request and response behavior.

## 2. Editor reminder field

- [x] 2.1 Replace the reminder dropdown with a reminder row and anchored menu offering No reminder, At time of event/task, 5, 10, 30 minutes, 1 hour, 1 day before, and Custom..., with a selected marker, summary text including additional reminders, viewport containment, and keyboard support; verify in browser tests for CalDAV events and tasks and Google events.
- [x] 2.2 Add the centered custom reminder dialog with a whole-number amount field and a minutes/hours/days/months before unit dropdown (days and months only for all-day entries), pre-fill from the existing offset, per-calendar limit and invalid-amount messages, Done and Cancel; verify with browser tests for set, months, over-limit, invalid, cancel, move, and all-day cases.
- [x] 2.3 Disable or omit the row for read-only entries, undated tasks, and calendars without reminder support while retaining existing data; verify in browser tests including toggling No date.
- [x] 2.4 Update `docs/user-guide.md` for the reminder row, presets, custom time, default reminders, and the all-day reminder time; review against the implemented interface.

## 3. Default reminder preferences

- [x] 3.1 Add validated `defaultEventReminderMinutes`, `defaultTaskReminderMinutes`, and `allDayReminderTime` (`HH:MM`, default `08:00`) preferences with compatibility for saved preferences lacking them and reported fallback for unparseable times; verify with focused preference tests.
- [x] 3.2 Add a Reminders settings section with Default event reminder, Default task reminder, and All-day reminder time controls, the first two using the preset list and the last a time input honoring the selected time format; verify persistence and reload in browser tests.
- [x] 3.3 Apply defaults to grid drafts, the new-entry action, dated quick-add, and destination changes on reminder-less drafts only when the destination supports reminders; verify with focused tests for supported, unsupported, and undated cases and that existing entries are unchanged.

## 4. Device registration and service worker

- [x] 4.1 Add the Web Push dependency, VAPID key generation and persistence in `data/push-keys.json` with environment overrides, and an atomic subscription repository in `data/push-subscriptions.json` storing endpoint, keys, time zone, all-day reminder time, and timestamps; verify with repository tests for create, upsert, delete, and restart.
- [x] 4.2 Add `GET /api/notifications/key`, `POST /api/notifications/subscriptions`, `DELETE /api/notifications/subscriptions`, and `POST /api/notifications/test` with validation and secure-origin enforcement; verify with API tests including malformed payloads.
- [x] 4.3 Add a service worker limited to `push` and `notificationclick` handlers that shows the notification and opens or focuses the app at the entry's date, and confirm it caches no assets; verify with unit tests for payload handling and a browser test for click navigation.
- [x] 4.4 Add the Enable reminder notifications control and Send test notification button to the Reminders settings section that requests permission, registers the worker and subscription, re-posts the subscription with the current time zone and all-day reminder time on load and when either preference changes, unregisters on disable, and reports enabled, blocked, unsupported, and install-required states while sharing the granted permission with the badge; verify in browser tests with mocked push support and permission states.

## 5. Reminder scheduler and delivery

- [x] 5.1 Implement the reminder worker started from `hooks.server.ts`: a 60-second tick, a 13-month lookahead refreshed every 15 minutes plus a 48-hour near window refreshed every 5 minutes or after item writes, per-device trigger computation including all-day triggers at each device's all-day reminder time (minus whole days) in its zone and recurring occurrences, and exclusion of completed or cancelled tasks, non-popup reminders, and disabled calendars; verify with clock-controlled unit tests.
- [x] 5.2 Add the delivery ledger in `data/push-deliveries.json` with 7-day pruning, startup clamping to a 10-minute grace period, expired-subscription removal on 404/410, isolated per-device failure handling, and secret-free logging; verify with tests for restart, outage, and mixed delivery results.
- [x] 5.3 Build notification payloads with title, device-zone time, calendar name, and entry date URL, and skip scanning when no subscriptions exist; verify payload formatting and the idle path with unit tests.
- [x] 5.4 Update `docs/self-hosting.md` for HTTPS origin, installed-app requirements, the new `data/` files and backups, optional VAPID variables, single-instance operation, and single-tenant fan-out; update `docs/api.md` for the notification routes and correct the badge note in `docs/user-guide.md`.

## 6. Integration verification

- [x] 6.1 Run focused tests through the project's `just` recipes covering reminder persistence on both providers, default application, registration, and scheduled delivery with a mocked push transport.
- [x] 6.2 Run the appropriate broader project checks and browser suite through the project's `just` recipes; resolve regressions caused by this change.
