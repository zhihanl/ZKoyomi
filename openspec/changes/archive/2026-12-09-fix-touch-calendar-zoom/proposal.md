## Why

The calendar only handles wheel-based zoom, so a two-finger pinch on iOS does not resize its hour rows. Touchscreen users need the same bounded, persistent time-grid zoom as desktop users without triggering page magnification or accidental edits.

## What Changes

- Support two-finger touchscreen pinch to resize calendar hour rows around the moving finger midpoint.
- Preserve single-finger scrolling and desktop zoom, cancel conflicting long-press edits, and remember the bounded zoom level.
- Keep the Safari and Home Screen app surface filled to the viewport edges, with safe-area spacing and an uncluttered mobile toolbar.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: Extend time-grid zoom to touchscreen pinch, including gesture cancellation and normal single-finger scrolling; keep the mobile viewport filled and toolbar readable in Safari and the Home Screen app.

## Impact

Calendar touch handlers, shared zoom calculations, mobile shell/toolbar styles, focused unit/browser regression tests, and the user guide. No dependencies, API changes, data migrations, or changes to zoom outside the timed grid.
