## Context

See proposal.md for motivation. The CalDAV provider issues one `calendar-query` REPORT per component with a `time-range` filter for grid ranges and a second, unfiltered VTODO REPORT for task views; both go through `parseCalendarObject`/`parseTaskObject`, which already expand recurrence and range-filter locally. sabre/dav's `VTodo::isInTimeRange` only inspects a VTODO's own DTSTART/DUE/DURATION, never its RRULE, so recurring task occurrences after the first are never returned to the grid; Radicale expands them, which is why the dev stack never showed the problem.

The app shell renders the calendar grid at `/` and task views under `/tasks/*`; general preferences live in `localStorage` under `zkoyomi.general` and are validated by `validatePreferences`. The time grid already owns non-passive touch listeners for two-finger pinch zoom and uses `touch-action: pan-x pan-y`; the quick-add field uses a 14px textarea, which iOS magnifies on focus.

## Goals / Non-Goals

Show recurring CalDAV tasks on the grid for every server; let the app open on a chosen task view; keep the page at scale 1 on phones while preserving grid pinch; add swipe navigation and one-day stepping in the three-day view; expose provider-stored entry data behind an explicit debugging preference. Do not change how tasks are written, mirror sync, Google range queries, the pinch-zoom calculation, or the layout of task views.

## Decisions

- Fetch VTODOs without a `time-range` for grid ranges. Grid and task views share one per-calendar object cache keyed by the collection version (ctag/sync-token), so a range change re-parses locally instead of re-downloading, and a task-window change no longer triggers a second REPORT. Alternative rejected: keep the time-range and widen it to the series start; sabre still ignores the RRULE, and a very old master would still be excluded.
- VEVENT queries keep the server `time-range`; sabre expands event recurrences correctly and the filter keeps large event calendars cheap.
- Startup screen is a general preference `startScreen` with values `calendar`, `inbox`, `today`, `tomorrow` (default `calendar`). The shell redirects once on first load when the location is `/` and carries no `date` or `settings` query, using `replaceState` so Back does not return to the calendar. Alternative rejected: redirect in the root page `load`, which also runs for in-app navigation back to the calendar.
- Page zoom is locked in three cooperating layers: `maximum-scale=1, user-scalable=no` on the viewport meta (suppresses iOS focus magnification and Android pinch), `touch-action: pan-x pan-y` on the document root (Safari 13+ refuses pinch and double-tap zoom outside elements that allow it), and `gesturestart`/`gesturechange` cancellation on the document for older WebKit. The time grid's own listeners continue to turn two-finger pinch into row zoom. The quick-add textarea and its mirror also use 16px on coarse pointers so focus never magnifies even where a browser ignores the meta tag. This trades browser page zoom for a stable app surface; OS text scaling still applies.
- Swipe is detected on the time scroller's existing single-touch events: once a finger has moved past a small dead zone and horizontal travel dominates, the gesture is claimed, vertical scrolling is cancelled for its remainder, and crossing 56px navigates exactly once. Two-finger pinch, an armed long press, and active drag edits all suppress it. The scroller changes to `touch-action: pan-y` so horizontal moves stay cancelable; the grid never scrolls horizontally.
- Three-day navigation steps one day via a shared `navigationStepDays(mode)` helper used by the toolbar arrows, shortcuts, and swipe; week and day keep 7 and 1.
- Raw entry data is fetched on demand from `GET /api/items/:id/source`, which returns `{ provider, contentType, href?, etag, data }` where `data` is the full iCalendar object text for CalDAV or the pretty-printed event resource JSON for Google. Nothing is cached and nothing is logged beyond the usual request line. The editor shows it inside a collapsed Raw data disclosure with a Copy button only while the preference is enabled and the entry is saved; drafts have no source.

## Risks / Trade-offs

- Unfiltered VTODO downloads grow with calendar size -> the per-version cache means one download per change for both the grid and task views; task views already paid this cost.
- Disabling page zoom reduces accessibility for low-vision users -> explicitly requested; text scaling and in-grid zoom remain, and the trade-off is recorded in the user guide.
- Swipe and vertical scroll compete -> axis lock after a dead zone, dominance ratio, and a single navigation per gesture; browser coverage uses synthetic touch events in Chromium and WebKit, and physical iOS checks remain manual.
- Raw data may contain personal details -> it is shown only on demand behind a preference the user turns on, and the endpoint enforces the same source/calendar access as item edits.
