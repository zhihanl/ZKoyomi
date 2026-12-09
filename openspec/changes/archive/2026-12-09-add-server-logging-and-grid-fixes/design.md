# Design

## Context

Server modules log ad hoc through `console.*` with a bracketed prefix (`[CalDAV]`, `[Task sync]`, `[Reminders]`) and no timestamp or level; only CalDAV discovery consults `LOG_LEVEL`. `errorResponse` turns any non-`HttpError` into a 502 "Calendar provider request failed" without recording the cause. In `fetchGoogleItems`, every expanded instance with a `recurringEventId` fetches its master with `events.get` for `seriesEtag` and `recurrenceRule`; a 404 on any master rejects the whole range. The toolbar's view `<select>` has hard-coded per-option pixel widths, and the time grid's scroll container (`.time-scroll`) sits below the day-heading and all-day grids, which are outside it, so a classic scrollbar narrows only the grid.

## Goals / Non-Goals

**Goals:**

- One logging API for all server code with a fixed, greppable line format and a single `LOG_LEVEL` switch.
- Enough DEBUG detail (identifiers, counts, statuses, durations) to follow one request from the HTTP layer through the provider and back, and to see why background workers did or did not do work.
- Never log credentials, tokens, or OAuth parameters; keep CalDAV failures sanitized as today.
- Fix the three defects found while investigating without changing their surrounding behaviour.

**Non-Goals:**

- JSON log output, log shipping, or a logging dependency.
- Client-side logging.
- Changing which errors are returned to the client (only their logging changes), except that CalDAV fetch failures that were previously unknown errors now carry a specific "Fetching items failed for <connection>" message.

## Decisions

### A tiny in-repo logger with scopes and detail objects

`src/lib/server/log.ts` exports `createLogger(scope)` returning `debug/info/warn/error(message, details?)` and `child(scope)`. Each call formats `${iso} ${LEVEL.padEnd(5)} [${scope}] ${message}` followed by ` key=value` pairs (values quoted when they contain whitespace, `=`, or quotes; arrays as `[a,b]`; `undefined` omitted) and writes it with the matching `console` method, so existing `vi.spyOn(console, …)` tests still observe output. `LOG_LEVEL` is read on every call (cheap, and lets tests stub it); unknown values fall back to `debug`. Detail keys matching credential-like names (`token`, `code`, `state`, `password`, `secret`, `key`, …) are masked, and `redactUrl` masks the same query parameters for request logging. Helpers `describeError(error)` (message plus numeric `status`/`code` when present) and `elapsed(startedAt)` keep call sites short.

Alternative considered: `pino` or similar. Rejected to avoid a runtime dependency and a second output format for a single-container app whose logs are read with `docker compose logs`.

### Log at the boundary that owns the context

Request lifecycle is logged in `hooks.server.ts` (`→ METHOD path` at DEBUG, `← METHOD path status= duration=` at DEBUG/WARN/ERROR by status class; build assets and probes suppressed), and `handleError` logs framework 404s at DEBUG and everything else at ERROR with the stack. `errorResponse` logs unknown errors at ERROR with their stack, 5xx `HttpError`s at ERROR, and 4xx at DEBUG. Providers log their own calls with sanitized details; the calendar service logs aggregate loads and INFO-level writes; the cache logs hit/miss/stale-refresh; workers log ticks, skips, and summaries. The CalDAV provider wraps unknown fetch failures into an `HttpError` after logging a sanitized `reason`, so no library error that may embed the provider URL reaches a less careful logger upstream.

### Tolerate a missing recurring master

The master lookup's rejection handler returns `undefined` for 404/410 and rethrows otherwise; `mapEvent` already treats the master as optional (no `recurrenceRule`/`seriesEtag`). A DEBUG line and an `orphanedMasters` count in the fetch summary make the condition visible.

### Size the view dropdown from its text

The `<select>` is wrapped in an inline-grid with a hidden sizer span that renders the current label in the same font and padding; the select is absolutely positioned to fill the wrapper with `appearance: none`, and the existing toolbar chevron snippet is overlaid as a pointer-events-free span so the arrow has a known width and inherits the theme colour.

### Hide the grid scrollbar

`.time-scroll` gets `scrollbar-width: none` and `::-webkit-scrollbar { display: none }`; wheel, trackpad, touch, keyboard, and drag-to-edge scrolling are unaffected, and the grid's width now equals the headings' width on every platform.

## Risks / Trade-offs

- DEBUG is verbose (about six lines per API request). It stays the default to match the existing compose files; operators can set `LOG_LEVEL=info`.
- Calendar and item identifiers appear in logs; they are the same opaque IDs the browser uses in API URLs and encode object paths, not credentials. Documentation states this.
- Hiding the scrollbar removes a visual scroll affordance on the grid; the hour axis and fixed headings still make the scroll position evident.
