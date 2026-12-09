# Tasks

## 1. Structured server logger

- [x] 1.1 Add `src/lib/server/log.ts` with `createLogger(scope)` (debug/info/warn/error/child), a `LOG_LEVEL`-driven filter defaulting to `debug`, the `<ISO timestamp> <LEVEL> [<Scope>] <message> key=value` line format with quoting, masking of credential-like detail keys, and the `describeError`, `elapsed`, and `redactUrl` helpers; verify with unit tests for the line format, quoting and masking, level routing to the matching `console` method, `LOG_LEVEL` parsing, child scopes, URL redaction, and error description.
- [x] 1.2 Log the request lifecycle and unhandled errors in `src/hooks.server.ts` (start and completion lines by status class, quiet static paths, framework 404s at DEBUG, stack traces for unknown errors) and a start-up line with the configured level; verify against the running container that `/api/items`, a 400, and an unknown route produce the expected lines.
- [x] 1.3 Make `errorResponse` log unknown errors with message, status or code, and stack, 5xx `HttpError`s at ERROR, and 4xx at DEBUG.

## 2. Instrument operations

- [x] 2.1 Instrument the calendar service (discovery, item/task/search loads with counts and durations, per-calendar load failures, INFO-level create/patch/delete, listener failures) and the provider cache (hit, miss, stale background refresh, invalidation); verify in the container log that one `/api/items` request is traceable from HTTP through cache and provider and back.
- [x] 2.2 Instrument the CalDAV provider (connection attempts, discovery, connection test, range and task fetches including version-based reuse, sync snapshot) through the shared logger with sanitized failure reasons, wrapping unknown fetch failures into an `HttpError`; replace the ad hoc `LOG_LEVEL` check; update the discovery log assertions in `tests/unit/server/providers/caldav.test.ts` to the new format and verify they pass.
- [x] 2.3 Instrument the Google provider (calendar listing, event fetch mode, pages, counts, sync-token fallback, orphaned masters, mirrored task-event listing and writes) and Google auth (authorization start, callback rejections and cancellation, code exchange failure, connection authorized, token refresh events, session readiness and failures); verify with the existing Google provider and auth unit tests.
- [x] 2.4 Instrument the task-sync worker and runner (tick, run start/finish/failure with duration, joined and paused runs, why a run reconciled or skipped, created/updated/deleted/unchanged summary, health-state save failures) and route the existing per-task issue warnings through the logger; update the log assertions in the task-sync worker and connection tests and verify they pass.
- [x] 2.5 Instrument the reminder worker (window reloads, tick summaries, each sent reminder, expired and failed deliveries, start and stop), the subscription repository (registration saved and removed), and the test notification path, keeping the injectable `log` dependency compatible with existing tests; verify with the push worker and repository unit tests.
- [x] 2.6 Instrument source loading and the source repository (configuration loaded, written, or failed; connection added, updated, removed, renamed; calendar selection; token refresh stored or discarded).
- [x] 2.7 Document the log format, subsystems, levels, and secret handling in `docs/self-hosting.md` and the logging conventions for contributors in `docs/development.md`.

## 3. Defects found while investigating

- [x] 3.1 Make `fetchGoogleItems` treat a 404 or 410 on a recurring master lookup as an absent master and map the instance standalone, counting and logging the occurrence; verify with unit tests that a range with an orphaned instance and an ordinary event returns both and that a 500 on the master still fails the range.
- [x] 3.2 Replace the view dropdown's hard-coded per-option widths with a label-sized wrapper (hidden sizer span, `appearance: none` select filling the wrapper, overlaid theme-coloured chevron); verify in the browser that each option's width follows its label with no overflow, the control stays 28px tall and aligned with its neighbours, and the toolbar height assertion in the calendar browser spec still holds.
- [x] 3.3 Hide the time grid's scrollbar (`scrollbar-width: none` and `::-webkit-scrollbar { display: none }`); verify in the browser with a forced classic scrollbar that day headings and day columns have identical left edges and that wheel scrolling still moves the grid.

## 4. Verification

- [x] 4.1 Format changed files, run ESLint and `svelte-check`, and run the server unit and integration suites; confirm the only failures (`tests/unit/workflow.test.ts` timeouts) also fail on the untouched baseline.
- [x] 4.2 Validate the change with `openspec change validate add-server-logging-and-grid-fixes --strict`.
