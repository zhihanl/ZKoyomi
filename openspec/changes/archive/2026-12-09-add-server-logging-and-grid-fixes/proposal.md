# Proposal

## Why

Diagnosing the production instance is currently guesswork: the server logs almost nothing, unexpected provider failures are reduced to a generic "Calendar provider request failed" response with the real cause discarded, and the few lines that are logged carry neither a timestamp nor a level. The same investigation surfaced three user-visible defects: Google Calendar ranges containing a recurring instance whose master series no longer exists failed outright, the toolbar's view dropdown clipped its label on browsers with different font metrics or native select chrome, and the time grid's vertical scrollbar narrowed the grid so its day columns drifted out of alignment with the fixed day headings on browsers that draw classic scrollbars.

## What Changes

- The server logs every operation with structured, leveled lines: each line carries an ISO timestamp, a level (DEBUG, INFO, WARN, ERROR), a subsystem scope, a message, and `key=value` details such as source and calendar identifiers, item counts, HTTP statuses, and durations. Covered operations include every API request and its response status, calendar discovery, item/task/search loads, provider cache hits and misses, CalDAV connections and fetches, Google calendar listings, event fetches (incremental or full, pages, sync-token fallbacks), mirrored task-event listings and writes, Google authorization and token refreshes, connection add/update/remove/rename and calendar selection, task-sync runs and what they reconciled, and reminder scans, deliveries, and device registrations.
- Unexpected errors behind a generic 502 are now logged with their real message, status or code, and stack trace, so a provider failure can be diagnosed from the container log instead of only the user-facing message.
- `LOG_LEVEL` controls verbosity across the whole server (`debug` by default, or `info`, `warn`, `error`); it previously only affected CalDAV discovery messages. Log lines never include credentials or tokens: CalDAV failures are reduced to a sanitized reason, OAuth callback parameters are masked, and connections appear by their IDs.
- Google Calendar ranges containing a recurring instance whose master series no longer exists (for example after a historical "this and following" split) now load; the orphaned instance is shown standalone instead of the whole range failing with "Provider request failed".
- The calendar toolbar's view dropdown (Day, 3 days, Week) is sized by its current label's rendered width with a consistent chevron, so the label is never clipped regardless of browser font metrics or native select styling.
- The time grid scrolls without a visible scrollbar, so its day columns stay exactly aligned with the fixed day headings and all-day row on browsers that draw classic, space-taking scrollbars.

## Capabilities

### New Capabilities

- `server-logging`: structured, leveled server log output covering API requests, provider operations, background workers, and configuration changes without exposing secrets.

### Modified Capabilities

- `calendar-view`: the view dropdown fits its label on every browser; the time grid has no visible scrollbar so columns align with the headings; Google ranges tolerate recurring instances whose master is gone.

## Impact

- New `src/lib/server/log.ts` logger used by the server hooks, error response helper, calendar service, provider cache, CalDAV and Google providers, Google auth, source repository and loader, task-sync worker and runner, and reminder worker, subscriptions, and transport wiring; existing `console` calls in those modules are replaced.
- `src/hooks.server.ts` gains request/response and unhandled-error logging and a startup banner.
- Google provider master lookup tolerates 404/410; calendar toolbar and application shell styles.
- Unit tests for the logger, the orphaned-master behaviour, and updated assertions for the new log format; self-hosting and development documentation describe the log format, levels, and logging conventions.
