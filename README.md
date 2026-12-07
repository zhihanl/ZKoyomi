# ZKoyomi

Simple Calendar + Todo App.

## Development

Requires Docker with Compose. The development environment installs dependencies
in containers; no host Node.js or npm is needed.

```sh
docker compose -f compose.dev.yaml up
```

The app is available at http://localhost:5173 and the seeded Radicale CalDAV
server at http://localhost:5232/. The server exposes `events` (VEVENT) and
`tasks` (VTODO) calendars. Both host ports are bound to localhost. Stop the
services with `docker compose -f compose.dev.yaml down`; add `-v` to remove the
seeded Radicale data and named volumes.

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

Run checks in the app container:

```sh
docker compose -f compose.dev.yaml exec app npm run check
docker compose -f compose.dev.yaml exec app npm test
docker compose -f compose.dev.yaml exec app npm run lint
```

Run browser tests in the Playwright container:

```sh
docker compose -f compose.dev.yaml --profile test run --rm e2e
```

## Production build

```sh
docker compose up -d --build
```

The app is built with SvelteKit and served in production with `adapter-node` on
http://localhost:3000. The compose service persists application data in
`./data`.
