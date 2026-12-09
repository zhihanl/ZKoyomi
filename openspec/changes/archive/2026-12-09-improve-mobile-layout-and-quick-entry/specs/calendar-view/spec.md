# Spec Delta

## ADDED Requirements

### Requirement: Narrow-screen day-only layout

On narrow screens (at most 760px wide) the calendar SHALL show only the Day view, with the single day column and all-day area filling the available width so that no part of the calendar scrolls horizontally. The view dropdown and the week and three-day keyboard shortcuts SHALL be unavailable there. The saved default view SHALL be overridden automatically while the screen is narrow and SHALL NOT be rewritten; the previously shown view mode SHALL return when the screen becomes wide.

#### Scenario: Open on a phone

- **WHEN** the calendar opens at 390px wide with a saved default view of Week
- **THEN** a single day column fills the width, no horizontal scrolling is possible, and the view dropdown is absent

#### Scenario: Widen the screen

- **WHEN** the same page is resized to 1280px wide
- **THEN** the Week view returns and the view dropdown is shown again, with the saved default view still Week

#### Scenario: Shortcut on a phone

- **WHEN** the user presses W at narrow width
- **THEN** the view stays Day

#### Scenario: Grid matches the panel width

- **WHEN** the calendar is shown at 390px wide
- **THEN** the day headings, all-day row, and time grid are exactly as wide as the panel and the panel has no horizontal scroll range

### Requirement: Floating dock on narrow screens

On narrow screens the system SHALL show a floating dock at the bottom, above the safe-area inset, holding the Calendar/Tasks switch and a separate Add button, as the only view switch at that width. The dock SHALL hide while scrolling down the grid or a task list, reappear on scrolling up or at the top, stay hidden while the entry sheet or drawer is open, and show whenever a dock control has keyboard focus. The last hour and last task SHALL be scrollable into clear view.

#### Scenario: Switch views from the dock

- **WHEN** the user activates Tasks in the dock from the calendar grid
- **THEN** the Today task view opens, Tasks is identified as current in the dock, and the sidebar is not opened

#### Scenario: Hide while scrolling down

- **WHEN** the user scrolls the time grid downwards
- **THEN** the dock slides out of view, and scrolling back up brings it back

#### Scenario: Last entry stays reachable

- **WHEN** the dock is shown and the user scrolls the grid to its end
- **THEN** the 11 PM hour is fully visible above the dock

#### Scenario: Add from the dock

- **WHEN** the user activates the Add button
- **THEN** the add sheet opens with focus in its text field and the dock is hidden until the sheet closes

### Requirement: Add sheet on narrow screens

The Add button SHALL open a bottom sheet with a single quick-entry field and preview as specified by `quick-entry`. From the calendar it SHALL default to an event on the focused date in the default writable calendar; from a task view it SHALL default to the task destination and date that view's quick-add uses. Escape or the backdrop SHALL close it and return focus to the Add button. After a successful submission from the calendar, the grid SHALL show the entry's date.

#### Scenario: Add an event from the calendar

- **WHEN** the user opens the sheet from the calendar and submits `Lunch tomorrow 12:30 for 1h`
- **THEN** a one-hour event titled Lunch is created at 12:30 tomorrow in the default calendar and the grid moves to tomorrow

#### Scenario: Add a task from Today

- **WHEN** the user opens the sheet from the Today task view and submits `Call plumber`
- **THEN** a date-only task due today is created in the default task calendar and appears in Today

### Requirement: Contained touch scrolling

The page itself SHALL NOT scroll or bounce. Every scrollable region — the time grid, sidebar and drawer, task lists, all-day overflow row, entry sheet, Settings, dialogs, and menus — SHALL stop at its own ends without overshooting and SHALL NOT pass scrolling on to the page or a parent region when it reaches an end.

#### Scenario: Drag past the end of the drawer

- **WHEN** the user touch-drags the open sidebar drawer past its last item
- **THEN** the drawer stops at its last item and neither the drawer nor the page moves further

#### Scenario: Page never scrolls

- **WHEN** any part of the interface is dragged or scrolled on a touch device
- **THEN** the document's scroll position stays at zero

## MODIFIED Requirements

### Requirement: Application view switch
The sidebar SHALL show a joined Calendar/Tasks control that switches between the calendar grid and the task views and identifies the current view, except on narrow screens where the same control is provided by the floating dock instead. Calendar SHALL show the calendar sidebar content and grid at `/`; Tasks SHALL show the task sidebar and the most recently used task view, defaulting to Today.

#### Scenario: Switch to tasks
- **WHEN** the user activates Tasks while the calendar grid is shown
- **THEN** the task sidebar and Today view replace the calendar sidebar content and grid, and Tasks is identified as current

#### Scenario: Return to the calendar
- **WHEN** the user activates Calendar from a task view
- **THEN** the calendar sidebar content and grid return with the previously displayed date, view mode, zoom, and calendar visibility unchanged

#### Scenario: Keyboard operation
- **WHEN** the user operates the view switch by keyboard
- **THEN** both segments are focusable, show visible focus, and expose which view is current

#### Scenario: One switch per layout
- **WHEN** the screen is narrow
- **THEN** the sidebar drawer shows no Calendar/Tasks control and the dock shows it; at wide widths the reverse holds

### Requirement: Calendar controls hidden in task views
While a task view is shown, the toolbar SHALL keep the sidebar toggle and Settings, SHALL show the task view's title in place of the date heading, and SHALL hide date navigation, Today, the search button, and the view dropdown. Date navigation and search shortcuts SHALL be inactive, and C SHALL focus the quick-add input when one is offered. On narrow screens the toolbar SHALL also omit the view dropdown in the calendar view, use controls at least 40px tall, and show the full heading.

#### Scenario: Toolbar in a task view
- **WHEN** the Tomorrow task view is shown
- **THEN** the toolbar shows the sidebar toggle, the heading Tomorrow, and Settings, without date navigation, search, or the view dropdown

#### Scenario: Shortcuts in a task view
- **WHEN** the user presses the Right arrow key, T, or `/` outside an input in a task view
- **THEN** the view does not change and no search dialog opens
- **AND** pressing C focuses quick-add instead of opening a calendar draft

#### Scenario: Narrow toolbar
- **WHEN** the calendar view is shown at 390px wide
- **THEN** the toolbar shows the sidebar toggle, the full date heading, Previous, Today, Next, Search, and Settings, each control at least 40px tall, and no view dropdown
