# Design

## Context

The repository is empty apart from this OpenSpec setup. ZKoyomi is a single-user, self-hosted app deployed with docker-compose, and it does not store events or tasks itself: Google Calendar supplies events, and CalDAV supplies events (VEVENT) and tasks (VTODO). See `proposal.md` for why we build our own grid rather than using FullCalendar or Schedule-X, and `specs/calendar-view/spec.md` for the required behavior.

The look and interaction model follow Mitra's week view (flat surfaces, per-calendar color, events and tasks side by side, drag to create/move/resize, Ctrl+wheel zoom). Mitra is AGPL-3.0, so we reproduce behavior and visual style only, not its code.

## Goals / Non-Goals

**Goals:**
- A grid core (layout and geometry) written as pure TypeScript functions with no UI framework or DOM dependency, so it can be unit-tested and reused by later views.
- One pointer-interaction controller shared by the time grid and the all-day row, working with mouse, touch, and pen.
- Smooth zoom with no full re-layout per wheel event.
- Correct behavior across time zones and daylight-saving transitions.

**Non-Goals:**
- Virtualized rendering for very large numbers of items; a week of personal calendars is small.
- Offline editing or local-first sync.
- Provider account setup (OAuth flow, CalDAV credential entry), which is a separate change. Until it lands, sources are read at startup from a `sources.json` file in the data volume (CalDAV URL, username, password; Google OAuth client and refresh token).

## Decisions

### D1. Layered structure

```
  providers (server)          Google Calendar API  |  CalDAV (VEVENT, VTODO)
        |                                       \  |  /
        v                                        adapters
  normalized model         CalendarItem[]  (server -> client JSON)
        |
        v
  grid core (pure TS)      expand -> split by day -> layout -> geometry
        |
        v
  view components          WeekView, AllDayRow, TimeGrid, ItemBlock, NowLine
        |
        v
  interaction controller   pointer state machine -> draft -> commit -> API
```

Only the view components depend on the UI framework. Alternatives: a canvas renderer (rejected: worse accessibility and text rendering) and a framework-coupled grid (rejected: harder to test the layout).

The app is one SvelteKit project (TypeScript, Tailwind, `adapter-node`): Svelte components for the views, `+server.ts` routes for the item API, and server-only modules for provider adapters. It ships as a single container with a `/app/data` volume, run by docker-compose. Alternative: React with Vite and a separate Node API server (rejected: two build setups and more wiring for a single-user app). Vitest covers the grid core and server adapters; Playwright covers browser interactions.

### D2. Normalized item model

The client sees one data shape for everything on the grid, whatever provider it came from. Provider differences (Google event resources, iCalendar VEVENT and VTODO components, recurrence rules, ETags, object URLs) are resolved on the server by provider adapters. The grid core, the interaction controller, and the views depend only on the types below.

Alternatives considered: sending raw iCalendar or Google payloads to the client (rejected: every view would need to understand two formats and RRULEs), and storing a normalized copy as ZKoyomi's own database (rejected: providers are the source of truth; ZKoyomi keeps only a short-lived cache, see D9).

#### D2.1 Types

```ts
// One connected account (a Google account or a CalDAV server login).
interface Source {
  id: string                     // ZKoyomi-generated, stable
  provider: 'google' | 'caldav'
  name: string                   // e.g. "Work Google", "Fastmail"
}

// One calendar or task list inside a source.
interface Calendar {
  id: string                     // ZKoyomi-generated, stable, unique across sources
  sourceId: string
  name: string
  color: string                  // provider color, or user override; "#rrggbb"
  readOnly: boolean              // no write permission at the provider
  supports: { events: boolean, tasks: boolean }  // Google: events only; CalDAV: per supported-calendar-component-set
  visible: boolean               // user preference (Calendar visibility requirement)
}

// One occurrence of an event or task on the grid.
interface CalendarItem {
  id: ItemId                     // opaque, stable, unique per occurrence (D2.4)
  calendarId: string
  kind: 'event' | 'task'
  title: string                  // empty string when the provider has none

  allDay: boolean
  start: Temporal.ZonedDateTime | Temporal.PlainDate   // PlainDate iff allDay
  end:   Temporal.ZonedDateTime | Temporal.PlainDate   // exclusive (D2.3)

  readOnly: boolean              // calendar.readOnly OR item-level restriction
  etag: string | null            // provider version for conditional writes (D8)

  recurrence: RecurrenceInfo | null
  task: TaskInfo | null          // present iff kind === 'task'
}

interface RecurrenceInfo {
  seriesId: string               // opaque id of the whole series (for "update all")
  recurrenceId: string           // original start of this occurrence, as an instant or date string
  isException: boolean           // this occurrence already has its own override
}

interface TaskInfo {
  status: 'NEEDS-ACTION' | 'IN-PROCESS' | 'COMPLETED' | 'CANCELLED'
  completedAt: Temporal.Instant | null
  timing: 'start-due' | 'start-duration' | 'start-only' | 'due-only' | 'date'
}
```

Item colour is not stored on `CalendarItem`; the view looks it up from `Calendar.color`, so recolouring a calendar affects all its items without a re-fetch. Per-item colours (Google `colorId`, iCalendar `COLOR`) are out of scope for this change.

#### D2.2 Field notes

| Field | Meaning and reason |
|---|---|
| `id` | Identifies one occurrence. The client uses it as a key for rendering, optimistic updates, and `PATCH /api/items/:id`. It must stay the same across re-fetches so that open panels and in-progress drags survive a background refresh. |
| `calendarId` | Links to `Calendar` for colour, read-only state, and visibility. `sourceId` is reached through the calendar rather than repeated on every item. |
| `kind` | Chooses the block style (task blocks have a checkbox) and which write rules apply on the server. |
| `allDay` | Chooses the all-day row or the time grid. Kept separate from the type of `start` so that code can branch on a boolean, but it must always agree with that type. |
| `start` / `end` | Always present after normalization. For tasks, missing bounds are filled in following the task placement rules in the spec; `task.timing` records which ones were real. |
| `readOnly` | Turns off drag, resize, delete, and the completion checkbox (Read-only items requirement). Computed by the server so the client does not need to know provider permission models. |
| `etag` | Sent back on every write as `If-Match`. `null` means the provider gave none, in which case writes are unconditional (see Risks). |
| `recurrence.recurrenceId` | Original start of the occurrence, which stays the same after the occurrence is moved. Needed to address a single occurrence when writing (Google instance id, iCalendar `RECURRENCE-ID`). |
| `recurrence.isException` | Lets the entry panel say "this occurrence was changed" and lets the server update an existing override instead of adding a new one. |
| `task.timing` | Records which iCalendar date fields the VTODO originally used, so writes keep the same shape (D2.6). The earlier `derivedStart`/`derivedEnd` flags are replaced by this field, which also covers `DURATION` and date-only tasks. |
| `task.completedAt` | Shown in the entry panel; set and cleared by the completion toggle. |

Fields not modelled in this change (description, location, attendees, reminders, categories, priority) are not sent to the client. They are kept on the provider, because the server edits the original object rather than rebuilding it (D2.6).

#### D2.3 Time rules

- **End is exclusive** for both timed and all-day items. An all-day item on 7 December has `start = 2026-12-07`, `end = 2026-12-08`. This matches iCalendar `DTEND`/`DUE` with `VALUE=DATE` and Google `end.date`, so no off-by-one conversion is needed.
- **Invariant:** `end > start` always. The server corrects zero-length or inverted provider data (end = start + default length for timed items, start + 1 day for all-day items) before sending.
- **Time zone:** timed values keep the zone the provider gave (`TZID`, or Google `timeZone`). Floating iCalendar times (no zone) and UTC values are converted to the display zone. The grid always converts to the display zone before layout (D3).
- **Wire format:** JSON uses Temporal's string forms, for example `"2026-12-07T09:00:00-07:00[America/Edmonton]"` for `ZonedDateTime`, `"2026-12-07"` for `PlainDate`, and `"2026-12-07T16:00:00Z"` for `Instant`. The client parses them with `Temporal.*.from()`.

#### D2.4 Identity

`ItemId` and `seriesId` are opaque to the client. The server builds them as base64url-encoded locators:

```
seriesId = b64url({ calendarId, objectRef })
ItemId   = b64url({ calendarId, objectRef, recurrenceId | null })

objectRef:
  google  -> event id of the series master (or the single event)
  caldav  -> object href + UID   (one .ics resource can hold the master and its overrides)
```

Because the id contains everything needed to find the item at the provider, the server does not need any extra lookup state and ids remain valid after a server restart or cache flush. The ids contain no secrets; credentials stay in the server's `Source` storage.

#### D2.5 Provider mapping

Google Calendar event → `CalendarItem` (kind `event`):

| Google | Item |
|---|---|
| `start.dateTime` / `start.date` | `start`; `date` sets `allDay = true` |
| `end.dateTime` / `end.date` | `end` (already exclusive) |
| `summary` | `title` |
| `etag` | `etag` |
| `recurringEventId`, `originalStartTime` | `recurrence.seriesId`, `recurrence.recurrenceId` |
| instance differs from series pattern | `recurrence.isException = true` |
| calendar `accessRole` is `reader`/`freeBusyReader`, or the user is not the organizer and `guestsCanModify` is false | `readOnly = true` |
| `status = cancelled` | not sent (deleted occurrence) |

Expanding a Google series uses `events.list` with `singleEvents=true` for the requested range.

CalDAV VEVENT → `CalendarItem` (kind `event`):

| iCalendar | Item |
|---|---|
| `DTSTART` (`DATE` or `DATE-TIME`) | `start`, `allDay` |
| `DTEND`, else `DTSTART + DURATION`, else default (1 day for dates, 0 then corrected per D2.3) | `end` |
| `SUMMARY` | `title` |
| resource `ETag` | `etag` |
| `RRULE`/`RDATE`/`EXDATE` on master | expanded server-side for the range; each occurrence gets `recurrence` |
| override component with `RECURRENCE-ID` | that occurrence, `isException = true` |
| calendar lacks write privilege (`current-user-privilege-set`) | `readOnly = true` |

CalDAV VTODO → `CalendarItem` (kind `task`), following the task placement rules in the spec:

| VTODO date fields | `timing` | `start` | `end` |
|---|---|---|---|
| `DTSTART` + `DUE` (date-times) | `start-due` | `DTSTART` | `DUE` |
| `DTSTART` + `DURATION` | `start-duration` | `DTSTART` | `DTSTART + DURATION` |
| `DTSTART` only (date-time) | `start-only` | `DTSTART` | `DTSTART + default length` |
| `DUE` only (date-time) | `due-only` | `DUE - default length` | `DUE` |
| `DTSTART` and/or `DUE` as `DATE` | `date` | earliest date | latest date + 1 day; `allDay = true` |
| none | — | not sent to the calendar view | — |

`STATUS` maps to `task.status` (missing means `NEEDS-ACTION`); `COMPLETED` maps to `task.completedAt`.

#### D2.6 Write-back rules

Writes use a partial update, never a full replacement of the item:

```ts
interface ItemPatch {
  scope: 'series' | 'occurrence'   // ignored for non-recurring items
  etag: string | null
  title?: string
  allDay?: boolean
  start?: string                   // wire format, D2.3
  end?: string
  status?: TaskInfo['status']      // tasks only
}
```

- The server fetches the current provider object, changes only the properties in the patch, and writes it back with `If-Match`. Properties ZKoyomi does not model are kept as they were.
- For tasks, `timing` decides which iCalendar properties are written, so a task keeps the shape it was created with:
  - `start-due`: write `DTSTART` and `DUE`.
  - `start-duration`: write `DTSTART` and `DURATION`.
  - `start-only`: a move writes `DTSTART` only; a resize adds `DUE` and becomes `start-due`.
  - `due-only`: a move writes `DUE` only; a resize of the top edge adds `DTSTART` and becomes `start-due`.
  - `date`: write `DATE` values; moving into the time grid switches to `DATE-TIME` values and becomes `start-due`.
- Moving an item to a calendar of a different source is outside this change, because it needs a create plus a delete across providers.
- After a successful write the server returns the updated `CalendarItem` (with the new `etag`), which replaces the optimistic copy on the client.

#### D2.7 Example

```json
{
  "id": "eyJjIjoiY2FsXzEiLCJvIjoiL2Rhdi90YXNrcy9hYmMuaWNzI2FiYyIsInIiOm51bGx9",
  "calendarId": "cal_1",
  "kind": "task",
  "title": "Write quarterly report",
  "allDay": false,
  "start": "2026-12-11T16:30:00-07:00[America/Edmonton]",
  "end": "2026-12-11T17:00:00-07:00[America/Edmonton]",
  "readOnly": false,
  "etag": "\"6f2a9c\"",
  "recurrence": null,
  "task": { "status": "NEEDS-ACTION", "completedAt": null, "timing": "due-only" }
}
```

This task has only `DUE: 17:00`, so the server set `start` to 30 minutes earlier. If the user drags it to 10:00, the server writes only `DUE: 10:30` and keeps it `due-only`.

### D3. Date and time handling

Use the Temporal API (through `temporal-polyfill` until browsers ship it natively). Items keep `ZonedDateTime` values; all-day items use `PlainDate`. The grid places items by wall-clock minutes from local midnight in the display time zone, so days with daylight-saving transitions still draw 00:00-24:00; an item spanning the transition uses its real elapsed duration for writes. Alternative: `Date` plus `date-fns-tz` (rejected: easy to get DST wrong).

### D4. Timed layout algorithm

For each visible day:
1. Split items crossing midnight into per-day segments.
2. Sort by start ascending, then by end descending.
3. Group items into clusters that overlap transitively.
4. In each cluster, give each item the first lane whose last item ends at or before its start; the cluster width is its lane count.
5. Expand each item to the right across lanes that are free for its whole time span.

The output is `{ itemId, day, top, height, leftFraction, widthFraction }` in minutes and fractions, independent of pixels. This approach is O(n log n) per day plus a small expansion pass and is the most heavily unit-tested part.

### D5. All-day row algorithm

1. Clip each item to the visible range and record `continuesLeft` / `continuesRight`.
2. Sort by start ascending, then by span length descending.
3. Greedily place each bar in the lowest row free on all its days.
4. With a row cap of N (default 3), show rows 0..N-2 and use the last visible row for a "+K more" control on days with hidden bars; days that fit show all N rows.

The row grows with content up to the cap. "+K more" opens a popover listing that day's all-day items.

### D6. Geometry and zoom

All vertical positions come from one value, `pxPerMin`, exposed as a CSS custom property on the grid root (`--px-per-min`). Item styles are `top: calc(var(--px-per-min) * <minutes>px)` and `height: calc(var(--px-per-min) * <minutes>px)`, so changing the zoom only updates one variable and the browser recomputes positions without a re-render of the item tree.

The zoom handler:
- listens for `wheel` with `{ passive: false }` on the scroll container, acting only when `ctrlKey` or `metaKey` is set (trackpad pinch arrives with `ctrlKey`);
- computes `anchorMin = (scrollTop + pointerY) / oldPx`;
- sets `newPx = clamp(oldPx * 1.1^(-deltaY/100), min, max)`;
- sets `scrollTop = anchorMin * newPx - pointerY`;
- batches updates with `requestAnimationFrame`;
- saves `pxPerMin` in `localStorage`.

Hour and half-hour gridlines are a repeating background gradient sized from the same variable, and labels thin out below a pixel threshold so the axis does not get crowded.

### D7. Pointer interaction controller

One state machine handles all direct manipulation:

```
idle --down(empty)------> pending(create) --move>4px--> creating --up--> draft -> editor
idle --down(item body)--> pending(move)   --move>4px--> moving   --up--> commit
idle --down(item edge)--> resizing ---------------------------- --up--> commit
pending --up (no move)--> click (open item / draft default-length entry)
any active --Esc--> cancel (restore original)
```

- Uses Pointer Events with `setPointerCapture`, so mouse, touch, and pen share code. On touch, a 300 ms long-press starts a drag so normal scrolling keeps working.
- Hit testing converts the pointer position to `(dayIndex, minute)` in the time grid or `dayIndex` in the all-day row from the grid's bounding box and `pxPerMin`; no per-slot elements are needed.
- Snapping rounds to the configured step (default 15 minutes) in the grid and to whole days in the all-day row.
- Crossing between the all-day row and the time grid while moving switches the draft between all-day and timed (timed items dropped in the row become all-day; all-day items dropped in the grid get the default length).
- The modifier state at drop time decides series vs single occurrence (Ctrl/Cmd = this occurrence only).
- Near the top or bottom edge, a timer scrolls the grid while dragging.
- While dragging, the original stays in place, dimmed, and a ghost shows the target.

### D8. Write path and optimistic updates

The client applies the change to its local store, sends a `PATCH /api/items/:id` request with the new values, the scope (`series` | `occurrence`), and the item's `etag`, and rolls back on failure.

Server mapping:
- Google events: `events.patch` with `If-Match` set to the etag. For a single occurrence, patch the instance; for the series, patch the recurring event, shifting its start and end by the same delta.
- CalDAV: fetch, edit, and `PUT` the calendar object with `If-Match`. For a single occurrence, add or update an override component with `RECURRENCE-ID`; for the series, shift the master `DTSTART` (and `DUE`/`DTEND`) by the delta.
- Tasks: moves and resizes write the date properties chosen by `task.timing` (D2.6). Completion sets `STATUS:COMPLETED`, `COMPLETED:<now UTC>`, and `PERCENT-COMPLETE:100`; reopening sets `STATUS:NEEDS-ACTION` and removes `COMPLETED` and `PERCENT-COMPLETE`.

A `412 Precondition Failed` response becomes a conflict error: the client rolls back, re-fetches that item, and shows a notice.

### D9. Fetching

The client asks for `GET /api/items?from=&to=` covering the visible range plus one range on each side, so navigation is instant. The server answers from a short-lived cache and refreshes it from providers in the background (Google sync tokens; CalDAV `ctag`/`sync-token`). The client polls while the tab is visible and re-fetches when the window regains focus.

### D10. Styling

Flat design tokens defined as CSS custom properties: neutral surfaces, 1 px hairline gridlines, no shadows except for the dragged ghost and popovers, a small corner radius, and calendar color used as the block fill at reduced opacity with a solid left accent. Tasks use the same block shape plus a checkbox; completed tasks are muted and struck through. Light and dark themes switch tokens only.

## Risks / Trade-offs

- [Building drag/resize/layout ourselves is more work than using a library] → The core is limited to week and day views; layout and geometry are pure functions with thorough unit tests; interactions are covered by browser end-to-end tests.
- [Recurring tasks: completing one occurrence of a repeating VTODO is not handled consistently across CalDAV clients] → In this change, completing an occurrence writes a `RECURRENCE-ID` override; we test against at least one server (for example Radicale) and accept that some clients may show it differently.
- [Moving a whole series by dragging one occurrence can surprise users] → It follows Mitra's default and Ctrl-drop offers the alternative; the entry panel shows whether an item repeats.
- [Some CalDAV servers do not return ETags or reject `If-Match`] → Fall back to an unconditional PUT only when the server provides no ETag, and log it.
- [Google API quotas and token expiry] → Caching and sync tokens keep calls low; token refresh is part of the provider setup change.
- [DST transitions make a day 23 or 25 hours long] → Layout uses wall-clock minutes and is covered by tests for both transitions.
- [Touch dragging fights with scrolling] → Long-press to start a drag on touch; plain swipes scroll.

## Open Questions

- Default values for the snap step, the default task and event length, the all-day row cap, and the zoom limits. The proposed values are 15 minutes, 30 minutes, 3 rows, and 0.5 to 4 px per minute, all user-adjustable later. for the snap step, the default task and event length, the all-day row cap, and the zoom limits. The proposed values are 15 minutes, 30 minutes, 3 rows, and 0.5 to 4 px per minute, all user-adjustable later.
