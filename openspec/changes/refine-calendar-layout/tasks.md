# Tasks

## 1. Viewport-height shell and sidebar scrolling

- [x] 1.1 Rework the application grid, sidebar shell, workspace, calendar panel, and time-scroll styles so the shell is viewport-height with the sidebar and time grid as the only vertical scroll containers, removing the fixed `calc(100vh - 183px)` height and `360px` floor, and adjust the task view minimum height to the dynamic viewport unit; verify in the browser that the grid's bottom edge meets the viewport bottom with one and with three all-day rows and that the page does not scroll.
- [x] 1.2 Add browser tests covering the grid filling the viewport (no gap, no page scroll) and a long desktop sidebar scrolling within its column while the toolbar stays fixed; verify they pass through `just test-e2e` with the calendar spec filter.
- [x] 1.3 Remove all sidebar group spacing and replace the drop-zone boxes with the time-zone header drag model (a floating copy of the dragged row following the pointer, the source row dimmed, and a thin insertion line above or below the hovered row, below the last row or header for an end-of-group target); verify with browser tests that rows and headers abut, that a drag shows the copy and line without moving rows and clears them on cancel, and that the existing pointer, keyboard, and touch sidebar drag tests still pass.

## 2. Fit-to-height zoom limit

- [x] 2.1 Add a pure `zoomLimits(viewportHeight)` helper beside `applyZoomBatch` with the floor and maximum from the design; verify with unit tests for a typical height, a zero height, and a height whose fit exceeds the maximum.
- [x] 2.2 Use the helper in the wheel handler, clamp the remembered zoom on mount after measuring the scroll container, and observe the scroll container's size to raise and persist the zoom when the container grows past the fit; verify by updating the zoom persistence browser test to expect the measured minimum and adding a case where enlarging the viewport raises the zoom.
- [x] 2.3 Update the user guide's zoom wording to describe the fit-to-height minimum; review against the implemented behaviour.

## 3. Start-time suffix on short blocks

- [x] 3.1 Render a start-time suffix inside the timed title line and hide it in the container query that shows the time-range line; verify with a browser test that a short block reads `Title, 9:00am`, a tall block shows the title and range without the suffix, and the accessible name is unchanged, in both time formats.
- [x] 3.2 Update the user guide's timed-entry label paragraph to mention the start-time suffix; review against the implemented behaviour.

## 4. Multi-day timed entries in the all-day row

- [x] 4.1 Add the pure `allDaySpan(item, displayTimeZone)` helper to the grid module, route `layoutAllDayItems` and `splitTimedItems` through it, and export it from the grid index; verify with unit tests for an all-day item, a two-date overnight item, an item ending exactly at midnight on the third date, a three-date item, and a multi-day timed task.
- [x] 4.2 Render multi-day timed bars in the all-day row with the edge-aligned start and end times, continuation handling, and full-range accessible name and hover text, and pass the display zone to the all-day layout; verify with a browser test that a Monday 15:00 to Wednesday 11:00 event appears only in the all-day row with the expected edge times and no timed blocks.
- [x] 4.3 Replace the `allDay` branches in pointer hit-testing, gesture values, and pointer previews with the shared predicate so multi-day bars move by whole days keeping clock times, resize their end date with the end time preserved and a one-day minimum, drop into the time grid as default-length timed items, and preview in the all-day row while dragged; verify with browser tests for a move, a resize, and a drop into the grid, and that an ordinary timed block dropped into the all-day row still becomes all-day.
- [x] 4.4 Update the user guide to describe multi-day timed entries in the all-day row and their drag behaviour; review against the implemented behaviour.
- [x] 4.5 Render pointer-drag previews with the real block and bar styling (calendar colour, title, time text, checkbox, repeat indicator) instead of the dashed accent ghost, keeping the dashed look only for editor drafts; verify with browser assertions that the drag preview has a solid calendar-coloured border and the block's title, and that the existing drag tests still pass.
- [x] 4.6 Centre the task-row repeat indicator vertically and drop the extra right padding so it aligns with the calendar dot column; verify with a browser assertion comparing the indicator's centre and right edge to the title and a non-recurring row's dot, and update the user guide wording.

## 5. Integration verification

- [x] 5.1 Run `just format` on changed files, `just check`, and the focused unit tests for the grid and zoom modules through `just test`.
- [x] 5.2 Run the calendar, sidebar, and tasks browser specs through `just test-e2e` and fix regressions.
- [x] 5.3 Validate the change with `openspec validate refine-calendar-layout --strict` and confirm each completed subtask was checked immediately after its own verification.

## 6. Google event loading

- [x] 6.1 Key the Google provider's incremental sync state by calendar and time window with a per-calendar cap, forget every window on writes and invalidation, and follow `nextPageToken` on initial and incremental listings; verify with provider unit tests that a second window is fetched with its own `timeMin`/`timeMax`, that the first window's token is still reused afterwards, and that a paginated listing returns every page and keeps the last page's sync token.

## 7. Remembered draft type

- [x] 7.1 Persist the draft type per browser when a draft's type is changed or a draft is saved, and start new drafts (keyboard, click, and drag created) with it when a writable task list can take a task; verify with a browser test that switching a draft to task makes the next draft and a post-reload draft open as tasks, and switching back to event restores event drafts, and document it in the user guide.

## 8. Connection removal icon

- [x] 8.1 Replace the x icon on the connection card's remove button with a trash-can icon, keeping its accessible name and confirmation dialog; verify the settings browser tests that remove connections still pass and update the user guide wording.

## 9. Task sync diagnostics

- [x] 9.1 Record a title, identifier, and reason for every undated or unsupported task in the mirror plan, persist and return them with each issue (tolerating stored issues without details), show them under each issue on the connection card, and log each task when it first becomes unsynced and when it clears; verify with mirror and connection unit tests covering undated, recurring-without-start, conflicting-duration, duplicate-UID, and unparsable-resource cases plus one-time logging, and update the API and user-guide documentation.

## 10. Change-driven Google sync

- [x] 10.1 Cache resolved calendar identities per source configuration, fingerprint the CalDAV snapshot and skip Google on scheduled runs while it is unchanged within the configured interval, reconcile fully on change, interval expiry, or manual runs, and persist a validated `reconcileMinutes` (1-1440, default 15) exposed through the API and a Settings -> Sync control; verify with connection, repository, and API unit tests plus the settings browser test, and document the behaviour in the user guide, Google, and API docs.
- [x] 10.2 Stop mirroring cancelled tasks and cancelled occurrences so their Google events are deleted and recreated on reopening, and remove the ❌ prefix; verify with mirror, connection, and field unit tests and update the docs.

## 11. Entry corner radius and spacing

- [x] 11.1 Reduce the border radius of timed blocks, all-day chips, and draft ghosts on the calendar grid from 6px to 3px; verify the computed radius in the browser and that the calendar browser tests still pass.
- [x] 11.2 Tighten entry spacing: drop the day column's left border, reduce the left gutter of timed blocks, all-day chips, and draft ghosts to 2px, and leave a 2px vertical gap between stacked timed blocks and between all-day bars while keeping the coloured stripe and the right-hand 6px creation gutter; move browser-test pointer targets into the creation gutter so they no longer depend on the strip beside entries.
