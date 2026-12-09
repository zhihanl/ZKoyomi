# server-logging Specification

## Purpose

TBD - created by archiving change add-server-logging-and-grid-fixes. Update Purpose after archive.

## Requirements

### Requirement: Structured log lines

Every server log line SHALL consist of an ISO 8601 UTC timestamp, a level (DEBUG, INFO, WARN, or ERROR), a bracketed subsystem scope, a message, and zero or more `key=value` details, in that order. Values containing whitespace, quotes, or `=` SHALL be quoted; undefined values SHALL be omitted.

#### Scenario: Provider fetch line

- **WHEN** the CalDAV provider finishes fetching a range
- **THEN** a line such as `2026-12-09T20:25:10.723Z DEBUG [CalDAV] Fetched range source=radicale-dev calendar=… from=… to=… objects=34 items=40 duration=90ms` is written

#### Scenario: Quoted detail

- **WHEN** a detail value contains a space, for example an error message
- **THEN** it is written as `error="Provider request failed"`

### Requirement: Log level control

The `LOG_LEVEL` environment variable SHALL select the minimum level written: `debug` (default), `info`, `warn`, or `error`, case-insensitively. Unknown or empty values SHALL behave as `debug`. The level SHALL apply to every subsystem.

#### Scenario: Info level

- **WHEN** `LOG_LEVEL=info` is set
- **THEN** DEBUG lines from every subsystem are suppressed and INFO, WARN, and ERROR lines are written

#### Scenario: Unknown level

- **WHEN** `LOG_LEVEL=verbose` is set
- **THEN** the server behaves as if `debug` were configured

### Requirement: Request lifecycle logging

The server SHALL log each API request when it starts (method and path with query, at DEBUG) and when it completes (status and duration; at DEBUG for success and redirects, WARN for 4xx, ERROR for 5xx). Requests for build assets, fonts, the manifest, the service worker, robots.txt, and the favicon SHALL only be logged when they fail. Unhandled errors SHALL be logged with their kind, message, and stack trace; framework 404s for unknown routes SHALL be logged at DEBUG.

#### Scenario: Successful item load

- **WHEN** `GET /api/items?from=…&to=…` returns 200
- **THEN** the log contains `→ GET /api/items?…` and `← GET /api/items?… status=200 duration=<n>ms`

#### Scenario: Invalid query

- **WHEN** a request is rejected with 400
- **THEN** its completion line is written at WARN

#### Scenario: Unknown route

- **WHEN** a request targets a route that does not exist
- **THEN** the framework 404 is logged at DEBUG and the completion line at WARN

### Requirement: Unexpected errors are explained

When an API handler converts an unknown error into the generic 502 response, the server SHALL log the error's message, its numeric status or code when present, and its stack trace at ERROR. `HttpError`s with a 5xx status SHALL be logged at ERROR with their message; 4xx `HttpError`s SHALL be logged at DEBUG.

#### Scenario: Provider library failure

- **WHEN** a provider call throws an error that is not an `HttpError`
- **THEN** the response is the generic 502 and the log contains the original message, status or code, and stack

### Requirement: Debug tracing of operations

At DEBUG the server SHALL log each calendar discovery, item/task/search load, provider cache hit, miss, or background refresh, CalDAV connection attempt or fetch, Google calendar listing or event fetch, mirrored task-event listing or write, Google session or token refresh, task-sync tick, and reminder window reload or tick, each with its identifiers, counts, and duration.

#### Scenario: Follow a request through the stack

- **WHEN** the browser loads a week of items from a CalDAV connection
- **THEN** the log shows, in order, the HTTP request start, the cache miss, the CalDAV fetch start and completion with counts and duration, the calendar service's aggregate count, and the HTTP completion with status and total duration

#### Scenario: Google fetch summary

- **WHEN** a Google range is fetched
- **THEN** the completion line records whether the fetch was incremental or full, the number of pages, events, items, and masters fetched, and the duration

#### Scenario: Skipped sync run

- **WHEN** a scheduled task-sync run finds the CalDAV calendar unchanged within the reconciliation interval
- **THEN** a DEBUG line states that Google reconciliation was skipped and when the next full reconciliation is due

### Requirement: Lifecycle and write events

At INFO the server SHALL log start-up with the configured level, worker start and stop, item creation, patching, and deletion, connection add, update, remove, rename, and calendar-selection changes, Google authorization start and completion, Google sync-token fallbacks to a full fetch, task-sync reconciliation summaries, sent reminders, and device registration changes. Failures of logged operations SHALL be logged at WARN or ERROR with their sanitized cause.

#### Scenario: Item written

- **WHEN** an item is created, patched, or deleted through the API
- **THEN** an INFO line names the connection, the item, its kind, and the duration

#### Scenario: Reconciliation summary

- **WHEN** a task-sync run reconciles with Google
- **THEN** an INFO line reports how many mirrored events were created, updated, deleted, and left unchanged and how many tasks have issues

#### Scenario: Sync token rejected

- **WHEN** Google rejects a stored sync token
- **THEN** an INFO line records the fallback to a full fetch for that calendar and window

### Requirement: No secrets in logs

Log lines SHALL NOT contain credentials, access or refresh tokens, OAuth codes or state, or provider passwords. Detail keys named like credentials SHALL be masked, query parameters carrying OAuth or token values SHALL be masked in request lines, CalDAV failures SHALL be reduced to a sanitized reason category, and connections SHALL be identified by their IDs.

#### Scenario: OAuth callback

- **WHEN** the Google authorization callback is requested with `code` and `state` parameters
- **THEN** the request line shows `code=***&state=***`

#### Scenario: CalDAV authentication failure

- **WHEN** a CalDAV server rejects the configured credentials
- **THEN** the log line records `reason="authentication rejected"` and contains neither the password nor the server URL
