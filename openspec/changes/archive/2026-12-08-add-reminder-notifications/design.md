# Design

## Context

Items already carry `reminders: { method: 'popup' | 'email'; minutes }[]`. Google reads and writes them as event reminder overrides; CalDAV parses `VALARM` triggers on read but rejects reminder writes, and the editor shows a plain Google-only `<select>`. General preferences are per-browser JSON in local storage. The server already runs a periodic task-sync worker started from `hooks.server.ts`, persists shared state atomically under `data/`, and requires an HTTPS `ORIGIN` in production. The Home Screen badge feature requests notification permission and the user guide promises no push notifications. The app has no accounts; every browser sees the same calendars.

## Goals / Non-Goals

**Goals:**

- One reminder control for every writable CalDAV or Google entry with preset and custom choices.
- Reminders stored on the provider entry so other clients and the server scheduler share one source of truth.
- Per-device opt-in push delivery that works with the app closed, with at-most-once delivery per trigger and device.
- Keep existing provider reminder data intact.

**Non-Goals:**

- Multiple editor-managed reminders per entry, email reminders, or sound and snooze controls.
- Per-device filtering of which calendars notify; notifications ignore browser-local grid visibility.
- Honoring Google calendar default reminders (`useDefault`) that are not stored on the event.
- In-app toast reminders while the page is open, offline caching, or background sync in the service worker.

## Decisions

### Keep the minutes-before model; the editor manages one popup reminder

The field edits a single `popup` reminder. Presets map to 0 (at the entry time, labelled by kind), 5, 10, 30, 60, and 1440 minutes. Custom takes a whole-number amount and a unit (minutes, hours, days, months before) and stores the result as minutes before the anchor (event start; task due, else start), so moving the entry keeps the lead time and the value stays representable by both providers. Months are converted by calendar arithmetic from the anchor date at selection time (clamping to the last day of a shorter month), so the stored offset is exact for the entry as saved; the row summarizes an offset in its largest exact unit and reads "N months before" only while the offset still equals the calendar-month difference from the current anchor. The validation ceiling becomes per calendar: 40320 minutes (4 weeks, Google's limit) on Google calendars and 12 calendar months on CalDAV; the dialog reports the limit of the selected calendar. Other reminders on the entry (email, additional popups, CalDAV audio alarms) are preserved untouched on save and summarized as additional reminders in the row.

An absolute date-time picker was rejected because a picked time detaches from a moved entry or must be reinterpreted; an amount and unit is what both providers store and what the presets already express.

Storing an absolute instant would need a new provider field on Google and would silently detach from a moved entry; an offset is portable and matches both providers.

### Persist CalDAV reminders as `VALARM`

Mark CalDAV `reminders` as `read-write`. On write, replace only the alarm the app manages: a `DISPLAY` alarm with a relative negative `TRIGGER` and a `DESCRIPTION` of the entry title. For `VEVENT`, trigger relative to start; for `VTODO`, use `RELATED=END` against `DUE` when present, else relative to `DTSTART`. All other `VALARM` subcomponents are carried through unchanged, including on move, time, and recurrence edits. Parsing reads `RELATED`, converts absolute `DATE-TIME` triggers to an offset against the anchor so they display correctly, and keeps the raw alarm for round-tripping when unchanged. Occurrence-scope edits write the alarm on the detached exception only.

### Default reminders are per-browser preferences applied at draft time

Add `defaultEventReminderMinutes` and `defaultTaskReminderMinutes` (number or null) to `GeneralPreferences` with validation, defaulting to null; absent keys load as null without error. Grid drafts, the new-entry action, and dated quick-add apply the default when the destination's `reminders` capability is `read-write`; undated quick-add never does. Changing the destination calendar in the editor applies the default only if the draft has no reminder yet. Settings reuse the same preset list plus Custom-free "None"; a specific absolute time is meaningless as a default.

A server-side default would require accounts to be meaningful and would diverge from how every other General preference works.

### All-day reminders anchor to a per-browser time of day

Add `allDayReminderTime` (`HH:MM`, default `08:00`) to `GeneralPreferences`; absent keys load as `08:00`, unparseable values are reported and fall back. All-day entries have no clock time, so an all-day trigger is always this time of day: on the anchor date minus `floor(minutes / 1440)` days, in the device's zone. Every same-day preset (5, 10, 30 minutes, 1 hour) therefore fires at 08:00 on the day; 1 day before fires at 08:00 the day before. The stored reminder value is unchanged so other clients keep their own interpretation. The row summary for all-day entries states the notification time, and the custom dialog offers only days and months for all-day entries. The client sends the value with its push subscription alongside the time zone and re-posts whenever either changes, so the server has no preference of its own.

Midnight and offset-from-time-of-day were rejected because waking users at 00:00 or 07:50 is unhelpful; the value is not stored on the provider entry because iCalendar all-day alarms are date-relative and Google applies its own calendar-level time, so a shared value would diverge per client anyway.

### Web Push with a minimal service worker

Add a `web-push` dependency and a SvelteKit service worker limited to `push` and `notificationclick` handlers; it caches nothing so existing asset delivery and version checks are unchanged. VAPID keys are generated on first use and stored in `data/push-keys.json` (override with `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` env for operators who manage keys). Routes: `GET /api/notifications/key` returns the public key; `POST /api/notifications/subscriptions` upserts `{ endpoint, keys, timeZone, allDayReminderTime }`; `DELETE` removes by endpoint. Subscriptions persist in `data/push-subscriptions.json` with created and last-seen timestamps, written with the same atomic pattern as other repositories. The client re-posts its subscription with the current time zone and all-day reminder time on each app load and whenever either preference changes so they propagate. Reminder preferences and the notification control live in their own Reminders settings section. The control drives permission, service-worker registration, subscription, and server registration in one action; a Send test notification button posts the device endpoint to `POST /api/notifications/test`, which pushes a sample payload to that device alone; the existing badge enablement shares the granted permission.

Push to a shared endpoint reaches every registered device because the app is single-tenant; this is documented. Client-side timers were rejected because they require an open page.

### Server scheduler with a persisted delivery ledger

Add a reminder worker beside the task-sync worker, started from `hooks.server.ts`, ticking every 60 seconds and refreshing a lookahead that covers the maximum lead time (13 months) through the existing calendar service and cache every 15 minutes, plus the next 48 hours every 5 minutes or after any successful item write. Each tick computes `(item, occurrence, reminder) -> trigger` per device, using the device's time zone and all-day reminder time for all-day anchors, and sends triggers in `(lastTick, now]`. A ledger in `data/push-deliveries.json` records `itemId|recurrenceId|triggerInstant|endpoint`, pruned after 7 days, which prevents repeats across restarts and refreshes. On startup, `lastTick` is clamped to no earlier than 10 minutes ago so an outage does not flood devices. Payloads carry title, formatted time in the device zone, calendar name, and a URL with the entry's date; the worker treats 404/410 as expired and deletes the subscription, and logs other failures with the endpoint host only. Completed and cancelled tasks, non-popup reminders, and disabled calendars are excluded because the service already filters disabled calendars and the worker filters status and method.

Provider webhooks would notify faster about changes but are unavailable for CalDAV; a periodic refresh of the lookahead keeps notifications consistent with the latest data within minutes.

## Risks / Trade-offs

- **iOS requirements** → Push works only in a Home Screen web app on iOS/iPadOS 16.4+; the setting detects missing support and explains installation rather than failing silently.
- **Single-tenant fan-out** → Every registered device receives every reminder; document this and keep the control per device so a shared household can opt out per device.
- **Provider polling cost** → A 13-month lookahead widens provider reads; refresh it at a low cadence, reuse the service cache, keep a short frequently refreshed near window for timely edits, and skip the scan entirely when no subscriptions exist.
- **Month arithmetic** → A month-based offset is frozen in minutes at save time; after a move the row degrades to days once the offset no longer matches a calendar month, which is visible rather than silently wrong.
- **All-day zone ambiguity** → Anchor all-day entries to each device's stored all-day reminder time in its stored zone; stale values are corrected on the next app load or preference change.
- **All-day time changed with notifications off** → The new time reaches the server only when the device is registered; the setting still governs the editor's custom dialog and summaries locally.
- **CalDAV servers that rewrite alarms** → Compare by trigger and action rather than identity when deciding whether an alarm is app-managed, and keep unknown alarms untouched.
- **Key loss** → Losing `data/push-keys.json` invalidates every subscription; document backing it up alongside the other `data/` files and clearing registrations if keys are rotated.

## Migration Plan

Existing Google reminder data and CalDAV alarms remain valid and appear in the new row. Preferences without the new keys load with no default reminders. The server creates `data/push-keys.json`, `data/push-subscriptions.json`, and `data/push-deliveries.json` on first use; no migration is needed. Rolling back leaves these files unused and leaves reminders on provider entries intact; CalDAV reminders set by this version remain visible read-only under the previous version. Update the self-hosting guide so the data volume, HTTPS origin, and optional VAPID variables are documented before release.
