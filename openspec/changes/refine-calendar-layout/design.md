# Design

## Context

The calendar shell is a two-column CSS grid (`sidebar | workspace`) with `min-height: 100vh`, so the document itself scrolls whenever either column is taller than the window. The toolbar is sticky inside the workspace, and the time grid's scroll container is sized with `calc(100vh - 183px)` plus a `360px` floor, an approximation of toolbar + headings + one all-day row that is wrong as soon as the all-day row has a different height or the notice bar appears. Zoom is a pure reducer (`applyZoomBatch`) with fixed limits `0.5–4 px/min` passed by the wheel handler and used again when restoring the remembered zoom. Timed blocks render a title line and a time-range line, the latter revealed by a container query (`min-height: 31px` and `min-width: 96px`). Items are partitioned purely by `item.allDay`: timed items are split per display-zone day into segments by `splitTimedItems`, all-day items are laid out into bars by `layoutAllDayItems`, and `pointerTargetAt`/`gestureValues` branch on the same flag. See proposal.md for the motivation and the spec deltas for the behaviours.

## Goals / Non-Goals

**Goals:**

- One viewport-height layout with exactly two vertical scroll containers on the calendar screen: the sidebar and the time grid.
- Keep every zoom and label rule pure and unit-testable; the component only measures the DOM and persists.
- Introduce a single "lives in the all-day row" predicate shared by layout, rendering, previews, hit-testing, and gestures so timed multi-day items cannot diverge between those paths.

**Non-Goals:**

- Changing how task views scroll beyond what the shared shell requires.
- Changing the all-day row's row cap, overflow control, or stacking order.
- Adding a vertical time resize affordance to multi-day timed bars; only the day-granular right-edge resize is offered.
- Changing the editor's draft ghost rules for multi-day timed drafts beyond following the same predicate.

## Decisions

### Size the shell by the viewport, not by subtraction

The application grid becomes `height: 100dvh` (with `100vh` fallback) and `overflow: hidden`; the sidebar shell gets `min-height: 0; overflow-y: auto`; the workspace becomes a flex column with `min-height: 0; overflow-y: auto`. The calendar panel is a flex column child with `flex: 1; min-height: 0`, and the time-scroll container becomes `flex: 1; min-height: 0` with the fixed `calc(...)` height and `360px` floor removed. Because the calendar panel never exceeds the workspace, the workspace does not scroll in calendar mode; in task mode the task view scrolls inside the workspace under the already-sticky toolbar, so the task view's `calc(100vh - 64px)` minimum becomes `calc(100dvh - 64px)` and otherwise keeps working. The narrow-screen drawer is already `position: fixed` and keeps its own `overflow-y: auto`.

Alternative considered: keep the page scrolling and make only the sidebar `position: sticky; max-height: 100vh`. Rejected because the time grid's height would still need a viewport subtraction and the gap would remain whenever the all-day row height differs from the assumed constant.

### No group spacing, drag like the time-zone headers

The `8px` bottom margin on each group and the end-of-group drop zones' height are removed, so rows and headers abut. Dragging follows the time-zone header model: the committed organisation stays rendered and unmoved, the dragged row is dimmed in place, a `position: fixed` copy of it follows the pointer, and a 2px accent line marks the insertion point (above the hovered row for its upper half, below it for its lower half, below the last row or the header for an end-of-group target, and above the first group for an empty ungrouped target). Targets are still resolved with `elementFromPoint` against rows and headers, so the behaviour of keyboard and touch moves is unchanged; pointer capture is held by the sidebar root so the floating copy cannot intercept it. The only remaining drop-zone element is the zero-height marker that gives an empty ungrouped section a hit area above the first group.

Alternatives considered: overlaid dashed drop zones (rejected by the user as visual noise) and a live in-place reorder preview with FLIP animations (built, then rejected by the user as inconsistent in use: rows re-flowing under the pointer made targets jumpy).

### Derive the minimum zoom from the grid's visible height

A pure `zoomLimits(viewportHeight)` helper returns `{ min: clamp(viewportHeight / 1440, FLOOR, MAX), max: MAX }` with `MAX = 4` unchanged and `FLOOR = 0.1` guarding a hidden (zero-height) container so `applyZoomBatch` never receives a non-positive limit. The wheel handler passes `zoomLimits(scrollElement.clientHeight)`. A `ResizeObserver` on the scroll container raises `pxPerMin` to the new minimum when the container grows past the fit (and persists it), and the mount-time restore clamps the remembered value with the same helper once the container has been measured. Hour labels keep the existing density rule (all hours at `≥ 0.75`, even hours below), which stays legible down to the floor because label spacing never drops below two hour heights.

Alternative considered: a fixed lower limit such as `0.35`. Rejected because the fit depends on the viewport and the user explicitly wants zoom-out to stop exactly when the day fills the screen.

### Append the start time inside the title line

The title span gains a trailing `, <start>` suffix span rendered for every timed block; the container query that reveals the time-range line also hides the suffix, so exactly one of the two is visible and both the height and width conditions are honoured by the same rule. The suffix uses the compact clock format already used for the range, so it follows the 12/24-hour setting. The whole line keeps `white-space: nowrap; text-overflow: ellipsis`, so a narrow lane truncates the suffix before the title (the title keeps priority, matching the existing spec). The accessible name and hover text are unchanged (`title, start - end`).

Alternative considered: computing the one-line/two-line decision in script from block height. Rejected because the container query already encodes the exact thresholds and reacts to zoom and lane width without re-rendering.

### One predicate for the all-day row

A new pure helper in the grid module, `allDaySpan(item, displayTimeZone)`, returns the inclusive-start/exclusive-end `PlainDate` span an item occupies in the all-day row or `null` if it belongs in the timed columns: all-day items return their own dates; timed items are converted to the display zone and return `[startDate, lastDate + 1)` when the number of touched dates is at least three, where the last touched date is the end's date unless the end falls exactly on local midnight, in which case it is the previous date. `layoutAllDayItems` gains a trailing `displayTimeZone` parameter and uses the helper instead of the `allDay` flag; `splitTimedItems` skips items with a span. In the component, `inAllDayRow(item)` wraps the helper and replaces every `item.allDay` branch in `pointerTargetAt` and `gestureValues`, and the preview helpers consult the preview's own dates through the same helper so a dragged multi-day bar previews in the all-day row.

Alternative considered: converting multi-day timed items to all-day items at parse time. Rejected because the stored times must be preserved, shown on the bar, and edited by the editor.

### Multi-day bar labels and gestures

All-day bars for timed items render a leading start time (after the left continuation marker, omitted when `continuesLeft`) and a trailing end time pushed to the right with `margin-left: auto` (before the right continuation marker, omitted when `continuesRight`), using the compact clock format; their `title`/`aria-label` use `formatTimedRange`, which already includes dates for cross-date ranges. Gestures on such a bar: moving within the all-day row sets the start date to the drop day and shifts the end by the same number of days (wall-clock times preserved via `PlainDateTime` arithmetic in the display zone); dragging the right edge sets the end date to the drop day with the original end clock time, clamped to no earlier than the day after the start; dropping onto a day column produces a default-length timed item at the drop time, exactly as for an all-day item. Dropping a single-day timed block into the all-day row still produces an all-day item, so the "convert to all-day" path is reserved for items that came from the timed columns.

Alternative considered: moving by the pointer's day delta instead of snapping the start to the drop day. Rejected to keep multi-day bars consistent with how all-day bars already move.

## Risks / Trade-offs

- **Task views change from page scroll to workspace scroll** → The toolbar was already sticky and the task view keeps its minimum height, so visible behaviour is the same; browser tests that scroll task rows into view are unaffected because they use element scrolling.
- **Resize re-clamp fights a user who zoomed out to the fit on a small window and then maximises** → The re-clamp only raises zoom to keep the day filling the grid, never lowers it, and persists the result so the next load matches.
- **Existing browser test asserts the old `0.5` minimum** → Updated to compute the expected minimum from the measured scroll container height.
- **Multi-day timed items disappear from the timed columns** → Intentional; the all-day bar shows the times at both ends and the full range on hover. Entries touching only two dates are unaffected.
- **A bar shrunk to two dates by a resize jumps back into the timed grid** → Consistent with the rule; the editor remains the place for finer changes.

## Migration Plan

No data migration. Remembered zoom values below the new minimum are raised on first load. Deploy as a normal release; rollback restores the previous styles and limits without data impact.
