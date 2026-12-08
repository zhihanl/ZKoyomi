# Design

## Context

See [proposal.md](./proposal.md) for motivation and the [task-views](./specs/task-views/spec.md), [calendar-view](./specs/calendar-view/spec.md), and [calendar-settings](./specs/calendar-settings/spec.md) deltas for observable requirements.

Current state relevant to the approach:

- `+page.svelte` renders a single `CalendarView.svelte` (~2,500 lines) that owns the sidebar, toolbar, settings dialog, entry editor, item store, preferences, and keyboard shortcuts. `+layout.svelte` only loads CSS and the favicon.
- Items are fetched by visible range through `GET /api/items?from&to`; the CalDAV provider issues a `calendar-query` with a `time-range` filter and caches results in `providerCache`.
- The iCalendar parser drops undated tasks and does not expand `VTODO` recurrence (only `VEVENT`s use the occurrence iterator). For due-only tasks it synthesizes `start = due - 30m`, so `CalendarItem.start`/`end` do not preserve which iCalendar properties exist.
- The writer already supports occurrence-scoped patches through `RECURRENCE-ID` overrides.
- Draft validation requires `start` and `end`. General preferences are stored per browser under `zkoyomi.general` (version 1).

## Goals / Non-Goals

**Goals:**

- One shared application shell so calendar and task routes share sidebar, toolbar, settings, editor, and mutation state without duplicate fetches or divergent copies.
- Task view contents derived by pure, unit-testable functions from a task snapshot, the current instant, and the display time zone.
- Preserve existing grid behavior and range fetching for events.

**Non-Goals:**

- Server-side pagination against CalDAV servers, push/sync notifications, or offline support.
- Changing how events are fetched, cached, or rendered.

## Decisions

### Application shell in the root layout

Rename `CalendarView.svelte` to `AppShell.svelte` and render it from `+layout.svelte` around the child routes. The shell keeps the sidebar, toolbar, settings, entry editor, calendar list, preferences, shortcut handling, stores, and the calendar grid. The grid is shown only on `/` and stays mounted (hidden) in task routes, so its focused date, view mode, zoom, visibility, and scroll position survive switching views; scroll position is saved on leave and restored on return because hidden elements lose it.

```
+layout.svelte                   → AppShell (sidebar · toolbar · grid · settings · editor · stores)
+page.svelte                     → empty (the grid belongs to the shell)
tasks/+page.ts                   → redirect to /tasks/today
tasks/[view]/+page.svelte        → TaskListView (inbox | today | tomorrow; other params 404)
tasks/calendar/[id]/+page.svelte → TaskListView (calendar)
```

Task pages read shared state and actions (task snapshot, calendars, clock, display zone, editor opening, completion, quick-add, completed-history paging) from a context set by the shell. The current mode is derived from `page.url.pathname`, not stored separately. The last task route is remembered in memory for the Tasks segment.

Extracting the grid into its own child route was considered, but it is tightly coupled to the editor, pointer state, and stores; keeping it in the shell avoids a large refactor with no user-visible benefit.

Alternative: keep `CalendarView` and toggle a `mode` state without routes. Rejected because the URL and back-button requirements would need a hand-rolled history sync.

### Explicit task dates in the model

Make `CalendarItem.start` and `end` nullable for tasks only, and add `TaskInfo.due: CalendarDateTime | null` and `TaskInfo.start: CalendarDateTime | null` holding the actual iCalendar values. Add `'undated'` to `TaskInfo.timing`. `start`/`end` keep their grid-placement meaning; the task-view rules use `task.due ?? task.start` as the scheduling anchor, which keeps the "due today, or start today if no due" rule independent of synthesized grid times.

Grid code receives only scheduled items through a type guard at the store boundary, so existing grid layout functions keep non-null types. Serialization, parsing, validation, and the client store handle `null` start/end for tasks.

Alternative: a separate `Task` type. Rejected because tasks must flow through the same editor, patch, and grid paths as today.

### Task endpoints and data flow

- `GET /api/tasks` returns, for every task-capable calendar: all open non-recurring tasks; for each recurring series, open occurrences from the most recent missed occurrence through the end of tomorrow plus the next open occurrence; and tasks or occurrences completed in the last 30 days. The client keeps the full snapshot and derives every view and badge from it.
- `GET /api/tasks/completed?calendarId&before&limit` returns completed tasks for one calendar older than the `before` completion instant, newest first, at most `limit` (default 50). A page shorter than `limit` ends the history.
- The CalDAV provider queries `VTODO` without a time range and caches the parsed result per calendar in `providerCache`; both endpoints filter that cached set. Task writes invalidate the cache entry as item writes do today.

Recurring `VTODO`s are expanded with the same iterator as events, bounded by the windows above and the existing 10,000-iteration guard. Completing an occurrence writes an occurrence-scoped patch, producing a `RECURRENCE-ID` override with `STATUS:COMPLETED`.

Alternative: CalDAV `time-range`/`text-match` queries per view. Rejected because undated and long-overdue tasks fall outside any bounded range and servers implement `VTODO` time-range filtering inconsistently.

### Pure view derivation and a clock

A `src/lib/calendar/tasks/` module exposes pure functions: `classifyTask(task, now, zone)` → `undated | overdue | today | tomorrow | later | completed`, plus builders for each view's sections, ordering, recurring-series collapsing, and badge counts. Overdue uses the due instant for timed tasks and the end of the date in the display zone for date-only tasks.

The shell keeps a `now` value that updates every minute and on `visibilitychange`, so tasks move into Overdue without a reload, and day boundaries roll Today/Tomorrow forward.

### One mutation path for grid and task views

Route create, patch, complete, and delete through a shared mutation layer used by the grid, editor, and task views. It applies the optimistic change to the range store and the task snapshot when the item exists there, rolls both back on failure, and refetches the task snapshot after date or calendar changes that can move a task between views. This satisfies cross-view freshness without a reload.

### Task list UI

`TaskListView` renders sections (Overdue, list or date groups, Completed) with `<details>`-like disclosure buttons exposing `aria-expanded`. Rows are buttons opening the existing `EntryPanel`, anchored to the row's bounding rectangle instead of a grid block. The Completed section in calendar views uses an `IntersectionObserver` sentinel to request the next page while expanded.

Quick-add submits a minimal task draft: undated for Inbox and calendar views, date-only for Today/Tomorrow. It inserts an optimistic row and restores the title on failure. `C` focuses quick-add in task views.

### Undated drafts and editing

Draft validation accepts a task with neither `start` nor `end`, and rejects a draft with only one of them. Patches may set both to `null` for tasks to clear dates. The CalDAV writer omits `DTSTART`, `DUE`, and `DURATION` for undated tasks and removes them when dates are cleared. The editor gains a task-only "No date" option.

### Default task calendar preference

Add an optional `defaultTaskCalendarId: string | null` to General preferences while remaining version 1, so existing saved preferences stay valid. Resolution happens at use time: the saved calendar if it still exists, supports tasks, and is writable; otherwise the first writable task-capable calendar in sidebar order.

## Risks / Trade-offs

- [Shell extraction regresses existing grid, drawer, settings, or editor behavior] → Land it as a separate refactor step and require the existing browser suite to pass before task features are added.
- [Fetching all `VTODO`s is slow for large task calendars] → Cache per calendar, filter server-side, and keep completed history paged to the client; revisit server-side filtering if needed.
- [Other CalDAV clients complete recurring tasks differently, for example by advancing the master's dates] → Read both forms: an occurrence override with `COMPLETED` counts as completed, and a master whose dates have advanced naturally produces later occurrences.
- [Nullable task dates leak into grid code] → Narrow to scheduled items at the store boundary and cover with type checks and unit tests.
- [Timezone and day-boundary errors in overdue/today rules] → Unit-test classification across date-only, timed, DST transitions, and non-browser display zones.
- [Optimistic state diverges between stores] → Single mutation path with paired rollback and snapshot refetch after date-moving edits.

## Migration Plan

No server data migration. Existing `zkoyomi.general` preferences remain valid without the new field, and calendar visibility and zoom keys are unchanged. Deploy and roll back with the application; undated tasks written by this version remain valid iCalendar for older versions, which ignore them.
