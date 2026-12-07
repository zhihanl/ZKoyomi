# Proposal

## Why

ZKoyomi's main use case is a calendar that shows events and tasks on one timeline so the user can see when there is room to get things done. Off-the-shelf grids either lock drag/resize behind paid tiers (Schedule-X) or make smooth, cursor-anchored zoom and a Mitra-like flat look hard to achieve (FullCalendar), so we build our own week grid as the foundation of the Calendar tab.

## What Changes

- Add a custom-built week view (with day / N-day variants) as the main Calendar tab, styled flat and behaving like Mitra's week view.
- Render timed events and timed CalDAV tasks (VTODO) as blocks side by side in day columns, with overlapping items sharing the column.
- Add a FullCalendar-style all-day row at the top: multi-day bars spanning columns, stacked rows, and a "+N more" overflow.
- Support pointer interactions: drag to create, drag to move, drag edges to resize, snap-to step, and dragging between the all-day row and the time grid to toggle all-day.
- Support Ctrl/Cmd + wheel (and trackpad pinch) zoom that keeps the time under the cursor fixed.
- Support task completion from the grid (checkbox on task blocks).
- Support editing a single occurrence of a recurring series (hold Ctrl/Cmd while dropping).
- Show a current-time line, a calendar list with per-calendar color and show/hide, and an entry panel to open, edit, and delete items.
- Add core keyboard shortcuts: T (today), Left/Right (navigate), W (week), C (create), Esc (cancel/close), Delete (delete open entry).
- Apply edits optimistically and roll back when the backing provider (Google Calendar or CalDAV) rejects the write.

Out of scope for this change: month/year/timeline/table views, the Tasks tab, extra time-zone columns, availability shading, dependency/subtask lines, command palette, Alt-drop duplicate, Google Tasks, and the provider account setup flows themselves (OAuth, CalDAV credentials).

## Capabilities

### New Capabilities

- `calendar-view`: The main calendar UI: week/day grid, all-day row, rendering of events and tasks, direct-manipulation editing (create, move, resize, complete), zoom, navigation, and calendar visibility.

### Modified Capabilities

None.

## Impact

- New frontend code: grid layout engine (timed overlap layout, all-day row stacking, geometry), pointer interaction state machine, zoom controller, entry panel, calendar sidebar.
- Depends on a normalized `CalendarItem` model served by the backend, and on backend endpoints that write changes to Google Calendar (events) and CalDAV (events and VTODO tasks) using ETags for safe writes.
- New dependencies: a Temporal polyfill for timezone- and DST-correct date math, and iCalendar handling (for example `ical.js`) for VTODO and VEVENT fields on the server.
- No persistence of events or tasks in ZKoyomi itself; providers remain the source of truth.
