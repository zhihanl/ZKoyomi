# Design

## Context

Items are fetched per visible range (`/api/items?from&to`) and tasks through a bounded window (`/api/tasks`), both cached per calendar and range. Neither covers all time, so search needs its own server path. CalDAV `calendar-query` supports `prop-filter`/`text-match` on `SUMMARY`; Google `events.list` supports a free-text `q` parameter. The grid already renders tasks with a calendar-colored `.task-check` checkbox; task lists still use a native checkbox. AppShell owns the focused date, view mode, grid scrolling, and editor opening.

## Goals / Non-Goals

**Goals:** Find any entry by title across enabled calendars and all time, act on tasks from the results, and land on the entry in its natural view.

**Non-Goals:** Full-text search of descriptions or locations, a search index or persisted cache, search in task views, and occurrence-level results.

## Decisions

- **Server-side search endpoint.** Add `GET /api/search?q=` that fans out to each enabled calendar: CalDAV uses a `calendar-query` with a case-insensitive `text-match` on `SUMMARY` for VEVENT and VTODO without a time range; Google passes `q` with `singleEvents: false`. The service re-applies a case-insensitive title substring filter so provider matching differences (Google matches other fields) do not leak through, and collapses recurring entries to one row per `seriesId`. Results include hidden-on-grid calendars because visibility is a client preference; disabled sources are never queried. Results are not cached beyond the existing provider cache so completions and edits are reflected on the next query.
- **Query behavior.** The client debounces input (~200 ms), ignores whitespace-only queries, cancels stale responses, and caps displayed results (e.g. 50) with a "refine your search" hint. The list updates as the user types, which is the autocomplete behavior from the mock; no separate suggestion list.
- **Result date.** Each row shows the entry's date and time in the display time zone using the existing locale formatting. For recurring series the shown date is the next occurrence on or after now, falling back to the last occurrence when the series has ended; this requires the series' rule and bounds, which the providers already return for masters. Undated tasks show no date.
- **Ordering.** Undated tasks first (alphabetically), then dated entries newest first. Ties break by title.
- **Row rendering.** Events show a calendar-colored dot; tasks show the shared calendar-colored checkbox extracted from AppShell into a reusable component or shared stylesheet so grid, task lists, and search results use one implementation. Completed tasks are muted and struck through. Toggling the checkbox calls the existing completion path (optimistic update with rollback and the recurring-task detachment rule) and does not close the dialog or navigate. Read-only tasks have a disabled checkbox.
- **Navigation.** Activating a row closes the dialog. For dated entries, AppShell sets the focused date to the entry's start (the computed occurrence for a series), keeps the current view mode, scrolls the grid so the entry is visible, and opens the entry editor anchored to it. For undated tasks, the app navigates to `/tasks/inbox` and opens the editor anchored to the task row after it renders. If the entry is not rendered after navigation (e.g. it was just deleted), the view simply shows the target date or Inbox without an editor.
- **Dialog.** A modal overlay anchored near the top of the viewport, styled like the mock: search icon, input, `esc` hint, an "Entries" heading, and rows with title left and date right. Focus moves to the input on open and returns to the toolbar button on close. Escape and backdrop click close it. Arrow keys move the highlighted row, Enter activates it, and the list uses `role="listbox"` with `aria-activedescendant`. Task checkboxes are reachable with Tab and toggled natively; Space in the input types a space.
- **Shortcut.** `/` opens search using the existing single-key shortcut handler, so it is ignored while typing in inputs and in task views, matching the existing T and C rules.

## Risks / Trade-offs

- Provider text search differs: Google's `q` matches more fields and CalDAV servers vary in `text-match` support. Mitigation: re-filter on the server and treat a provider error as a partial result with an inline notice rather than failing the whole search.
- All-time queries on large calendars can be slow. Mitigation: debounce, cancel stale requests, cap results, and show a loading state.
- Computing the next occurrence client-side duplicates provider expansion. Mitigation: compute it on the server using the existing recurrence utilities and return it as the row's display date.
- Changing task-list checkbox styling must not break existing e2e selectors (`input[type=checkbox]` with aria labels). Keep the element a real checkbox input with the same labels.
