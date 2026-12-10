## Why

The iOS viewport gap is resolved, but the mobile calendar's date heading takes an extra toolbar row and the floating dock sits too close to the screen edge. Make the controls more compact and comfortably reachable without changing viewport handling again.

## What Changes

- Use one mobile calendar toolbar row with the sidebar toggle, date navigation, Search, and Settings; keep the full date available to assistive technology without displaying it in the toolbar.
- Raise the Calendar/Tasks pill and Add button to 32px above the browser-reported bottom safe area, updating scroll clearance and hide animation together.
- Keep task-view titles and desktop date headings visible.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: Compact the mobile calendar toolbar and raise the floating dock while keeping final entries reachable.

## Impact

Calendar toolbar, dock and shared scroll-clearance styles, related browser tests, and the user guide. No viewport metadata, API, dependency, or data changes.
