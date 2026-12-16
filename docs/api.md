# Calendar API

[Back to README](../README.md)

The read API contracts are:

- `GET /api/calendars` returns `{ "sources": Source[], "calendars": Calendar[] }`.
  Calendars disabled in Sources are excluded from normal calendar and item APIs.
- `GET /api/items?from=<ISO>&to=<ISO>` returns `CalendarItem[]`; `start`, `end`,
  `task.start`, `task.due`, and `task.completedAt` are serialized as Temporal
  strings. Undated tasks have `start` and `end` of `null`, `allDay: false`, and
  `task.timing` of `"undated"`; they never appear in range results. CalDAV
  tasks are fetched without a server-side VTODO time range and recurring
  occurrences are expanded and range-filtered by the app, so servers whose
  VTODO time-range filter ignores `RRULE` (sabre/dav: Nextcloud, Baikal) still
  return every occurrence; the download is cached per collection version and
  shared with `GET /api/tasks`.
- `GET /api/tasks` returns the task snapshot as `CalendarItem[]` for every
  CalDAV calendar that supports tasks. Google calendars are not included. The
  snapshot contains all open tasks, including undated ones. Each recurring task
  contributes its most recent missed open occurrence, every occurrence from two
  days before today through four days after (UTC), and its next open
  occurrence. Completed tasks are included when they were completed in the last
  30 days or are scheduled inside that window.
- `GET /api/tasks/completed?calendarId=<id>&before=<instant>[&beforeId=<id>][&limit=<n>]`
  returns one calendar's completed tasks that sort after the cursor, newest
  first by `task.completedAt`, then by `id` descending. Tasks without a
  completion time sort last. `limit` defaults to 50 and must be from 1 to 200.
  To get the next page, pass the last item's `task.completedAt` (or
  `1970-01-01T00:00:00Z` when it is `null`) as `before` and its `id` as
  `beforeId`. A page shorter than `limit` ends the history. Missing or invalid
  parameters return 400. An unknown calendar, or one without tasks, returns 404.
- `GET /api/search?q=<text>` returns
  `{ "items": CalendarItem[], "truncated": boolean, "failedCalendars": string[] }`
  for every enabled calendar. Items are those whose title contains `q`
  case-insensitively, across all time, with each recurring series represented
  once by its first occurrence starting at or after now (or its last
  occurrence when the series has ended). Undated tasks come first, sorted by
  title, followed by dated entries newest first. At most 50 items are returned;
  `truncated` is `true` when more matched. `failedCalendars` lists the names of
  calendars whose provider rejected the search; their results are omitted
  rather than failing the request. A missing, blank, or over-long (more than
  200 characters) `q` returns 400.

`PATCH /api/items/:id` accepts an `ItemPatch` plus optional `calendarId` for a
same-source calendar change; targets from another source are rejected. A task
patch with `start` and `end` both `null` (and no `allDay`) clears its dates;
this is rejected for events, for recurring tasks, and when only one is `null`.
Completing one occurrence of a recurring task uses `scope: "occurrence"`.
`POST /api/items` accepts `{ calendarId, title, allDay, start, end, kind }`;
task drafts may omit both `start` and `end` (or send `null`) to create an
undated task. It returns the created `CalendarItem` with Temporal values serialized as
strings. `DELETE /api/items/:id` returns `204 No Content` after deletion.
`GET /api/items/:id/source` returns the provider's stored object for debugging
as `{ provider, contentType, href?, etag, data }`: CalDAV entries give
`text/calendar` with the complete calendar object text and its object URL,
Google entries give `application/json` with the event resource pretty-printed
(an occurrence returns that instance). The response is never cached and a
missing object returns 404.
Errors use a non-2xx status and JSON
`{ "error": string, "conflict"?: true }`; provider precondition failures use
HTTP 409 and set `conflict: true`.

## Source calendar selection

`GET /api/sources/calendars?sourceId=<id>` discovers a single connection and
returns a revision and a `calendars` array with each calendar's `id`, `name`,
`color`, and `enabled` state, including disabled calendars. Discovery failures
are reported as errors, not empty lists. Use the returned revision when saving,
since discovery can refresh provider credentials.

`POST /api/sources` accepts `{ "revision": string, "calendarSelection":
{ "sourceId": string, "calendars": [{ "id": string, "enabled": boolean }] } }`.
It updates only the listed IDs, preserving selections for calendars absent from
the request. Stale revisions return 409. Mutations require the configured
same-origin request and return updated safe source metadata and revision. No
provider calendar or item is deleted.

## Task calendar sync

`GET /api/task-sync` returns `{ revision, reconcileMinutes, connections }`.
`reconcileMinutes` is the interval (1-1440, default 15) between full
reconciliations with Google while the CalDAV calendar is unchanged. Each connection
includes its ID, paired calendar IDs, last successful sync, health error, and
issue summaries (`{ id, type, taskIds, details }` where `type` is `undated` or
`unsupported` and each `details` entry is `{ taskId, title, reason }` naming the
task UID, or the resource URL when it could not be read, its summary when
known, and why it was skipped). It never returns provider credentials.

`POST /api/task-sync` requires the configured same-origin `Origin` and a JSON
body containing the current `revision`. Supported actions (`run` always
performs a full reconciliation; `configure` with `reconcileMinutes` sets the
interval):

- `{ "action": "create", "revision": "...", "taskCalendarId": "...",
"googleCalendarId": "..." }` creates an exclusive CalDAV task calendar to
  writable Google calendar mirror and starts its first sync.
- `{ "action": "remove", "revision": "...", "connectionId": "...",
"confirmed": true }` removes the connection and keeps tasks and mirrored
  Google events.
- `{ "action": "run", "revision": "...", "connectionId": "..." }` runs a
  full sync immediately.
- `{ "action": "configure", "revision": "...", "reconcileMinutes": 15 }` sets
  the full reconciliation interval in whole minutes (1-1440).

Successful POST responses return the latest revision and safe connection
summaries. Stale configuration returns 409; invalid input returns 400.
Mutations use the same-origin settings protection. Connections are stored in
`data/task-sync.json`; deploy it on persistent storage and use one application
writer.

## Reminder notifications

`GET /api/notifications/key` returns `{ "publicKey": string }`, the VAPID
public key browsers subscribe with. It fails with 503 when the public `ORIGIN`
is not configured as an HTTPS origin in production.

`POST /api/notifications/subscriptions` requires the configured same-origin
`Origin` and a JSON body `{ endpoint, keys: { p256dh, auth }, timeZone,
allDayReminderTime, mutedCalendarIds? }`, where `endpoint` is the HTTPS push endpoint,
`timeZone` an IANA zone, and `allDayReminderTime` an `HH:MM` time.
`mutedCalendarIds` is an optional array of nonempty calendar ID strings, deduplicated
and stored per device; omission means an empty list (all calendars enabled).
It is included in the response. Sending an empty list unmutes every calendar.
It creates
or refreshes the device registration keyed by `endpoint` and returns 201 with
the stored registration without its keys. `DELETE
/api/notifications/subscriptions` with `{ endpoint }` removes a registration
and returns `{ "removed": boolean }`. Malformed bodies return 400.
`POST /api/notifications/test` with `{ endpoint }` pushes a sample reminder to
that registered device only and returns `{ "sent": true }`; an unknown
endpoint returns 404, and an endpoint the push service reports as gone is
unregistered and returns 410.

The server scans items every minute and sends each reminder trigger at most
once per registered device, recording deliveries in
`data/push-deliveries.json`. Registrations the push service reports as gone
(404 or 410) are removed automatically.
Each scan skips a device's muted calendars without changing provider reminders
or delivery to other devices. Unmuting resumes future triggers without replaying
reminders skipped by earlier scans. Test notifications ignore calendar muting.

## Shared calendar presentation

`GET /api/calendar-presentation` returns `{ revision, presentation }`, where
`presentation` contains `version: 1`, ordered `ungrouped` calendar IDs, ordered
`groups: [{ id, name, calendarIds }]`, and `overrides` keyed by calendar ID with
optional `name` and semantic `colour`. Provider metadata is not modified.

`POST /api/calendar-presentation` accepts `{ revision, calendarIds, mutation }`
and returns the updated snapshot. `calendarIds` is the current discovered list;
new IDs are appended to ungrouped and saved absent IDs are retained.
Mutations are:

- `{ type: "create-group", id, name }`
- `{ type: "rename-group", id, name }`
- `{ type: "delete-group", id }`
- `{ type: "move-group", id, beforeId }`
- `{ type: "move-calendar", id, groupId, beforeId }`
- `{ type: "rename-calendar", id, name }`
- `{ type: "colour-calendar", id, colour }`

For `colour-calendar`, pass a palette token to override the colour, or `null`
to restore the provider colour while preserving any custom name.

Use `null` for an ungrouped `groupId` or end-of-list `beforeId`. Group IDs
contain letters, digits, underscores, or hyphens. Colour tokens are `blue`,
`teal`, `green`, `yellow`, `orange`, `red`, `pink`, or `purple`; clients resolve
them against their effective light/dark theme. Deleting a group appends every
saved member to ungrouped in member order, without deleting calendars.
Names must be nonempty. Invalid actions return 400, stale revisions return
409 with `conflict: true`, and persistence failures return 500.
Mutations require the configured same-origin request. Grid visibility and
group collapse are browser-local and are not part of this document.

## Recurrence and action scope

Writable CalDAV events/tasks and Google events accept `recurrenceRule` on
creation or series patches: `{ "frequency": "daily" | "weekly" | "monthly" |
"yearly", "interval"?: positiveInteger }`. Optional `byDay` contains distinct
weekday codes (`SU`, `MO`, `TU`, `WE`, `TH`, `FR`, `SA`) for weekly repeats.
Monthly weekday repeats use one `byDay` plus `bySetPos` (1–5 or -1 for last).
Choose either `count` (a positive integer) or `until` (an inclusive local
`YYYY-MM-DD` date), or omit both for no ending. Timed `until` values are written
as UTC DATE-TIME at the end of that local day; all-day endings remain DATE.
For example, `{ "frequency": "weekly", "interval": 2,
"byDay": ["MO", "WE", "FR"], "count": 10 }` repeats ten times.
Omit the rule to preserve existing
recurrence; send `null` or `{ "frequency": "none" }` to remove it.
`recurrence` is a compatibility alias; `recurrenceRule` takes precedence.

`reminders` is an array of `{ "method": "popup" | "email", "minutes": n }`
with whole minutes from 0 to 527040 (twelve calendar months). Writable CalDAV
events and tasks and Google events accept it on creation and patches; send
the full list, because the server replaces the representable reminders with
exactly that list. Google rejects reminders over 40320 minutes (4 weeks) with 400. Each calendar's `capabilities.reminderLimitMinutes` reports its limit.
Minutes count back from an entry's start, or from a task's due time when it
has no start. On CalDAV, each reminder is a `DISPLAY` or `EMAIL`
`VALARM` with a relative `TRIGGER`; tasks with a `DUE` and no `DTSTART` use
`RELATED=END`.
Alarms the editor cannot represent (audio or procedure actions, or triggers
that resolve after the anchor) are preserved untouched and omitted from
`reminders`. Absolute `DATE-TIME` triggers are reported as the offset from the
entry's anchor. Due-relative alarms on tasks that have a start are reported as
start-relative offsets when representable and replaced on the next reminder
write. Occurrence-scoped patches write alarms only on the detached
occurrence.
Raw `custom` rule strings can be preserved, not newly authored; the editor's
Custom dialog authors the validated structured fields above. Recurring tasks
require an explicit start schedule; due-only tasks must be scheduled before
adding a repeat.

Occurrence patches use `scope: "occurrence"`; series patches use
`scope: "series"`. Repeat-rule changes cannot be occurrence-scoped.
An occurrence edit creates a standalone entry with a new ID and excludes its
original recurrence position from the series. The returned item has no recurrence
metadata or repeat rule; subsequent edits and deletes affect only that entry,
and later series changes do not affect it. Occurrence-scoped task completion
(`status: "COMPLETED"`) also detaches the completed task, including any other
fields in that request. Reopening the independent task keeps it independent;
status-only reopening of an imported linked override retains that link.
Clients must replace the old ID
with the returned ID and refresh the series snapshot. Detachment requires the
loaded occurrence ETag (and Google master `seriesEtag` when available).
Both providers create the independent copy before conditionally excluding the
original occurrence. A rejected exclusion removes the copy where possible;
uncertain writes or failed cleanup are reported explicitly. Refresh before
retrying a partial failure. CalDAV can create the copy in a writable,
item-compatible destination calendar within the same source while excluding
it from the original collection.
Google expanded instances include `seriesEtag`, the loaded master version.
Pass it alongside the instance `etag` for series edits/deletions; the server
checks both loaded versions and sends the target's ETag to Google.

An incompatible recurrence replacement returns HTTP 409 with
`{ "error": string, "affectedOccurrences": string[] }` without changing provider
data. After explicit user confirmation, retry with
`confirmRecurrenceChange: true` and the same ETag. A stale ETag is a conflict,
not permission to discard data; reload and obtain renewed consent.

Deletion accepts an optional JSON body
`{ "scope": "occurrence" | "series" | "future", "etag": string,
"seriesEtag"?: string }`; an `If-Match` header takes precedence over body `etag`.
`future` removes the selected and later open occurrences by original recurrence
position, retaining earlier occurrences and completed-task history.
`series` deletes the entire series including history. Omitted scope retains
legacy behavior: delete an identified occurrence, otherwise the whole item.
Invalid scope returns 400. Scoped recurring deletion requires an occurrence for
`occurrence` and `future`; Google series/future operations require the loaded
master version.

Google future deletion may require multiple conditional requests. If cleanup
fails after the master changes, the API reports the partial failure explicitly;
refresh provider state before retrying.

Protect these routes with the same authenticated HTTPS reverse proxy as the
rest of the app. See [self-hosting](./self-hosting.md).
