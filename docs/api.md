# Calendar API

[Back to README](../README.md)

The read API contracts are:

- `GET /api/calendars` returns `{ "sources": Source[], "calendars": Calendar[] }`.
- `GET /api/items?from=<ISO>&to=<ISO>` returns `CalendarItem[]`; `start`, `end`,
  `task.start`, `task.due`, and `task.completedAt` are serialized as Temporal
  strings. Undated tasks have `start` and `end` of `null`, `allDay: false`, and
  `task.timing` of `"undated"`; they never appear in range results.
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

`PATCH /api/items/:id` accepts an `ItemPatch` plus optional `calendarId` for a
same-source calendar change; targets from another source are rejected. A task
patch with `start` and `end` both `null` (and no `allDay`) clears its dates;
this is rejected for events, for recurring tasks, and when only one is `null`.
Completing one occurrence of a recurring task uses `scope: "occurrence"`.
`POST /api/items` accepts `{ calendarId, title, allDay, start, end, kind }`;
task drafts may omit both `start` and `end` (or send `null`) to create an
undated task. It returns the created `CalendarItem` with Temporal values serialized as
strings. `DELETE /api/items/:id` returns `204 No Content` after deletion.
Errors use a non-2xx status and JSON
`{ "error": string, "conflict"?: true }`; provider precondition failures use
HTTP 409 and set `conflict: true`.

Protect these routes with the same authenticated HTTPS reverse proxy as the
rest of the app. See [self-hosting](./self-hosting.md).
