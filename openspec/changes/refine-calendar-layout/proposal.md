# Proposal

## Why

The calendar screen has several layout and labelling rough edges that show up in daily use: the time grid is sized by a fixed viewport subtraction that leaves blank space under the grid or pushes it off-screen, a long calendar list scrolls the whole page so the toolbar drifts away with the sidebar, the sidebar spends too much vertical space between groups, the grid can be zoomed out well past the point where the whole day already fits on screen, short blocks lose their start time entirely, and timed entries that span several days block out entire day columns. Fixing them together keeps the grid readable at every zoom level and viewport size.

## What Changes

- The toolbar, day headings, and all-day row stay fixed and the time grid fills the remaining viewport height with its own scrollbar, leaving no blank space under the grid and never spilling past the bottom of the window.
- The sidebar scrolls independently of the toolbar and calendar when its content is taller than the viewport, on desktop as well as in the narrow-screen drawer.
- Vertical spacing between calendar groups and rows in the sidebar is removed entirely, and dragging works like the time-zone headers: a copy of the dragged row follows the pointer, a thin insertion line marks the landing spot, and nothing moves until the drop is saved; the dashed drop-zone boxes are gone.
- The minimum time-grid zoom is the level at which the full 24 hours exactly fill the grid's visible height; zooming out stops there, a remembered zoom below it is raised on load, and resizing the window re-applies the limit.
- Timed blocks too short to show a second line append the start time to the title line (for example `Standup, 9:00am`) instead of dropping the time; blocks with room keep the title plus full range layout.
- Drag previews look exactly like the entry being dragged (calendar colour, title, times, checkbox, repeat indicator) instead of a dashed accent-coloured ghost; editor drafts keep their dashed outline.
- The repeat indicator on task rows is vertically centred with the title and sits flush at the row's right edge instead of hugging the top with extra right padding.
- Task calendar sync issues name each affected task: the connection card lists every unsynced task with its title, UID (or resource URL), and the reason it was skipped, the API returns the same details, and the server log records each task when it first becomes unsynced and when it clears.
- Task calendar sync is change-driven: scheduled runs only contact Google when a task changed in CalDAV or when a configurable full-reconciliation interval (Settings -> Sync, default 15 minutes) has elapsed, calendar identities are resolved once per configuration, and Sync now always reconciles fully; a quiet connection drops from about 2,900 to about 100 Google reads per day.
- **BREAKING** Cancelled tasks are no longer mirrored with an ❌ prefix; cancelling a task deletes its Google event and reopening it recreates the event.
- Grid entries (timed blocks, all-day bars, drag copies, and editor drafts) use a 3px corner radius instead of 6px, so they read as crisper rectangles while staying visibly rounded.
- Grid entries sit tighter in their columns: the left-hand gutter and the vertical gap between stacked blocks and all-day bars shrink to 2px, the day column's left border goes away, and only the right-hand 6px creation gutter and each entry's coloured stripe remain.
- The remove button on CalDAV and Google connection cards uses a trash-can icon instead of an x.
- New drafts open with the entry type (event or task) the user last chose for a draft in that browser, falling back to event when no writable task list exists.
- Google Calendar events now load for every navigated range. The provider's incremental sync token was shared across time windows, so once the reminder worker had fetched a few days around now, requests for other weeks only ever saw that window; tokens are now kept per window, and event listings follow Google's pagination instead of stopping after the first page.
- **BREAKING** Timed events and tasks whose displayed span touches three or more display-zone dates move from the timed columns to the all-day row as a single multi-day bar showing the start time at its left edge and the end time at its right edge. Overnight entries touching only two dates keep the existing two-segment timed rendering. Dragging such a bar moves it by whole days and dragging its right edge changes its end date, both keeping the clock times; the bar never becomes an all-day entry through those gestures.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: the grid fills the viewport with independent sidebar and grid scrolling; the minimum zoom is the fit-to-height level; short timed blocks carry a start-time suffix; multi-day timed entries render and drag in the all-day row with edge-aligned times.
- `calendar-sidebar`: the group list has no inter-group spacing and drags show a floating copy with an insertion line instead of drop-zone boxes.
- `task-calendar-sync`: unsynced-task issues carry per-task details; Google traffic becomes change-driven with a configurable reconciliation interval; cancelled tasks have no mirrored event.
- `task-views`: the recurring indicator on task rows is vertically centred with the title and aligned with the calendar dot column.

## Impact

- Calendar shell layout styles (application grid, sidebar shell, workspace, calendar panel, time scroll container) and the task view's height assumption that currently relies on page scrolling.
- Sidebar group list styles.
- Zoom limit computation, zoom restore on load, and the wheel handler; a resize observer on the time grid container.
- Timed block label rendering and its container-query styles.
- Timed/all-day item partitioning for layout, all-day bar rendering, pointer hit targets, and gesture value computation for multi-day timed bars.
- Google provider event listing, its sync-token cache, and its unit tests.
- Browser tests for zoom persistence, layout geometry, sidebar scrolling, short-block labels, and multi-day bars; unit tests for zoom limits and the all-day/timed partition; user guide wording for zoom limits and multi-day entries.
