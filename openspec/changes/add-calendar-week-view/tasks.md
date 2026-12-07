# Tasks

## 1. Project setup

- [x] 1.1 Scaffold a SvelteKit TypeScript project with `adapter-node` at the repository root and verify `npm run dev` serves a page and `npm run build` succeeds
- [x] 1.2 Add Tailwind and define the flat design tokens (surfaces, hairline borders, accent, light and dark themes) as CSS custom properties (D10); verify a placeholder page switches theme with `prefers-color-scheme`
- [x] 1.3 Add dependencies `temporal-polyfill`, `ical.js`, `tsdav`, and `googleapis`, and verify `npm ci` and `npm run check` pass
- [x] 1.4 Set up Vitest (unit) and Playwright (browser) with one passing sample test each, and verify `npm test` and `npm run test:e2e` run them
- [x] 1.5 Add ESLint and Prettier with `npm run lint`, and verify it passes on the scaffold
- [x] 1.6 Add a multi-stage `Dockerfile` and a `compose.yaml` (port 3000, `./data:/app/data` volume), and verify `docker compose up -d --build` serves the app at http://localhost:3000
- [x] 1.7 Add a `compose.dev.yaml` that runs a Radicale CalDAV server with seed calendars (events and tasks) for development and tests, and verify it starts and answers a PROPFIND
- [x] 1.8 Provide a one-command Docker development environment that installs project dependencies inside containers (no host Node.js/npm required), document it in `README.md`, and verify a clean startup serves the app and seeded CalDAV calendars

## 2. Item model and time utilities

- [x] 2.1 Define `Source`, `Calendar`, `CalendarItem`, `RecurrenceInfo`, `TaskInfo`, and `ItemPatch` types in a shared module (D2.1, D2.6), and verify `npm run check` passes
- [x] 2.2 Implement JSON serialization and parsing of items using Temporal string forms (D2.3), with unit tests for round-tripping `ZonedDateTime`, `PlainDate`, and `Instant` values
- [x] 2.3 Implement the item invariants check (end after start, `allDay` matches the value type, exclusive all-day end) and correction of bad provider data (D2.3), with unit tests for zero-length, inverted, and date-only items
- [x] 2.4 Implement `ItemId`/`seriesId` encoding and decoding as base64url locators (D2.4), with unit tests for Google and CalDAV locators with and without a recurrence id
- [x] 2.5 Implement time helpers: convert to the display zone, minutes from local midnight, week range from the configured first day of the week, and snapping to a step, with unit tests that include both DST transitions

## 3. Grid core: timed layout

- [x] 3.1 Implement splitting timed items into per-day segments, with unit tests for items crossing midnight and spanning several days (Timed item rendering requirement)
- [x] 3.2 Implement overlap clustering and lane assignment (D4 steps 2-4), with unit tests for no overlap, two overlapping items, chained overlaps, and identical times
- [x] 3.3 Implement expanding items into free lanes to their right (D4 step 5), with unit tests where an item does and does not expand
- [x] 3.4 Implement the geometry mapping from minutes and lanes to `top`, `height`, `leftFraction`, and `widthFraction`, plus hit-testing from a pointer position to `(dayIndex, minute)`, with unit tests at several `pxPerMin` values

## 4. Grid core: all-day layout

- [x] 4.1 Implement clipping all-day items to the visible range with `continuesLeft`/`continuesRight` flags, with unit tests for items starting before and ending after the range
- [x] 4.2 Implement greedy row placement sorted by start then span length (D5 steps 2-3), with unit tests that no two bars share a row on the same day
- [x] 4.3 Implement the row cap and per-day "+N more" counts (D5 step 4), with unit tests for days under, at, and over the cap

## 5. Server: reading from providers

- [x] 5.1 Load sources from `data/sources.json` at startup and validate its shape, with unit tests for valid, missing, and malformed files; document the file format in `README.md`
- [x] 5.2 Implement the CalDAV adapter's calendar listing (name, color, read-only from privileges, supported components) and verify it against the Radicale dev server in an integration test
- [x] 5.3 Implement CalDAV VEVENT fetching for a range with server-side recurrence expansion and override handling (D2.5), with unit tests from `.ics` fixtures and an integration test against Radicale
- [x] 5.4 Implement CalDAV VTODO mapping for all `timing` shapes, status, and completion time (D2.5 VTODO table), with unit tests covering each row of the table including undated tasks being excluded
- [x] 5.5 Implement the Google Calendar adapter's calendar listing and event fetching with `singleEvents=true`, read-only rules, and cancelled occurrences dropped (D2.5), with unit tests against recorded API responses
- [x] 5.6 Implement `GET /api/calendars` and `GET /api/items?from=&to=` backed by a short-lived cache with background refresh using CalDAV sync tokens/ctag and Google sync tokens (D9), with tests that a repeat request inside the cache window does not call the provider

## 6. Server: writing to providers

- [x] 6.1 Implement `PATCH /api/items/:id` request validation and dispatch by provider (D8), with tests for unknown ids, read-only items, and invalid patches returning 4xx
- [x] 6.2 Implement CalDAV event writes: fetch, edit only patched properties, and `PUT` with `If-Match`, for single items, whole series (shift master by delta), and single occurrences (`RECURRENCE-ID` override), verified by integration tests against Radicale that unmodelled properties such as `DESCRIPTION` survive
- [x] 6.3 Implement CalDAV task writes following the `timing` rules (D2.6) and completion/reopen (D8), with unit tests for every `timing` transition and an integration test against Radicale
- [x] 6.4 Implement Google event writes with `events.patch` and `If-Match` for single events, series, and single instances, with unit tests against a mocked API
- [x] 6.5 Implement `DELETE /api/items/:id` and `POST /api/items` (create from a draft) for both providers, with tests for each provider
- [x] 6.6 Map provider `412 Precondition Failed` to a conflict error response and other provider failures to a generic error, with tests for both

## 7. Calendar view rendering

- [x] 7.1 Build the calendar page layout: toolbar, sidebar, all-day row, hour axis, and scrollable day columns for week and day views, and verify in Playwright that the current week shows 7 columns and day view shows 1
- [x] 7.2 Build the client item store that loads `/api/items` for the visible range plus one range each side, polls while visible, and re-fetches on window focus (D9), with unit tests for range calculation and merge by id
- [x] 7.3 Render timed item blocks from the timed layout with calendar colors and flat styling, and verify in Playwright that overlapping seeded events sit side by side
- [x] 7.4 Render task blocks with a checkbox and a completed style (muted, struck through), and verify in Playwright against seeded tasks
- [x] 7.5 Render the all-day row from the all-day layout, including continuation markers and a "+N more" popover, and verify in Playwright with seeded multi-day and overflowing items
- [x] 7.6 Add the current-time line updated every minute and the initial scroll position (now if today is visible, otherwise start of the working day), and verify both in Playwright with a mocked clock
- [x] 7.7 Add navigation (previous, next, today, week/day switch) in the toolbar and keyboard shortcuts T, Left, Right, W, ignored while typing in a text field, and verify each shortcut in Playwright

## 8. Zoom

- [x] 8.1 Drive all vertical geometry and gridlines from the `--px-per-min` CSS variable (D6), and verify in Playwright that changing the variable moves blocks without re-rendering them
- [x] 8.2 Implement the Ctrl/Cmd + wheel and pinch zoom handler with limits, cursor anchoring, and `requestAnimationFrame` batching, and verify in Playwright that the time under the pointer stays in place and plain scrolling does not zoom
- [x] 8.3 Save the zoom level to `localStorage` and restore it on load, and thin out hour labels at low zoom, verified in Playwright across a reload

## 9. Direct manipulation

- [x] 9.1 Implement the pointer state machine (D7) as a framework-free module with unit tests for every transition: click, create, move, resize, the 4 px threshold, and Escape
- [x] 9.2 Implement optimistic updates with rollback in the client store: apply locally, send the patch, replace with the server response, and restore on error or conflict with a notice, with unit tests for success, error, and conflict
- [x] 9.3 Wire drag to create in the time grid and the all-day row, and click-to-create with the default length, opening the entry editor with a draft, verified in Playwright
- [x] 9.4 Wire drag to move (including across days), with the dimmed original and a ghost preview, verified in Playwright against Radicale
- [x] 9.5 Wire resize from top and bottom edges of timed items and the right edge of all-day bars, with a minimum length of one snap step, verified in Playwright
- [x] 9.6 Wire moving between the all-day row and the time grid to switch all-day state, verified in Playwright in both directions
- [x] 9.7 Apply snapping to the configured step in the grid and whole days in the all-day row, and add edge auto-scroll while dragging, verified in Playwright
- [x] 9.8 Apply series scope by default and occurrence scope with Ctrl/Cmd held at drop, verified in Playwright against a recurring event in Radicale
- [x] 9.9 Hide move, resize, delete, and completion controls for read-only items, verified in Playwright with a read-only seeded calendar
- [x] 9.10 Add touch support with a long-press to start dragging while plain swipes scroll, verified in Playwright with touch emulation

## 10. Entry panel and sidebar

- [x] 10.1 Build the entry panel that opens on click, edits title, times, all-day state, and calendar (same source only), and saves through the optimistic store, verified in Playwright
- [x] 10.2 Add deleting the open entry from the panel and with the Delete key, and closing the panel with Escape, verified in Playwright
- [x] 10.3 Wire task completion from the block checkbox and the panel through the optimistic store, verified in Playwright that the task's status changes in Radicale
- [x] 10.4 Build the sidebar calendar list with colors and show/hide toggles saved to `localStorage`, verified in Playwright across a reload
- [x] 10.5 Add the C shortcut to start creating an entry at the next free slot in the focused day, verified in Playwright

## 11. Integration checks

- [x] 11.1 Run an end-to-end Playwright pass against the production Docker image with the Radicale dev server: load the week, create, move, resize, complete, and delete items, and confirm every change on the server
- [ ] 11.2 Manually verify against a real Google Calendar account: events appear, drag edits save, and a change made in Google meanwhile produces a conflict notice
- [ ] 11.3 Run `openspec validate add-calendar-week-view --strict`, `npm run lint`, `npm run check`, and `npm test`, and confirm all pass
