# Self-hosting

[Back to README](../README.md)

## Published image with Docker Compose

Requires Docker with Compose and an authenticated HTTPS reverse proxy on the
same host. ZKoyomi has no built-in login or per-user source ownership; protect
the entire app, including API routes and the Google callback.

Use the [Compose example](../examples/self-hosting/compose.yaml) and
[environment example](../examples/self-hosting/.env.example) to deploy the
published image without building from source. From the repository root, copy
them into a separate deployment directory:

```sh
mkdir -p ~/zkoyomi
cp examples/self-hosting/compose.yaml ~/zkoyomi/compose.yaml
cp examples/self-hosting/.env.example ~/zkoyomi/.env
cd ~/zkoyomi
```

Edit `.env` and set `ORIGIN` to your public HTTPS URL, without a trailing slash
or path, for example `https://calendar.example.com`. The Google variables may
remain blank for CalDAV-only installations. For Google sign-in, supply your
OAuth client ID and secret and register exactly
`https://calendar.example.com/api/sources/google/callback`, replacing the domain
with your own. See [Google Calendar OAuth](./google-calendar.md) for details.
Keep `.env` private and out of version control.

The example uses `zhihanl43/zkoyomi:latest`; replace `latest` with a published
version tag for predictable upgrades. Start the app:

```sh
docker compose pull
docker compose up -d
docker compose logs -f app
```

Configure your reverse proxy to forward to `http://127.0.0.1:3000`. The upstream
port is bound to localhost and must not be exposed publicly. Open your public
URL and add your existing CalDAV server under **Settings -> Sources**, or sign
in with Google. The example does not run a CalDAV server. CalDAV URLs must be
reachable from inside the app container; `localhost` there means the container
itself, not the Docker host.

## Logging

The server writes one line per event to the container log, each prefixed with
an ISO timestamp, the level, and the subsystem, followed by `key=value` details:

```text
2026-12-09T20:25:10.633Z DEBUG [HTTP] → GET /api/items?from=2026-12-07T00%3A00%3A00Z&to=2026-12-14T00%3A00%3A00Z route=/api/items
2026-12-09T20:25:10.723Z DEBUG [CalDAV] Fetched range source=radicale-dev calendar=caldav:… from=2026-12-07T00:00:00Z to=2026-12-14T00:00:00Z objects=34 items=40 duration=90ms
2026-12-09T20:25:10.723Z DEBUG [HTTP] ← GET /api/items?… status=200 duration=92ms
2026-12-09T20:25:10.767Z WARN  [HTTP] ← GET /api/items?from=bad status=400 duration=0ms
2026-12-09T20:26:02.104Z ERROR [Google] Fetching events failed source=… calendar=… from=… to=… pages=1 duration=312ms error="Not Found" code=404
```

Subsystems include `HTTP` (every API request and its status), `API` (rejected
and unexpected errors), `Calendar` (item, task, and search loads), `Cache`,
`CalDAV`, `Google` and `Google:auth` (provider calls, sync-token fallbacks,
token refreshes), `Sources` (connection changes), `TaskSync` (each run and what
it reconciled; a task that cannot be mirrored is logged once at WARN with
`status`, `start`, `due`, `duration`, `occurrence`, and `url` details), and
`Reminders` (device registrations, scans, deliveries).

Set `LOG_LEVEL` in `.env` to `debug` (default), `info`, `warn`, or `error` and
recreate the container. `debug` traces every request and provider call with
timings; `info` keeps lifecycle events, writes, and sync summaries; `warn` and
`error` keep only problems. Log lines never contain credentials or tokens:
CalDAV failures are reduced to a sanitized reason, OAuth callback parameters
are masked, and connections are identified by their IDs. Calendars and items
appear as the same opaque identifiers the browser uses in API URLs.

## Persistence and upgrades

The `zkoyomi-data` named volume persists connection settings and credentials,
including Google tokens; protect and back it up. Calendar events and tasks
remain on their remote providers. Shared sidebar groups, order, display names,
and colour choices are stored in `data/calendar-presentation.json` inside the
same persistent data directory; include it in backups. It is created on the
first sidebar customisation. Visibility and group collapse remain browser-local.
Task calendar sync connections and their health are stored in
`data/task-sync.json` in that same volume. Include it in backups. Mirroring is
recomputed from the CalDAV tasks on every run, so restoring an older file is
safe: the next sync corrects the mirrored Google events.
Reminder notifications store the server's VAPID signing keys in
`data/push-keys.json`, registered devices in `data/push-subscriptions.json`,
and a one-week delivery ledger in `data/push-deliveries.json`. Include the
keys and subscriptions in backups: losing `push-keys.json` invalidates every
registered device, which must then disable and re-enable notifications.
Alternatively set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and optionally
`VAPID_SUBJECT` in `.env` to manage keys yourself; rotating keys also requires
devices to re-enable. Push services receive `VAPID_SUBJECT` (a `mailto:` or
HTTPS URL identifying the operator) as the sender identity; when it is unset,
ZKoyomi uses the HTTPS `ORIGIN` instead. Apple's push service rejects
placeholder identities, so if the reminder log shows `Push service responded
with 403 (BadJwtToken)` for `web.push.apple.com`, set `VAPID_SUBJECT` to a real
address or make sure `ORIGIN` is an HTTPS URL. Changing the subject does not
require devices to re-enable notifications.
Push registration needs the HTTPS `ORIGIN`; on iOS and iPadOS, notifications
work only after adding ZKoyomi to the Home Screen. ZKoyomi has no accounts, so
every registered device receives every reminder from enabled calendars.
Task sync and reminder delivery assume one application writer. Do not run
multiple app replicas against the same data directory; use one server
instance for its background workers and file-backed state.
Remote CalDAV and Google data are not included in the volume backup.
Stop the app with `docker compose down`;
do not add `--volumes` unless you intend to delete its saved configuration.
To upgrade, update the image tag if pinned, then run `docker compose pull`
followed by `docker compose up -d`.

Only trusted administrators should manage sources. Connections are shared
by everyone using the app, and CalDAV endpoints may be private-network servers.
See [source configuration](./calendar-sources.md) and
[settings](./user-guide.md#settings) for credential storage and persistence.

## Production build from source

From the repository root, use `just prod-build` to build the image without
starting the app, or `just prod-up` to build and start the production service:

```sh
just prod-up
```

Configure `ORIGIN` and optional Google OAuth variables in a root `.env` file.
The authentication and HTTPS proxy requirements above also apply to this setup.

The app is built with SvelteKit and served in production with `adapter-node` on
http://localhost:3000. The [production Compose configuration](../docker/compose.prod.yaml)
persists application data in `./data` at the repository root. Ensure it is
writable by the container's `node` user. Stop it with `just prod-down`; follow
its logs with `just prod-logs`. These commands build and run locally without
publishing images.
