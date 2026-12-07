# ZKoyomi

Simple Calendar + Todo App.

## Development

Requires Docker with Compose and [Just](https://just.systems/). The development
environment installs dependencies in containers; no host Node.js or npm is
needed.

```sh
just dev
```

The app is available at http://localhost:5173 and the seeded Radicale CalDAV
server at http://localhost:5232/. The server exposes `events` (VEVENT) and
`tasks` (VTODO) calendars. Both host ports are bound to localhost. Run
`just dev-down` to stop services while retaining their volumes, or
`just dev-reset` to remove the volumes and seeded Radicale data.

### Calendar sources

The server reads `data/sources.json` when it first handles an API request. The
file is ignored by git because it may contain provider credentials. It must be
a JSON array; each entry has a stable `id`, a `provider` (`caldav` or `google`),
and a display `name`.

For the seeded development Radicale server, the app uses
`CALDAV_URL=http://radicale:5232/` as a development source when
`data/sources.json` is absent. To configure it explicitly, create:

```json
[
	{
		"id": "radicale-dev",
		"provider": "caldav",
		"name": "Radicale development",
		"url": "http://radicale:5232/",
		"authMethod": "Basic",
		"username": "dev",
		"password": "dev",
		"calendars": [
			{ "name": "Events", "url": "events/", "components": ["VEVENT"] },
			{ "name": "Tasks", "url": "tasks/", "components": ["VTODO"] }
		]
	}
]
```

CalDAV entries accept `url`, optional `username` / `password`, `authMethod`
(`Basic`, `Digest`, or `Bearer`), and optional `accessToken` and
`displayTimeZone`. Optional `calendars` can pin calendar name, URL, supported
`components`, color, and read-only state; this is useful for minimal servers
such as the seeded Radicale instance. Google entries accept `accessToken` or `refreshToken`, and
optional `clientId` / `clientSecret`. The Google API adapter can use these
credentials directly; interactive OAuth setup and token acquisition are not
part of this change. A missing source file without `CALDAV_URL` means no
configured sources; malformed JSON or invalid fields produce a server
configuration error.

The read API contracts are:

- `GET /api/calendars` → `{ "sources": Source[], "calendars": Calendar[] }`
- `GET /api/items?from=<ISO>&to=<ISO>` → `CalendarItem[]`; `start`, `end`, and
  `task.completedAt` are serialized as Temporal strings.

`PATCH /api/items/:id` accepts an `ItemPatch` plus optional `calendarId` for a
same-source calendar change; targets from another source are rejected.
`POST /api/items` accepts `{ calendarId, title, allDay, start, end, kind }`
and returns the created `CalendarItem` with Temporal values serialized as
strings. `DELETE /api/items/:id` returns `204 No Content` after deletion.
Errors use a non-2xx status and JSON
`{ "error": string, "conflict"?: true }`; provider precondition failures use
HTTP 409 and set `conflict: true`.

Run checks in Docker:

```sh
just check
just test
just lint
```

`just test` includes the CalDAV integration tests and starts Radicale as needed.
Run browser tests with:

```sh
just test-e2e
```

Run every check and test suite with `just validate`.

## Production build

Use `just prod-build` to build the image without starting the app, or
`just prod-up` to build and start the production service:

```sh
just prod-up
```

The app is built with SvelteKit and served in production with `adapter-node` on
http://localhost:3000. The compose service persists application data in
`./data`. Stop it with `just prod-down`; follow its logs with `just prod-logs`.
