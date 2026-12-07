# Calendar API

[Back to README](../README.md)

The read API contracts are:

- `GET /api/calendars` returns `{ "sources": Source[], "calendars": Calendar[] }`.
- `GET /api/items?from=<ISO>&to=<ISO>` returns `CalendarItem[]`; `start`, `end`,
  and `task.completedAt` are serialized as Temporal strings.

`PATCH /api/items/:id` accepts an `ItemPatch` plus optional `calendarId` for a
same-source calendar change; targets from another source are rejected.
`POST /api/items` accepts `{ calendarId, title, allDay, start, end, kind }`
and returns the created `CalendarItem` with Temporal values serialized as
strings. `DELETE /api/items/:id` returns `204 No Content` after deletion.
Errors use a non-2xx status and JSON
`{ "error": string, "conflict"?: true }`; provider precondition failures use
HTTP 409 and set `conflict: true`.

Protect these routes with the same authenticated HTTPS reverse proxy as the
rest of the app. See [self-hosting](./self-hosting.md).
