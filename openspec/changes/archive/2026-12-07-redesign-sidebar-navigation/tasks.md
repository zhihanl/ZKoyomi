# Tasks

## 1. Sidebar layout and desktop toggle

- [x] 1.1 Restructure the application into a full-height sidebar and main toolbar/calendar column, move the ZKoyomi home link into the sidebar, and remove the toolbar's sidebar-width offset; verify desktop bounds and the home link in browser coverage.
- [x] 1.2 Add parent-owned sidebar state and one accessible toolbar toggle immediately before the date; verify collapse/reopen, expanded state, keyboard focus, calendar width, and unchanged date, view, and calendar visibility.
- [x] 1.3 Update the user guide for the desktop toggle and verify the instructions match its visible label and behavior.
- [x] 1.4 Set the browser page title to `ZKoyomi`; verify it remains exact when navigating dates and changing views while the visible date heading still updates.

## 2. Narrow-screen drawer

- [x] 2.1 Present the sidebar as an initially closed overlay below the toolbar on narrow screens, using the same toggle; verify it opens and closes without covering toolbar controls or causing horizontal overflow.
- [x] 2.2 Handle Escape, outside dismissal, hidden-content focus, long-list scrolling, and breakpoint transitions; verify keyboard focus restoration and that desktop/mobile defaults and visible calendar state are correct.
- [x] 2.3 Coordinate the drawer with Settings and the entry editor; verify Settings remains usable and restores focus, Escape dismisses the appropriate layer, and calendar visibility controls still work.
- [x] 2.4 Document the mobile drawer and its dismissal in the user guide; verify the documented steps against browser coverage.

## 3. Placeholder navigation and creation

- [x] 3.1 Replace Create with joined, unavailable Calendar and Tasks segments, identify Calendar as current, and remove the redundant Calendars heading and obsolete creation wiring; verify accessible state, visual treatment, source names, and calendar visibility.
- [x] 3.2 Verify neither placeholder opens an editor, switches views, or writes to a provider, and that grid click/drag, all-day creation, the creation gutter, and the C shortcut still open the expected drafts.
- [x] 3.3 Migrate Create-dependent browser tests to grid or keyboard creation while preserving editor, focus, save, and error assertions; verify the affected scenarios pass.
- [x] 3.4 Update the user guide to describe the unavailable view placeholders and remaining creation paths; verify the text does not imply task-list switching is implemented.

## 4. Integrated validation

- [x] 4.1 Run `just format` for changed supported files and `just validate` sequentially; verify type checks, unit/integration tests, lint, and browser tests pass.
- [x] 4.2 Review desktop expanded/collapsed and narrow drawer layouts in light and dark themes; verify controls, long calendar names, grid interactions, and settings remain usable.
