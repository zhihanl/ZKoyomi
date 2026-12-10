## 1. Pinch calculations

- [x] 1.1 Extend the shared zoom batch to handle proportional pinch samples and moving midpoints; verify scale, anchor, limits, and invalid input with focused unit tests.

## 2. Touch interaction

- [x] 2.1 Wire cancellable touchscreen gestures into the calendar, preserve one-finger scrolling, and cancel conflicting edits; verify row geometry, persistence, bounds, and gesture lifecycle in Chromium and WebKit browser tests.
- [x] 2.2 Document touchscreen zoom in the user guide and verify consistency with the capability scenarios.

## 3. Validation

- [x] 3.1 Format changed files, run Svelte/TypeScript checks and focused desktop zoom regressions, and validate the OpenSpec change.

## 4. Safari and Home Screen layout

- [x] 4.1 Keep the application surface edge-to-edge with safe-area-aware content and lay out the mobile heading above its controls; verify viewport bounds and non-overlapping controls at narrow widths, changing heights, and simulated safe-area insets in Chromium and WebKit.
- [x] 4.2 Update the mobile layout documentation and verify it matches the capability scenarios.

## Verification notes

- Focused zoom unit tests: 12 passed.
- Chromium mobile suite: 7 passed, including native touch injection.
- Desktop/calendar layout and zoom regressions: 8 passed.
- WebKit pinch and safe-area layout checks: 3 passed; native CDP injection is Chromium-only.
- Svelte/TypeScript checks and lint passed. OpenSpec validation passed with warnings about the length of modified existing requirement descriptions.
- The broader WebKit mobile run still fails the existing dock wheel-scroll reversal assertion; it passes in Chromium. This change does not alter dock scroll detection.
- Physical iOS Safari chrome and installed-PWA behavior have not been verified on a device.

## Workflow follow-up

- Archive through `just archive fix-touch-calendar-zoom` after verification.
- Confirm synchronized specifications and persisted changelog notes.
