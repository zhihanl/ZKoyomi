# ZKoyomi

Simple Calendar + Todo App.

## Development

Requires Docker with Compose and [Just](https://just.systems/). The development
environment installs dependencies in containers; no host Node.js or npm is
needed. Its development image includes Git for isolated release-workflow tests.

```sh
just dev
```

The app is available at http://localhost:5173 and the seeded Radicale CalDAV
server at http://localhost:5232/. The seeded `calendar` collection supports
both events (VEVENT) and tasks (VTODO), stored as separate calendar objects.
Both host ports are bound to localhost. Run
`just dev-down` to stop services while retaining their volumes, or
`just dev-reset` to remove the volumes and seeded Radicale data.

Existing development volumes retain the previous `events` and `tasks`
collections; they are not migrated or deleted. The default source now points
to `calendar/`, so entries in the old collections will not appear unless you
configure those collections explicitly. An existing `data/sources.json`
remains authoritative and must be updated separately if you want to use the
new collection.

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
			{
				"name": "Calendar",
				"url": "calendar/",
				"components": ["VEVENT", "VTODO"]
			}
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

### Entry editor

Creating or opening an entry shows a floating editor near its calendar block
when space allows, with a viewport-centered fallback when no visible block is
available.
The calendar stays visible, and the unsaved block reflects valid title and
schedule edits; invalid or incomplete date/time values keep the last valid
preview and show validation feedback. Click outside the editor or press Escape
to close it.

The editor currently supports title, calendar, event/task type for new entries,
all-day status, start/end, location, and description where the selected
provider supports them, plus task completion. Google events also support
availability and visibility controls; these are event-only and are unavailable
for CalDAV calendars. Blank location and description fields clear those values;
omitted API patch fields preserve existing values. Existing entry types cannot
be changed.

Google events expose time-zone, common recurrence, reminder, and participant
controls where supported. Their time fields use the editor's selected zone;
CalDAV time fields use the calendar display zone. Editing text preserves the
scheduled instants. Time-zone changes preserve the represented instant;
all-day entries remain date-based. Supported recurrence choices cover daily,
weekly, monthly, and yearly rules; complex provider rules remain read-only and
are preserved unless explicitly replaced. CalDAV VEVENT/VTODO fields and
VALARM data are preserved, while unsupported controls are omitted or identified
as provider limitations.

Participant changes are kept separate from ordinary event edits. Google sends
no participant notification unless the editor explicitly confirms the change;
the confirmation explains that invitations or updates may be sent. CalDAV
participant scheduling is not controlled by this app. Declining confirmation
keeps the draft and issues no notification-triggering provider operation.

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

## Changelog and archiving

[CHANGELOG.md](./CHANGELOG.md) keeps pending release notes under **Unreleased**.
Each entry contains the reviewed bullets from an OpenSpec proposal's
`## What Changes` section and a link to that archived proposal. Preserve its
`openspec-archive` identity comment when editing wording; it prevents duplicate
entries, including after release. Initial notes describe existing archived work,
not previously published versions.

Archive through Just, including when using `/openspec archive` with an agent:

```sh
just archive <change-name>
just archive <change-name> true # Explicitly skip spec synchronization.
```

The default preserves OpenSpec validation and spec synchronization. Archiving
updates Unreleased but does not commit, push, or publish an image. Direct
`openspec archive` calls bypass this wrapper and are outside the supported
project workflow. `just changelog-init` initializes history once for repositories
without a changelog; it refuses to replace an existing file.

If OpenSpec completes but changelog persistence fails, rerun the same command
to finish the pending note update without archiving again. Pending information
is kept in Git-local `zkoyomi-workflow` metadata, not committed or built into
images. If the changelog or source/specs changed during a pending operation,
the wrapper stops rather than overwriting edits; inspect and reconcile those
changes first.

## Releases

Requires host Git, Just, Docker with Buildx, a clean `main` branch equal to
`origin/main`, a configured Git author, nonempty Unreleased notes, and Docker Hub
credentials with push access to `zhihanl43/zkoyomi`. Commit implementation and
archive changes before releasing. No host Node.js/npm is required.

Authenticate through Docker's interactive credential handling, never through
tokens in command arguments, repository files, or build arguments:

```sh
just registry-login
```

The selected builder must support `linux/amd64` and `linux/arm64`. Docker Desktop
normally provides emulation; native builders are also supported. If a suitable
builder is not already selected, create and select a container-backed builder
once:

```sh
just release-builder
```

An existing builder with that name causes an explicit error; do not recreate or
remove builders in use by other work. The release command bootstraps and checks
the selected builder. Authentication configuration is checked before preparation,
but registry write permission can only be confirmed when pushing.

Release with one command:

```sh
just release patch
just release minor
just release major
```

The existing `package.json` version is authoritative and must match both
lockfile version locations. Starting from `0.0.1`, a patch release is `0.0.2`,
a minor release is `0.1.0`, and a major release is `1.0.0`; this does not claim
that `0.0.1` was already published.

The command runs `just validate`, finalizes Unreleased notes into a UTC-dated
version section, commits only the two package files and changelog, and creates
an annotated `vX.Y.Z` Git tag. It builds the existing production Dockerfile
locally for both architectures and publishes `zhihanl43/zkoyomi:X.Y.Z` with
version/revision labels. After verifying the registry digest, runtime platforms,
and provenance, it atomically pushes the release commit and tag to `origin`.
Only then does it promote `zhihanl43/zkoyomi:latest` to that same verified digest,
without rebuilding.

There is no `dev` tag, CI publishing, or GitHub Release page. Local
`just prod-build` and `just prod-up` still build/run locally without publishing.
Existing Git/image version tags are rejected rather than overwritten. Use one
authorized publisher: local locks cannot serialize separate clones or external
registry writers. Registry-side immutability for version tags can provide extra
protection, but must exclude the moving `latest` tag.

### Release recovery

Git and Docker Hub cannot be updated in one transaction. A failure is reported
as incomplete, with its last verified stage; do not blindly request another bump.
Pending state, original/expected metadata, and the verified digest are kept under
Git-local `zkoyomi-workflow/release`. No credentials are stored there.

```sh
just release-resume <pending-version>
```

- Preflight/validation failure: no release was prepared; fix the cause and rerun
  `just release <bump>`.
- Partial metadata preparation: recovery accepts only original or expected
  release-file content and finishes the same version/date.
- Version build/push failure: recovery inspects registry reality before deciding
  whether a build is needed. An existing version must match the recorded release
  source/platforms; a verified published digest is reused, never rebuilt.
- Git push failure: the version image may already exist; recovery finishes the
  atomic Git push without another commit or build.
- Latest failure: version and Git publication remain intact; recovery promotes
  and verifies the same digest.

Recovery refuses unrelated edits, mismatched tags/images, or a main branch that
advanced beyond the pending release. Inspect conflicting or incomplete state
before retrying; do not delete published tags, force-push, or manually overwrite
immutable versions. A workflow lock is never automatically stolen: inspect its
recorded owner and confirm no process is active before removing a stale lock.

The workflow tests use temporary Git repositories and local bare remotes, with
Docker/OpenSpec publication mocked. They do not log in, push to the real Git
remote, publish a real Docker Hub image, or prove live registry permissions.
