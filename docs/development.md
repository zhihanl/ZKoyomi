# Development

[Back to README](../README.md)

Requires Docker with Compose and [Just](https://just.systems/). The development
environment installs dependencies in containers; no host Node.js or npm is
needed. Its development image includes Git for isolated release-workflow tests.

```sh
just dev
```

The app is available at http://localhost:5173 and the seeded Radicale CalDAV
server at http://localhost:5232/. The seeded `calendar` collection supports
both events (VEVENT) and tasks (VTODO), stored as separate calendar objects.
Both host ports are bound to localhost. Run `just dev-down` to stop services
while retaining their volumes, or `just dev-reset` to remove the volumes and
seeded Radicale data.

With no `ORIGIN` configured, source settings also accept requests from
http://127.0.0.1:5173. An explicitly configured `ORIGIN` remains the only
allowed settings origin.

Existing development volumes retain the previous `events` and `tasks`
collections; they are not migrated or deleted. The default source points
to `calendar/`, so entries in the old collections will not appear unless you
configure those collections explicitly. An existing `data/sources.json`
remains authoritative and must be updated separately if you want to use the
new collection. See [calendar source configuration](./calendar-sources.md).

## Logging

Server code logs through `createLogger(scope)` from `src/lib/server/log.ts`
rather than `console` directly. Each line is emitted as
`<ISO timestamp> <LEVEL> [<Scope>] <message> key=value …`, and `LOG_LEVEL`
(`debug` by default) filters it; see [self-hosting](./self-hosting.md#logging)
for the levels and subsystems. Pass structured values as the `details` object
instead of interpolating them into the message, use `describeError(error)` for
error details and `elapsed(startedAt)` for durations, and never log
credentials or tokens: identify connections by their IDs and reduce provider
failures to a sanitized reason or status code.

## Testing and formatting

Run checks in Docker:

```sh
just check
just test
just lint
```

`just test` runs the unit tests and the CalDAV integration tests against the
seeded Radicale server in a few seconds. Pass test paths to run a focused
selection, for example `just test tests/unit/server/google-auth.test.ts`. The
development Radicale server disables authentication; negative authentication
tests use mocks. Format changed files with `just format <paths>`. Every
app-based recipe reinstalls dependencies only when `package-lock.json` changed
(`scripts/install-deps.sh`).

Browser tests run with `just test-e2e`, or with test paths for a focused run,
for example `just test-e2e tests/e2e/mini-calendar.spec.ts`. Playwright serves
the production build and runs two projects: `mocked`, every test that stubs
`/api/*` with `page.route`, in parallel on half the cores; then `radicale`,
tests whose titles carry `@radicale` because they read or write the shared
seeded server, one at a time. Tag any new test that touches the real API with
`@radicale`. Because the production server is used, requests made with
`page.request` need a JSON body or content type (see `deleteItem` in
`tests/e2e/fixtures.ts`), and colour assertions should compare computed styles
rather than minified source values.

The release-workflow tests (`tests/workflow/`) spawn git and tool shims and
are slow; run them with `just test-workflow`. `just validate` runs them only
when `scripts/`, the `justfile`, or the Compose files changed since the last
release tag.

`just validate` runs everything cheapest first: unit and integration tests,
lint, Svelte/TypeScript checks, the workflow tests when gated in, then the
browser projects. Run app-based recipes sequentially: they share the
development dependency volume.

Browser tests are kept to roughly one per capability requirement covering its
primary scenario; logic beyond that belongs in unit tests. `just lint` also fails
when a file under `src/` grows past 800 lines (1,000 for `AppShell.svelte`);
split along a component's sections or extract a rune module instead of raising
the limit in `scripts/check-file-sizes.sh`. Styles shared by several
components, or by the sections of a split component, live in `src/app.css`
with a component-root prefix (for example `.quick-entry .dot`,
`.source-controls :where(button)`); keep component style blocks for rules only
that component's own markup uses, since a Svelte style block never reaches
child components. The production image
is cross-built: the application bundle and runtime dependencies are produced
once on the build machine and copied into both architecture images, which
`tests/unit/native-dependencies.test.ts` keeps safe by rejecting runtime
dependencies with platform-specific code.

## Repository layout

- `src/`: application code.
- `tests/`: unit, integration, and browser tests and fixtures.
- `static/`: public assets.
- `docs/`: detailed project guides.
- `examples/self-hosting/`: standalone published-image Compose and environment examples.
- `docker/`: development/production Compose configurations, development image,
  and Radicale configuration and seed.
- `scripts/`: archive and release automation.
- `openspec/`: specifications and archived changes.

Standard package, framework, and tool configuration files stay at the root,
along with the production Dockerfile, Just recipes, license, and changelog.

The Just recipes use `--project-directory .` so relocated Compose files retain
the repository-root build context, bind mounts, `.env` lookup, and existing
project/volume names. Prefer the recipes; equivalent direct commands must
include that flag and run from the repository root:

```sh
docker compose --project-directory . -f docker/compose.dev.yaml config
```

For app-only development against separately configured calendar providers,
use `docker/compose.app-dev.yaml` with the same project-directory flag. It
does not start or seed Radicale.
