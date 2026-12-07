# Tasks

## 1. Sidebar calendar markers and Create button

- [x] 1.1 Make the sidebar color dot non-shrinking and contain long names without obscuring visibility controls; verify equal marker width/height and unchanged size with long Google and CalDAV calendar names in focused browser coverage.
- [x] 1.2 Verify the same browser coverage can toggle the long-named calendars and their complete names remain accessible.
- [x] 1.3 Replace the Create button's pill styling with the shared Today-style surface, border, typography, interaction states, and small corner radius; verify consistency with toolbar controls and that existing mouse/keyboard draft-opening behavior still passes browser coverage.

## 2. Timed creation gutter

- [x] 2.1 Reserve a 16px right-hand gutter outside the overlap lane area and align saved blocks and previews with the reduced usable width; verify gutter bounds for single and overlapping event/task blocks in week, three-day, and day views, including a narrow viewport.
- [x] 2.2 Add browser cases for clicking and dragging the gutter beside a fully occupied range; verify snapped draft times, editor opening, and no move/resize/provider-update request for neighboring items.
- [x] 2.3 Exercise item movement, top/bottom resizing, keyboard opening, read-only restrictions, and Escape cancellation against the new gutter geometry; verify existing focused interaction tests pass and add regression cases only for newly affected behavior.
- [x] 2.4 Document the creation gutter in `docs/user-guide.md`; verify the instructions match a gutter-created draft in the running browser test.

## 3. Rounded blocks and readable labels

- [x] 3.1 Apply 6px corners and compact, regular-weight titles to event/task grid blocks and matching preview styles, preserving completion and all-day continuation cues; verify consecutive entries retain their true boundary, and all-day stacking/overflow tests pass.
- [x] 3.2 Render an 11px secondary range beneath timed titles using a shared display-zone formatter, with date context for cross-day items; verify exact event/task label output and non-UTC, midnight/noon, overnight, and DST endpoints through focused formatter or browser tests.
- [x] 3.3 Add compact-block fallback behavior and full accessible/hover text without increasing schedule geometry; verify short durations, narrow overlap lanes, zoom limits, task checkbox operation, and absence of text overflow or invented all-day clock ranges in browser coverage.
- [x] 3.4 Verify label updates after changing display timezone issue no provider writes, and update directly affected accessible-name locators without weakening their behavioral assertions.
- [x] 3.5 Document the title/time hierarchy, overnight labels, and compact-block fallback in `docs/user-guide.md`; verify the documented examples against the new tests.

## 4. Three-day view and toolbar controls

- [x] 4.1 Extend the shared view-mode types and visible-range/date calculations for a focused-date three-day mode; verify 1/3/7 column counts, unchanged week-start behavior, and three local dates across month/year and DST boundaries with focused tests.
- [x] 4.2 Replace the Week/Day toolbar buttons with a labelled native dropdown offering Day, 3 days, and Week; update affected browser locators and verify selection, default Week mode, keyboard operation, narrow-screen usability, and synchronization with existing view shortcuts.
- [x] 4.3 Update navigation, Today, headings, and prefetch calculations consistently for three-day mode; verify previous/next moves by three calendar dates, Today preserves the mode, switching retains the focused date, and requested ranges cover all visible days.
- [x] 4.4 Exercise timed creation/move/resize, gutter creation, and multi-day all-day stacking/overflow in three-day mode; verify existing item semantics and controls remain intact without view-switch-triggered provider writes.
- [x] 4.5 Build the reference-oriented joined previous/Today/next control without a shortcut badge and style toolbar buttons/dropdown consistently with Today; verify grouping, computed visual treatment, hover/focus/disabled states, mouse/keyboard navigation, and no restyling of dialog buttons.
- [x] 4.6 Move the single Settings cog to the toolbar's far right on all screen sizes, remove obsolete sidebar/mobile-only trigger wiring, and order controls left-to-right as date navigation, view dropdown, Settings; verify one accessible trigger, visual/tab order, interaction gating, modal opening, and focus restoration in browser coverage.
- [x] 4.7 Verify the heading and right-side controls remain usable at narrow widths and in light/dark themes without changing control order; verify Today has no shortcut badge and the existing T shortcut and its suppression still work in inputs and the view dropdown.
- [x] 4.8 Document the dropdown, focused-date three-day range, joined right-side controls, top-right Settings entry point, and shared control styling in `docs/user-guide.md`; verify the instructions against the browser scenarios.

## 5. Integrated validation

- [x] 5.1 Run `just format` for changed supported files and `just validate` sequentially; verify type checks, unit/integration tests, lint, and browser tests pass.
