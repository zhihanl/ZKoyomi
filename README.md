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
optional `clientId` / `clientSecret`. Existing credentials remain supported;
new Google connections use Sign in with Google as described below. A missing source file without `CALDAV_URL` means no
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

### Settings

Open Settings using the small cog at the bottom-right of the left calendar
sidebar, or the Settings button in the mobile toolbar. The popup has General
and Sources sections; Escape closes it and calendar shortcuts are suspended
while it is open.

General preferences apply immediately and persist only in the current
browser. Defaults are Monday week start, System theme, Automatic browser time
zone, and 15-minute snapping. Choose any weekday, System/Light/Dark, an IANA
display time zone, or 5/10/15/30/60-minute snapping. A zone change changes
display, not stored event instants or all-day dates. Snapping applies to
creation/movement/resizing; the minimum resize length is one interval.
Existing zoom and visibility preferences are retained. Invalid saved
preferences or unavailable browser storage produce a visible warning; valid
in-memory preferences remain usable.

Sources manages multiple named CalDAV and Google Calendar connections shared
by everyone using the app. CalDAV supports Basic, Digest, and Bearer
authentication. Edit credentials using explicit Keep/Replace/Clear actions;
stored secrets are never shown. Test connection checks the draft without
saving it. Save applies configuration without a restart. Removal requires
confirmation and only removes local configuration and cached data, never
remote calendars, events, or tasks.

Source mutations use configuration revisions. If another save wins, reload
Sources before retrying the edit. A save can succeed while provider refresh
fails; the UI distinguishes those outcomes and prunes affected stale items.
Reload Sources reloads the configuration list; close/reopen or reload the
calendar to retry a failed provider refresh.

The first settings save writes the effective connection list (including the
development Radicale fallback, unless removed) to `data/sources.json`. The
file then becomes authoritative. Existing IDs and optional pinned calendar
metadata are preserved on edits. Run only one app instance writing this file,
and coordinate manual edits with the running app. Back up the file before
deployment changes. Writes use restrictive file permissions and atomic
same-directory replacement; ensure the app user can write the mounted data
directory and the filesystem supports file/directory flushing. Credentials
remain plaintext server-side in this file: protect mounted data and backups.

### Google Calendar OAuth

Configure a Google OAuth web client and enable the Google Calendar API.
Provide `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `ORIGIN` as runtime
environment variables (or in an ignored `.env` file for production Compose).
`ORIGIN` is the canonical public origin, for example
`https://calendar.example.com`, without a path. Register exactly:

```text
https://calendar.example.com/api/sources/google/callback
```

The app requests `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
and `https://www.googleapis.com/auth/calendar.events` for existing discovery
and event writes, plus offline access and renewed consent. Configure the consent screen
and allowed test users as required by Google. A testing-mode consent app may
have expiring grants. In Sources, choose Sign in with Google for each new
connection; use Reconnect to retain a connection's ID and name. Tokens stay
server-side, refresh updates are persisted, and revoked grants require
reconnection. Removing a local connection does not revoke unrelated Google
grants.

Production **must** sit behind an authenticated HTTPS reverse proxy protecting
the entire app, including all API routes and the Google callback. Prevent
direct access to the upstream; production Compose binds port 3000 to localhost.
There is no application sign-in or per-user source ownership. The app rejects
cross-origin settings mutations in addition to proxy authentication; arbitrary
forwarded hosts are not trusted for OAuth redirects. CalDAV endpoints may be
private-network servers, so only trusted administrators should manage sources.
For development the default origin is `http://localhost:5173`; configure
`ORIGIN` if accessing the dev app at another origin.

Live deployment checklist (requires real credentials and a Google account):

1. Confirm an unauthenticated request to the app, source APIs, and callback
   is denied by the proxy; confirm the upstream is not publicly reachable.
2. Connect Google, confirm calendars/events load, and rename the connection.
3. Confirm token refresh persists and the account remains usable after restart.
4. Reconnect and verify the source ID/name are unchanged; add a second account.
5. Cancel consent and verify existing connections remain unchanged. Revoke a
   grant in Google and verify the app reports reconnection is needed.
6. Remove one local connection and verify remote events are unchanged.

Automated tests mock Google authorization and token responses; they do not
verify live consent, Google's deployment configuration, or proxy authentication.

Run checks in Docker:

```sh
just check
just test
just lint
```

`just test` includes the CalDAV integration tests and starts Radicale as needed.
Pass test paths to run a focused selection, for example
`just test tests/unit/server/google-auth.test.ts`. The development Radicale
server disables authentication; negative authentication tests use mocks.
Format changed files with `just format <paths>`.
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
